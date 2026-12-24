#!/usr/bin/env node
/**
 * Builds compact offline puzzle packs from the Lichess CC0 Puzzle Database.
 *
 * Source: https://database.lichess.org/lichess_db_puzzle.csv.zst (CC0 Public Domain)
 * Cache:  /home/hermes/projects/amazfit-apps/.cache/lichess_db_puzzle.csv.zst
 *
 * Filters:
 *   - Popularity >= 85
 *   - NbPlays >= 1000
 *   - RatingDeviation <= 80
 *   - Validated end-to-end against lib/chess-engine.js & lib/puzzle-session.js
 *
 * Output:
 *   - assets/puzzles/r{800,1000,1200,1400,1600,1800,2000}.json
 *   - assets/raw/puzzles/r{800,1000,1200,1400,1600,1800,2000}.json (Zepp OS /assets/raw)
 *   - Compact tuple format: [id, fen, moves, rating, themes]
 *   - Default: 150 puzzles per band = 1050 puzzles (~148 KB total)
 *   - Preserves existing V1 indices 0..29 by default so V1 30-bit progress
 *     masks migrate losslessly into bits 0..29 of the multi-word V2 bitmask.
 *
 * Usage:
 *   node tools/build-puzzles.mjs [--force-download] [--count=150] [--fresh]
 */

import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ChessEngine } from '../lib/chess-engine.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.resolve(__dirname, '..')
const CACHE_DIR = path.resolve(APP_ROOT, '..', '..', '.cache')
const CACHE_FILE = path.join(CACHE_DIR, 'lichess_db_puzzle.csv.zst')
const DB_URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst'

const OUT_CANONICAL = path.join(APP_ROOT, 'assets', 'puzzles')
const OUT_ZEPP_RAW = path.join(APP_ROOT, 'assets', 'raw', 'puzzles')

const MIN_POPULARITY = 85
const MIN_PLAYS = 1000
const MAX_RD = 80
const WINDOW = 75

const BANDS = [
  { key: 'r800', label: '800', min: 800 - WINDOW, max: 800 + WINDOW },
  { key: 'r1000', label: '1000', min: 1000 - WINDOW, max: 1000 + WINDOW },
  { key: 'r1200', label: '1200', min: 1200 - WINDOW, max: 1200 + WINDOW },
  { key: 'r1400', label: '1400', min: 1400 - WINDOW, max: 1400 + WINDOW },
  { key: 'r1600', label: '1600', min: 1600 - WINDOW, max: 1600 + WINDOW },
  { key: 'r1800', label: '1800', min: 1800 - WINDOW, max: 1800 + WINDOW },
  { key: 'r2000', label: '2000+', min: 2000 - WINDOW, max: 9999 },
]

const DEFAULT_COUNT_PER_BAND = 150
const V1_PREFIX_COUNT = 30

function parseArgs(argv) {
  let forceDownload = false
  let fresh = false
  let countPerBand = DEFAULT_COUNT_PER_BAND
  for (const arg of argv.slice(2)) {
    if (arg === '--force-download') forceDownload = true
    else if (arg === '--fresh') fresh = true
    else if (arg.startsWith('--count=')) {
      const n = parseInt(arg.slice('--count='.length), 10)
      if (n > 0) countPerBand = n
    }
  }
  return { forceDownload, fresh, countPerBand }
}

/**
 * Loads up to the first 30 valid puzzles from an existing canonical band file
 * so indices 0..29 remain stable across V1 -> V1.2 upgrades (lossless bitmask
 * migration). Idempotent on subsequent runs because indices 0..29 never move.
 */
function loadExistingV1Prefix(engine, band, maxPrefix) {
  const canonicalPath = path.join(OUT_CANONICAL, `${band.key}.json`)
  if (!fs.existsSync(canonicalPath) || maxPrefix <= 0) return []
  try {
    const raw = JSON.parse(fs.readFileSync(canonicalPath, 'utf8'))
    if (!Array.isArray(raw)) return []
    const prefix = []
    const seen = new Set()
    for (let i = 0; i < raw.length && prefix.length < maxPrefix; i++) {
      const tuple = raw[i]
      if (!Array.isArray(tuple) || tuple.length !== 5) continue
      const [id, fen, moves, rating, themes] = tuple
      if (!id || seen.has(id)) continue
      if (typeof rating !== 'number' || rating < band.min || rating > band.max) continue
      if (!validatePuzzleMoves(engine, fen, moves)) continue
      seen.add(id)
      prefix.push({
        id: String(id),
        fen: String(fen),
        moves: String(moves),
        rating,
        themes: String(themes || ''),
      })
    }
    return prefix
  } catch {
    return []
  }
}

function ensureDatabase(forceDownload) {
  fs.mkdirSync(CACHE_DIR, { recursive: true })
  if (!forceDownload && fs.existsSync(CACHE_FILE)) {
    const stat = fs.statSync(CACHE_FILE)
    if (stat.size > 100 * 1024 * 1024) {
      console.log(
        `Using cached Lichess DB: ${CACHE_FILE} (${(stat.size / (1024 * 1024)).toFixed(1)} MB)`
      )
      return
    }
  }

  console.log(`Downloading ${DB_URL} -> ${CACHE_FILE} ...`)
  const res = spawnSync('curl', ['-fSL', '-C', '-', '-o', CACHE_FILE, DB_URL], {
    stdio: 'inherit',
  })
  if (res.status !== 0) {
    throw new Error(`curl failed with exit code ${res.status}`)
  }
}

function validatePuzzleMoves(engine, fen, movesStr) {
  const moves = movesStr.trim().split(/\s+/)
  if (moves.length < 2 || moves.length % 2 !== 0) {
    // Standard Lichess puzzles always have an even number of UCI moves:
    // setup (0), player (1), [reply (2), player (3), ...]
    return false
  }
  try {
    engine.loadFen(fen)
    for (let i = 0; i < moves.length; i++) {
      if (!engine.makeUciMove(moves[i])) return false
    }
    return true
  } catch {
    return false
  }
}

function findBand(rating) {
  for (let i = 0; i < BANDS.length; i++) {
    const b = BANDS[i]
    if (rating >= b.min && rating <= b.max) return b.key
  }
  return null
}

function primaryTheme(themesStr) {
  const skip = new Set([
    'short', 'long', 'veryLong', 'oneMove', 'middlegame', 'endgame', 'opening',
    'crushing', 'advantage', 'master', 'masterVsMaster', 'superGM',
  ])
  for (const tag of themesStr.split(/\s+/)) {
    if (tag && !skip.has(tag)) return tag
  }
  return themesStr.split(/\s+/)[0] || 'other'
}

function selectDiverse(candidates, targetCount, prefix = []) {
  const needed = Math.max(0, targetCount - prefix.length)
  if (needed === 0) return prefix.slice(0, targetCount)

  // Deterministic ranking: higher popularity, more plays, then PuzzleId
  candidates.sort((a, b) => {
    if (b.popularity !== a.popularity) return b.popularity - a.popularity
    if (b.nbPlays !== a.nbPlays) return b.nbPlays - a.nbPlays
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })

  const selected = []
  const themeCounts = new Map()
  for (const item of prefix) {
    const theme = primaryTheme(item.themes)
    themeCounts.set(theme, (themeCounts.get(theme) || 0) + 1)
  }
  const maxPerTheme = Math.max(3, Math.ceil(targetCount / 6))
  const deferred = []

  for (const item of candidates) {
    if (selected.length >= needed) break
    const theme = primaryTheme(item.themes)
    const c = themeCounts.get(theme) || 0
    if (c < maxPerTheme) {
      selected.push(item)
      themeCounts.set(theme, c + 1)
    } else {
      deferred.push(item)
    }
  }

  for (const item of deferred) {
    if (selected.length >= needed) break
    selected.push(item)
  }

  // Sort newly added puzzles gently by rating ascending (then id), keeping V1
  // prefix intact at indices 0..(prefix.length - 1).
  selected.sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1))
  return [...prefix, ...selected]
}

async function buildPacks(countPerBand, fresh) {
  const engine = new ChessEngine()
  const prefixes = new Map()
  const seenIds = new Map()
  const pools = new Map()
  const poolTargets = new Map()

  let filledBands = 0
  for (const b of BANDS) {
    const prefix = fresh
      ? []
      : loadExistingV1Prefix(engine, b, Math.min(V1_PREFIX_COUNT, countPerBand))
    prefixes.set(b.key, prefix)
    seenIds.set(b.key, new Set(prefix.map((p) => p.id)))
    pools.set(b.key, [])

    const needed = Math.max(0, countPerBand - prefix.length)
    const targetPool = needed > 0 ? Math.max(400, needed * 10) : 0
    poolTargets.set(b.key, targetPool)
    if (targetPool === 0) filledBands++
  }

  let scanned = 0
  let matched = 0

  if (filledBands < BANDS.length) {
    const zstd = spawn('zstd', ['-dc', CACHE_FILE], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    let stderrBuf = ''
    zstd.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString()
    })

    const rl = readline.createInterface({
      input: zstd.stdout,
      crlfDelay: Infinity,
    })

    let headerSkipped = false

    for await (const line of rl) {
      if (!headerSkipped) {
        headerSkipped = true
        if (line.startsWith('PuzzleId,')) continue
      }
      scanned++

      // Fast CSV split (Lichess puzzle CSV has no quoted commas in its 10 fields)
      const cols = line.split(',')
      if (cols.length < 8) continue

      const rating = parseInt(cols[3], 10)
      const bandKey = findBand(rating)
      if (!bandKey) continue

      const pool = pools.get(bandKey)
      const poolTarget = poolTargets.get(bandKey)
      if (pool.length >= poolTarget) continue

      const rd = parseInt(cols[4], 10)
      if (!(rd <= MAX_RD)) continue

      const popularity = parseInt(cols[5], 10)
      if (!(popularity >= MIN_POPULARITY)) continue

      const nbPlays = parseInt(cols[6], 10)
      if (!(nbPlays >= MIN_PLAYS)) continue

      const id = cols[0]
      const bandSeen = seenIds.get(bandKey)
      if (bandSeen.has(id)) continue

      const fen = cols[1]
      const moves = cols[2]
      const themes = cols[7]

      if (!validatePuzzleMoves(engine, fen, moves)) continue

      bandSeen.add(id)
      pool.push({ id, fen, moves, rating, themes, popularity, nbPlays })
      matched++

      if (pool.length === poolTarget) {
        filledBands++
        if (filledBands === BANDS.length) {
          rl.close()
          zstd.kill('SIGTERM')
          break
        }
      }
    }

    if (zstd.exitCode === null && zstd.signalCode === null) {
      await new Promise((resolve) => {
        zstd.once('close', resolve)
      })
    }

    if (matched === 0 && stderrBuf) {
      throw new Error(`zstd error: ${stderrBuf}`)
    }
  }

  fs.mkdirSync(OUT_CANONICAL, { recursive: true })
  fs.mkdirSync(OUT_ZEPP_RAW, { recursive: true })

  let grandTotalPuzzles = 0
  let grandTotalBytes = 0

  console.log(`\nScanned ${scanned.toLocaleString()} rows, collected ${matched} validated candidates.`)
  for (const b of BANDS) {
    const prefix = prefixes.get(b.key)
    const pool = pools.get(b.key)
    const chosen = selectDiverse(pool, countPerBand, prefix)
    if (chosen.length < countPerBand) {
      throw new Error(
        `Band ${b.key} produced only ${chosen.length}/${countPerBand} puzzles`
      )
    }
    const compact = chosen.map((p) => [p.id, p.fen, p.moves, p.rating, p.themes])
    const json = JSON.stringify(compact)

    const canonicalPath = path.join(OUT_CANONICAL, `${b.key}.json`)
    const zeppRawPath = path.join(OUT_ZEPP_RAW, `${b.key}.json`)
    fs.writeFileSync(canonicalPath, json, 'utf8')
    fs.writeFileSync(zeppRawPath, json, 'utf8')

    grandTotalPuzzles += compact.length
    grandTotalBytes += Buffer.byteLength(json, 'utf8')

    const ratings = compact.map((p) => p[3])
    const minR = ratings.length ? Math.min(...ratings) : 0
    const maxR = ratings.length ? Math.max(...ratings) : 0
    console.log(
      `  ${b.key}.json (${b.label.padEnd(5)}): ${compact.length} puzzles (${prefix.length} V1 kept) | rating ${minR}..${maxR} | ${Buffer.byteLength(json, 'utf8')} bytes`
    )
  }

  console.log(
    `\nDone: ${grandTotalPuzzles} puzzles across ${BANDS.length} bands (${(grandTotalBytes / 1024).toFixed(1)} KB total).`
  )
}

async function main() {
  const { forceDownload, fresh, countPerBand } = parseArgs(process.argv)
  ensureDatabase(forceDownload)
  await buildPacks(countPerBand, fresh)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
