/**
 * Pure multi-word bitmask progress helpers and storage-agnostic store factory
 * (QuickJS & Node compatible, 0 external deps).
 *
 * Storage format (version 3):
 *   Each rating band stores `cursor` and `mask` (solved puzzles) as an array
 *   of 30-bit non-negative integer words (`BITS_PER_WORD = 30`,
 *   `WORD_MASK = 0x3fffffff`). For 150 puzzles/band -> 5 words x 30 bits.
 *
 * Lossless V1/V2 -> V3 migration:
 *   - V1 stored `mask` (and legacy `cleanMask`) as single 30-bit integers
 *     covering puzzles 0..29 -> migrated into word 0 (`[v1Mask, 0, ...]`).
 *   - V2 stored 5-word `mask` plus unused `cleanMask` -> drops `cleanMask`
 *     to cut resident LocalStorage RAM usage nearly in half while preserving
 *     all solved bits and cursors.
 */

export const PROGRESS_STORAGE_KEY = 'chess_progress_v1'
export const PROGRESS_VERSION = 3
export const BITS_PER_WORD = 30
export const WORD_MASK = 0x3fffffff

export function wordsForCount(totalCount) {
  return totalCount > 0 ? Math.ceil(totalCount / BITS_PER_WORD) : 1
}

export function createEmptyMask(totalCount) {
  const n = wordsForCount(totalCount)
  const arr = []
  for (let i = 0; i < n; i++) arr.push(0)
  return arr
}

export function popcount30(n) {
  let v = (n | 0) & WORD_MASK
  let c = 0
  while (v) {
    v &= v - 1
    c++
  }
  return c
}

/**
 * Normalizes a legacy V1 integer mask or a V2 multi-word array mask into a
 * fresh array sized for `totalCount` puzzles, masking off unused trailing bits.
 */
export function normalizeMask(rawMask, totalCount) {
  const numWords = wordsForCount(totalCount)
  const words = []
  for (let i = 0; i < numWords; i++) words.push(0)

  if (typeof rawMask === 'number' && Number.isFinite(rawMask)) {
    words[0] = (rawMask | 0) & WORD_MASK
  } else if (Array.isArray(rawMask)) {
    const limit = Math.min(rawMask.length, numWords)
    for (let i = 0; i < limit; i++) {
      const v = Number(rawMask[i])
      words[i] = Number.isFinite(v) ? (v | 0) & WORD_MASK : 0
    }
  }

  if (totalCount > 0) {
    const rem = totalCount % BITS_PER_WORD
    if (rem > 0) {
      words[numWords - 1] &= (1 << rem) - 1
    }
  }

  return words
}

export function isBitSet(mask, idx, totalCount) {
  if (idx < 0) return false
  if (typeof totalCount === 'number' && totalCount >= 0 && idx >= totalCount) {
    return false
  }
  if (typeof mask === 'number') {
    return idx < BITS_PER_WORD && (mask & (1 << idx)) !== 0
  }
  if (Array.isArray(mask)) {
    const w = (idx / BITS_PER_WORD) | 0
    const b = idx % BITS_PER_WORD
    return w < mask.length && (mask[w] & (1 << b)) !== 0
  }
  return false
}

export function setBit(mask, idx, totalCount) {
  if (!Array.isArray(mask) || idx < 0) return mask
  if (typeof totalCount === 'number' && totalCount >= 0 && idx >= totalCount) {
    return mask
  }
  const w = (idx / BITS_PER_WORD) | 0
  const b = idx % BITS_PER_WORD
  while (mask.length <= w) mask.push(0)
  mask[w] = ((mask[w] | 0) | (1 << b)) & WORD_MASK
  return mask
}

export function popcountMask(mask, totalCount) {
  if (typeof mask === 'number') {
    if (typeof totalCount === 'number' && totalCount >= 0 && totalCount < BITS_PER_WORD) {
      return popcount30(mask & ((1 << totalCount) - 1))
    }
    return popcount30(mask)
  }
  if (!Array.isArray(mask)) return 0

  if (typeof totalCount === 'number' && totalCount >= 0) {
    if (totalCount === 0) return 0
    const limitWords = wordsForCount(totalCount)
    const rem = totalCount % BITS_PER_WORD
    const len = Math.min(mask.length, limitWords)
    let total = 0
    for (let w = 0; w < len; w++) {
      let word = (mask[w] | 0) & WORD_MASK
      if (w === limitWords - 1 && rem > 0) {
        word &= (1 << rem) - 1
      }
      total += popcount30(word)
    }
    return total
  }

  let total = 0
  for (let w = 0; w < mask.length; w++) {
    total += popcount30(mask[w])
  }
  return total
}

/**
 * Finds the first unsolved index scanning forward (with wrap-around) from
 * `startIdx` inclusive. Returns `startIdx` (normalized) if every tracked
 * puzzle is solved.
 */
export function findUnsolvedFrom(mask, totalCount, startIdx) {
  if (totalCount <= 0) return 0
  const start = ((startIdx % totalCount) + totalCount) % totalCount
  for (let offset = 0; offset < totalCount; offset++) {
    const idx = (start + offset) % totalCount
    if (!isBitSet(mask, idx, totalCount)) return idx
  }
  return start
}

/**
 * Index for "Next puzzle" / "Próximo puzzle": next unsolved puzzle AFTER
 * `currentIdx` (never returns `currentIdx` itself unless it is the only one
 * left); falls back to plain `currentIdx + 1` when the whole band is solved.
 */
export function findNextUnsolvedAfter(mask, totalCount, currentIdx) {
  if (totalCount <= 0) return 0
  const next = (((currentIdx + 1) % totalCount) + totalCount) % totalCount
  const idx = findUnsolvedFrom(mask, totalCount, next)
  if (isBitSet(mask, idx, totalCount)) return next // whole band solved: sequential replay
  return idx
}

export function createDefaultProgressState(bands) {
  const bandMap = {}
  for (let i = 0; i < bands.length; i++) {
    const b = bands[i]
    bandMap[b.key] = {
      cursor: 0,
      mask: createEmptyMask(b.count),
    }
  }
  return {
    version: PROGRESS_VERSION,
    lastBand: bands.length > 0 ? bands[0].key : 'r800',
    bands: bandMap,
  }
}

/**
 * Parses and normalizes stored progress data (V1 30-bit integer, V2 with
 * cleanMask, or V3 multi-word array). Returns `{ state, migrated }`, where
 * `migrated` is true when a legacy state was upgraded to V3.
 */
export function normalizeProgressState(raw, bands) {
  const base = createDefaultProgressState(bands)
  if (raw === null || raw === undefined || raw === '') {
    return { state: base, migrated: false }
  }

  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch (e) {
      return { state: base, migrated: false }
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !parsed.bands || typeof parsed.bands !== 'object') {
    return { state: base, migrated: false }
  }

  let migrated = parsed.version !== PROGRESS_VERSION

  // Validate lastBand against known bands
  if (typeof parsed.lastBand === 'string' && Object.prototype.hasOwnProperty.call(base.bands, parsed.lastBand)) {
    base.lastBand = parsed.lastBand
  }

  for (let i = 0; i < bands.length; i++) {
    const b = bands[i]
    const entry = parsed.bands[b.key]
    if (!entry || typeof entry !== 'object') continue

    if (
      typeof entry.mask === 'number' ||
      Object.prototype.hasOwnProperty.call(entry, 'cleanMask') ||
      !Array.isArray(entry.mask) ||
      entry.mask.length !== wordsForCount(b.count)
    ) {
      migrated = true
    }

    const rawCursor = Number(entry.cursor)
    const cursor =
      b.count > 0 && Number.isFinite(rawCursor) && rawCursor >= 0
        ? Math.floor(rawCursor) % b.count
        : 0

    base.bands[b.key] = {
      cursor,
      mask: normalizeMask(entry.mask, b.count),
    }
  }

  return { state: base, migrated }
}

/**
 * Builds a persistent progress store around any `{ getItem, setItem }` storage
 * backend (Zepp OS LocalStorage or a Node test mock).
 */
export function createProgressStore(storage, bands, storageKey = PROGRESS_STORAGE_KEY) {
  function getBandCount(bandKey) {
    for (let i = 0; i < bands.length; i++) {
      if (bands[i].key === bandKey) return bands[i].count
    }
    return 0
  }

  function saveProgress(state) {
    if (storage && typeof storage.setItem === 'function') {
      try {
        storage.setItem(storageKey, JSON.stringify(state))
      } catch (e) {
        // Silent fallback if storage write fails
      }
    }
  }

  function loadProgress() {
    if (!storage || typeof storage.getItem !== 'function') {
      return createDefaultProgressState(bands)
    }
    try {
      const raw = storage.getItem(storageKey)
      if (!raw) return createDefaultProgressState(bands)
      const { state, migrated } = normalizeProgressState(raw, bands)
      if (migrated) {
        saveProgress(state)
      }
      return state
    } catch (e) {
      return createDefaultProgressState(bands)
    }
  }

  function getBandSolvedCount(state, bandKey) {
    const entry = state && state.bands ? state.bands[bandKey] : null
    if (!entry) return 0
    const count = getBandCount(bandKey)
    return popcountMask(entry.mask, count > 0 ? count : undefined)
  }

  function isPuzzleSolved(state, bandKey, index) {
    const entry = state && state.bands ? state.bands[bandKey] : null
    if (!entry) return false
    const count = getBandCount(bandKey)
    return isBitSet(entry.mask, index, count > 0 ? count : undefined)
  }

  function markPuzzleSolved(state, bandKey, index, totalCount) {
    const count = totalCount > 0 ? totalCount : getBandCount(bandKey)
    if (!state.bands) state.bands = {}
    if (!state.bands[bandKey]) {
      state.bands[bandKey] = {
        cursor: 0,
        mask: createEmptyMask(count),
      }
    }
    const entry = state.bands[bandKey]
    if (!Array.isArray(entry.mask)) {
      entry.mask = normalizeMask(entry.mask, count)
    }
    if (index >= 0 && (count <= 0 || index < count)) {
      setBit(entry.mask, index, count > 0 ? count : undefined)
    }
    entry.cursor = count > 0 ? (index + 1) % count : 0
    state.lastBand = bandKey
    saveProgress(state)
    return state
  }

  function setBandCursor(state, bandKey, index) {
    const count = getBandCount(bandKey)
    if (!state.bands) state.bands = {}
    if (!state.bands[bandKey]) {
      state.bands[bandKey] = {
        cursor: 0,
        mask: createEmptyMask(count),
      }
    }
    state.bands[bandKey].cursor =
      count > 0 ? (((Math.floor(index) || 0) % count) + count) % count : 0
    state.lastBand = bandKey
    saveProgress(state)
  }

  function getNextPuzzleIndex(state, bandKey, totalCount) {
    const entry = state && state.bands ? state.bands[bandKey] : null
    if (!entry || totalCount <= 0) return 0
    return findUnsolvedFrom(entry.mask, totalCount, entry.cursor)
  }

  function getFollowingPuzzleIndex(state, bandKey, currentIdx, totalCount) {
    const entry = state && state.bands ? state.bands[bandKey] : null
    if (totalCount <= 0) return 0
    if (!entry) return (((currentIdx + 1) % totalCount) + totalCount) % totalCount
    return findNextUnsolvedAfter(entry.mask, totalCount, currentIdx)
  }

  function getTotalProgress(state) {
    let solved = 0
    let total = 0
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i]
      solved += getBandSolvedCount(state, b.key)
      total += b.count
    }
    return { solved, total }
  }

  return {
    loadProgress,
    saveProgress,
    getBandSolvedCount,
    isPuzzleSolved,
    markPuzzleSolved,
    setBandCursor,
    getNextPuzzleIndex,
    getFollowingPuzzleIndex,
    getTotalProgress,
  }
}
