/**
 * Compact persistent progress store backed by @zos/storage (LocalStorage).
 *
 * Storage format (version 3):
 *   Each of the 7 rating bands (150 puzzles/band = 1050 total) stores solved
 *   status as an array of 5 x 30-bit integer words (`mask`) and current
 *   `cursor`. Payload size: ~260-480 bytes total in LocalStorage.
 *
 * V1/V2 -> V3 migration:
 *   Legacy V1 30-bit masks and V2 states (with unused cleanMask) migrate
 *   losslessly into V3 on first load.
 */

import { PUZZLE_BANDS } from '../shared/constants.js'
import { getLocalStorageBackend } from './local-storage.js'
import {
  PROGRESS_STORAGE_KEY,
  popcount30,
  popcountMask,
  createProgressStore,
} from '../lib/progress-utils.js'

export { popcount30, popcountMask }

let _store = null

function getStore() {
  if (_store) return _store
  _store = createProgressStore(getLocalStorageBackend(), PUZZLE_BANDS, PROGRESS_STORAGE_KEY)
  return _store
}

export function loadProgress() {
  return getStore().loadProgress()
}

export function saveProgress(state) {
  return getStore().saveProgress(state)
}

export function getBandSolvedCount(state, bandKey) {
  return getStore().getBandSolvedCount(state, bandKey)
}

export function isPuzzleSolved(state, bandKey, index) {
  return getStore().isPuzzleSolved(state, bandKey, index)
}

export function markPuzzleSolved(state, bandKey, index, totalCount) {
  return getStore().markPuzzleSolved(state, bandKey, index, totalCount)
}

export function setBandCursor(state, bandKey, index) {
  return getStore().setBandCursor(state, bandKey, index)
}

/**
 * Finds the next unsolved puzzle index starting at cursor; falls back to cursor
 * if all puzzles in the band are already solved.
 */
export function getNextPuzzleIndex(state, bandKey, totalCount) {
  return getStore().getNextPuzzleIndex(state, bandKey, totalCount)
}

/**
 * Index for the "Next puzzle" / "Próximo puzzle" action: skips already-solved
 * puzzles after `currentIdx` (sequential replay once the whole band is solved).
 */
export function getFollowingPuzzleIndex(state, bandKey, currentIdx, totalCount) {
  return getStore().getFollowingPuzzleIndex(state, bandKey, currentIdx, totalCount)
}

export function getTotalProgress(state) {
  return getStore().getTotalProgress(state)
}
