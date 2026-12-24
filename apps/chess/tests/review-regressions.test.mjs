import test from 'node:test'
import assert from 'node:assert/strict'

import { ChessEngine, MAX_UNDO, algToSquare, moveFrom } from '../lib/chess-engine.js'
import { decodeUtf8Buffer } from '../lib/utf8.js'
import {
  PuzzleSession,
  STATE_PLAYER_TURN,
  STATE_OPPONENT_WAIT,
  STATE_SOLVED,
  formatThemeLabel,
} from '../lib/puzzle-session.js'
import {
  TouchMapper,
  COORD_MODE_UNKNOWN,
  COORD_MODE_ABSOLUTE,
  COORD_MODE_RELATIVE,
} from '../lib/touch-mapper.js'
import {
  PROGRESS_STORAGE_KEY,
  PROGRESS_VERSION,
  BITS_PER_WORD,
  WORD_MASK,
  wordsForCount,
  createEmptyMask,
  normalizeMask,
  isBitSet,
  setBit,
  popcount30,
  popcountMask,
  findUnsolvedFrom,
  findNextUnsolvedAfter,
  normalizeProgressState,
  createProgressStore,
} from '../lib/progress-utils.js'
import { PUZZLE_BANDS } from '../shared/constants.js'

function perft(engine, depth) {
  const buf = new Int32Array(256)
  const count = engine.generateLegalMoves(buf)
  if (depth === 1) return count
  let nodes = 0
  for (let i = 0; i < count; i++) {
    engine.makeMove(buf[i])
    nodes += perft(engine, depth - 1)
    engine.unmakeMove()
  }
  return nodes
}

test('Perft reference positions 3/4/5 + Kiwipete depth 3 (EP, promotions, castling edge cases)', () => {
  const cases = [
    ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812]],
    ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
    ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ]
  for (const [fen, expected] of cases) {
    const engine = new ChessEngine(fen)
    for (let d = 1; d <= expected.length; d++) {
      assert.equal(perft(engine, d), expected[d - 1], `perft(${d}) for ${fen}`)
    }
    assert.equal(engine.toFen(), fen, 'make/unmake must restore the exact position')
  }
})

test('Black castling both sides, rights revoked by king/rook moves', () => {
  const engine = new ChessEngine('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1')
  const moves = engine.getLegalUciMoves()
  assert.ok(moves.includes('e8g8'))
  assert.ok(moves.includes('e8c8'))

  assert.ok(engine.makeUciMove('e8c8'))
  assert.equal(engine.board[algToSquare('c8')], -6)
  assert.equal(engine.board[algToSquare('d8')], -4)
  assert.equal(engine.board[algToSquare('a8')], 0)
  assert.equal(engine.toFen().split(' ')[2], 'KQ')
  engine.unmakeMove()

  assert.ok(engine.makeUciMove('h8h7'))
  assert.equal(engine.toFen().split(' ')[2], 'KQq', 'h8 rook move revokes k')
  assert.ok(engine.makeUciMove('e1e2'))
  assert.equal(engine.toFen().split(' ')[2], 'q', 'white king move revokes KQ')
})

test('Black en passant capture and ep square only after double push', () => {
  const engine = new ChessEngine('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1')
  assert.ok(engine.makeUciMove('e2e4'))
  assert.equal(engine.toFen().split(' ')[3], 'e3')
  assert.ok(engine.getLegalUciMoves().includes('d4e3'))
  assert.ok(engine.makeUciMove('d4e3'))
  assert.equal(engine.board[algToSquare('e4')], 0, 'captured white pawn removed')
  assert.equal(engine.board[algToSquare('e3')], -1)

  engine.loadFen('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1')
  assert.ok(engine.makeUciMove('e2e3'))
  assert.equal(engine.toFen().split(' ')[3], '-')
})

test('Undo stack overflow throws instead of silently corrupting the position', () => {
  const engine = new ChessEngine('4k3/8/8/8/8/8/8/R3K3 w - - 0 1')
  // Shuffle rooks/kings back and forth until the undo stack is full
  const cycle = ['a1a2', 'e8d8', 'a2a1', 'd8e8']
  for (let i = 0; i < MAX_UNDO; i++) {
    assert.ok(engine.makeUciMove(cycle[i % 4]), `ply ${i}`)
  }
  const fen = engine.toFen()
  assert.throws(() => engine.generateLegalMoves(), /undo stack overflow/)
  assert.equal(engine.toFen(), fen, 'board untouched when overflow is detected')
})

test('Alternative mate accepted at a non-final step; restart restores setup position', () => {
  // Expected line: Rb2-b7 (quiet) c6-c5 Ra1-a8#, but Ra1-a8# is already an immediate mate.
  const puzzle = ['altmid', '6k1/2p2ppp/8/8/8/8/1R6/R5K1 b - - 0 1', 'c7c6 b2b7 c6c5 a1a8', 1000, 'mate mateIn2']
  const session = new PuzzleSession()
  session.load(puzzle)
  const setupFen = session.engine.toFen()

  const res = session.submitMove(algToSquare('a1'), algToSquare('a8'))
  assert.equal(res.outcome, 'solved')
  assert.equal(res.altMate, true)
  assert.equal(session.state, STATE_SOLVED)
  assert.equal(session.getPlayerCompletedMoves(), session.getPlayerTotalMoves())

  // Submitting after solved is rejected
  assert.equal(session.submitMove(algToSquare('g1'), algToSquare('f1')).outcome, 'not_ready')

  session.restart()
  assert.equal(session.state, STATE_PLAYER_TURN)
  assert.equal(session.engine.toFen(), setupFen)
  assert.equal(session.stepIndex, 1)
})

test('Session guards: illegal move, reply only while waiting, hint reset after correct move', () => {
  const puzzle = ['t2', '6rk/5p1p/5p2/8/8/5Q2/5PPP/6K1 b - - 0 1', 'g8g6 f3a8 g6g8 a8g8', 1200, 'backRankMate']
  const session = new PuzzleSession()
  session.load(puzzle)

  assert.equal(session.applyOpponentReply(), null, 'no reply while it is the player turn')
  assert.equal(session.submitMove(algToSquare('f3'), algToSquare('f8')).outcome, 'illegal')
  assert.equal(session.mistakes, 0, 'illegal moves are not counted as mistakes')

  session.requestHint()
  assert.equal(session.hintFrom, algToSquare('f3'))
  const r = session.submitMove(algToSquare('f3'), algToSquare('a8'))
  assert.equal(r.outcome, 'correct')
  assert.equal(session.state, STATE_OPPONENT_WAIT)
  assert.equal(session.hintFrom, -1)
  assert.equal(session.requestHint(), null, 'no hint while waiting for the reply')
  assert.equal(session.submitMove(algToSquare('a8'), algToSquare('g8')).outcome, 'not_ready')
  session.applyOpponentReply()
  assert.equal(session.getPlayerCompletedMoves(), 1)
  assert.equal(session.getPlayerTotalMoves(), 2)
})

test('formatThemeLabel prefers "Mate in N" / "Mate em N" over the generic "mate" tag', () => {
  assert.equal(formatThemeLabel('mate mateIn2 middlegame short'), 'Mate in 2')
  assert.equal(formatThemeLabel('attackingF2F7 mate mateIn1 oneMove opening'), 'Mate in 1')
  assert.equal(formatThemeLabel('mate long'), 'Mate')
  assert.equal(formatThemeLabel(''), 'Tactics')

  assert.equal(formatThemeLabel('mate mateIn2 middlegame short', 'pt'), 'Mate em 2')
  assert.equal(formatThemeLabel('attackingF2F7 mate mateIn1 oneMove opening', 'pt'), 'Mate em 1')
  assert.equal(formatThemeLabel('mate long', 'pt'), 'Mate')
  assert.equal(formatThemeLabel('', 'pt'), 'Tática')
})

test('TouchMapper: absolute default, flipped board, and latching of the real coordinate space', () => {
  // Bip 6 geometry: board at (15, 45), 360x360, 45px squares
  const abs = new TouchMapper(15, 45, 360, 45, true)
  assert.equal(abs.toSquare(15, 45, false), algToSquare('a8'))
  assert.equal(abs.toSquare(374, 404, false), algToSquare('h1'))
  assert.equal(abs.mode, COORD_MODE_ABSOLUTE, 'y >= 360 can only be absolute')
  assert.equal(abs.toSquare(15, 45, true), algToSquare('h1'), 'flipped for Black')
  assert.equal(abs.toSquare(400, 100, false), -1)

  // Runtime actually reports canvas-local coordinates; default (absolute) is wrong
  const rel = new TouchMapper(15, 45, 360, 45, true)
  // Out-of-bounds drag-off release must NOT latch a mode
  assert.equal(rel.toSquare(400, 100, false), -1)
  assert.equal(rel.toSquare(-10, 100, false), -1)
  assert.equal(rel.mode, COORD_MODE_UNKNOWN, 'out-of-bounds touches must not latch mode')
  // Ambiguous tap (200, 200): under default absolute (15, 45) -> lx=185 (col 4='e'), ly=155 (row 3='5') => e5
  assert.equal(rel.toSquare(200, 200, false), algToSquare('e5'), 'ambiguous tap uses default')
  assert.equal(rel.mode, COORD_MODE_UNKNOWN)
  // Tap on the top row (local y < 45) latches widget-local mode
  assert.equal(rel.toSquare(100, 10, false), algToSquare('c8'))
  assert.equal(rel.mode, COORD_MODE_RELATIVE)
  assert.equal(rel.toSquare(200, 200, false), algToSquare('e4'), 'now mapped as canvas-local')
  assert.equal(rel.toSquare(0, 0, false), algToSquare('a8'))
  assert.equal(rel.toSquare(359, 359, false), algToSquare('h1'))
})

test('Malformed UCI strings and bogus FEN en passant squares are rejected', () => {
  const engine = new ChessEngine()
  assert.equal(engine.findLegalMoveUci('e2e4x'), 0, 'invalid 5th char must be rejected')
  assert.equal(engine.findLegalMoveUci('e2e4qq'), 0, 'overlong UCI must be rejected')
  assert.equal(engine.findLegalMoveUci('e2e'), 0, 'short UCI must be rejected')
  assert.ok(engine.findLegalMoveUci('e2e4') > 0)

  // Bogus FEN with White to move and ep square on rank 3 (impossible for White EP)
  engine.loadFen('4k3/8/8/8/8/8/3PP3/4K3 w - e3 0 1')
  assert.equal(
    engine.getLegalUciMoves().includes('d2e3'),
    false,
    'White pawn must not capture en passant on rank 3 or remove own pawn'
  )
})

test('Progress helpers: multi-word bitmask (>30 puzzles), boundaries, and wrap-around', () => {
  assert.equal(BITS_PER_WORD, 30)
  assert.equal(wordsForCount(30), 1)
  assert.equal(wordsForCount(143), 5)
  assert.equal(wordsForCount(150), 5)
  assert.equal(popcount30(0b1011), 3)
  assert.equal(popcount30(0x7fffffff), 30)

  // Legacy 30-bit integer compatibility
  const legacyMask = (1 << 0) | (1 << 1) | (1 << 3)
  assert.equal(findUnsolvedFrom(legacyMask, 30, 0), 2)
  assert.equal(findUnsolvedFrom(legacyMask, 30, 3), 4)
  assert.equal(findNextUnsolvedAfter(legacyMask, 30, 1), 2)
  assert.equal(findNextUnsolvedAfter(legacyMask, 30, 2), 4, 'skips solved #3')

  const allButLast30 = WORD_MASK & ~(1 << 29)
  assert.equal(findNextUnsolvedAfter(allButLast30, 30, 5), 29)
  assert.equal(findNextUnsolvedAfter(allButLast30, 30, 29), 29, 'only one unsolved left')

  assert.equal(findUnsolvedFrom(WORD_MASK, 30, 7), 7)
  assert.equal(findNextUnsolvedAfter(WORD_MASK, 30, 29), 0, 'band complete: sequential replay')

  // Multi-word bitmask for 150 puzzles across word boundaries (0, 29, 30, 59, 60, 149)
  const mask150 = createEmptyMask(150)
  assert.deepEqual(mask150, [0, 0, 0, 0, 0])
  for (const idx of [0, 29, 30, 31, 59, 60, 149]) {
    setBit(mask150, idx, 150)
  }
  // Out-of-bounds indices must be ignored
  setBit(mask150, -1, 150)
  setBit(mask150, 150, 150)
  assert.equal(popcountMask(mask150, 150), 7)
  assert.equal(isBitSet(mask150, 29, 150), true)
  assert.equal(isBitSet(mask150, 30, 150), true)
  assert.equal(isBitSet(mask150, 32, 150), false)
  assert.equal(isBitSet(mask150, 149, 150), true)
  assert.equal(isBitSet(mask150, 150, 150), false)
  assert.equal(findUnsolvedFrom(mask150, 150, 29), 32, 'crosses 29->30->31 word boundary')
  assert.equal(findNextUnsolvedAfter(mask150, 150, 148), 1, 'wraps 149->0->1')

  // Non-multiple-of-30 band size (e.g. 143) masks off unused trailing bits
  const fullDirty = [WORD_MASK, WORD_MASK, WORD_MASK, WORD_MASK, WORD_MASK]
  const norm143 = normalizeMask(fullDirty, 143)
  assert.equal(popcountMask(norm143, 143), 143)
  assert.equal(isBitSet(norm143, 142, 143), true)
  assert.equal(isBitSet(norm143, 143, 143), false)

  // All 150 solved except #149
  const all150 = [WORD_MASK, WORD_MASK, WORD_MASK, WORD_MASK, WORD_MASK]
  const allBut149 = [WORD_MASK, WORD_MASK, WORD_MASK, WORD_MASK, WORD_MASK & ~(1 << 29)]
  assert.equal(popcountMask(allBut149, 150), 149)
  assert.equal(findNextUnsolvedAfter(allBut149, 150, 10), 149)
  assert.equal(findNextUnsolvedAfter(allBut149, 150, 149), 149)
  assert.equal(popcountMask(all150, 150), 150)
  assert.equal(findUnsolvedFrom(all150, 150, 42), 42)
  assert.equal(findNextUnsolvedAfter(all150, 150, 149), 0, '150/150 solved replays sequentially')
})

test('Progress store: V1/V2 migration to slim V3 drops cleanMask, preserves solved bits, and supports 150/band', () => {
  const backing = {}
  let writes = 0
  const mockStorage = {
    getItem(k) {
      return Object.prototype.hasOwnProperty.call(backing, k) ? backing[k] : undefined
    },
    setItem(k, v) {
      writes++
      backing[k] = v
    },
  }

  // Seed legacy V1 state: r800 completely solved (30/30), r1200 partially solved (bits 0, 5, 29)
  const v1Payload = {
    version: 1,
    lastBand: 'r1200',
    bands: {
      r800: { cursor: 0, mask: 0x3fffffff, cleanMask: 0x15555555 },
      r1200: {
        cursor: 7,
        mask: (1 << 0) | (1 << 5) | (1 << 29),
        cleanMask: (1 << 0) | (1 << 29),
      },
    },
  }
  backing[PROGRESS_STORAGE_KEY] = JSON.stringify(v1Payload)

  // Direct normalizeProgressState check (V1 -> V3)
  const { state: preview, migrated } = normalizeProgressState(backing[PROGRESS_STORAGE_KEY], PUZZLE_BANDS)
  assert.equal(migrated, true)
  assert.equal(preview.version, PROGRESS_VERSION)
  assert.equal(PROGRESS_VERSION, 3)
  assert.deepEqual(preview.bands.r800.mask, [0x3fffffff, 0, 0, 0, 0])
  assert.equal('cleanMask' in preview.bands.r800, false, 'cleanMask removed in V3')

  // Load via store: migrates & persists slim V3 back to storage
  const store = createProgressStore(mockStorage, PUZZLE_BANDS)
  const state = store.loadProgress()
  assert.equal(writes, 1, 'migrated V3 state persisted automatically')
  assert.equal(state.version, 3)
  assert.equal(state.lastBand, 'r1200')
  assert.equal(backing[PROGRESS_STORAGE_KEY].includes('cleanMask'), false)
  assert.equal(store.getBandSolvedCount(state, 'r800'), 30)
  assert.equal(store.isPuzzleSolved(state, 'r800', 0), true)
  assert.equal(store.isPuzzleSolved(state, 'r800', 29), true)
  assert.equal(store.isPuzzleSolved(state, 'r800', 30), false)
  // User who finished all 30 V1 puzzles in r800 lands straight on new puzzle #30!
  assert.equal(store.getNextPuzzleIndex(state, 'r800', 150), 30)

  assert.equal(store.getBandSolvedCount(state, 'r1200'), 3)
  assert.equal(store.isPuzzleSolved(state, 'r1200', 5), true)
  assert.equal(store.isPuzzleSolved(state, 'r1200', 6), false)
  assert.equal(store.isPuzzleSolved(state, 'r1200', 29), true)
  assert.deepEqual(store.getTotalProgress(state), { solved: 33, total: 1050 })

  // Solve puzzles past bit 30 (indices 30, 75, 149) and reload in a fresh store
  store.markPuzzleSolved(state, 'r1200', 30, 150)
  store.markPuzzleSolved(state, 'r1200', 75, 150)
  store.markPuzzleSolved(state, 'r1200', 149, 150)
  assert.equal(state.bands.r1200.cursor, 0, 'cursor wraps from 149 to 0')

  const writesBeforeReload = writes
  const reloaded = createProgressStore(mockStorage, PUZZLE_BANDS).loadProgress()
  assert.equal(writes, writesBeforeReload, 'loading already-migrated V3 does not rewrite')
  assert.equal(store.getBandSolvedCount(reloaded, 'r1200'), 6)
  assert.equal(store.isPuzzleSolved(reloaded, 'r1200', 30), true)
  assert.equal(store.isPuzzleSolved(reloaded, 'r1200', 75), true)
  assert.equal(store.isPuzzleSolved(reloaded, 'r1200', 149), true)
  assert.equal(store.getNextPuzzleIndex(reloaded, 'r1200', 150), 1, 'cursor 0 solved -> skips to 1')
  assert.equal(store.getFollowingPuzzleIndex(reloaded, 'r1200', 28, 150), 31, 'skips solved 29 and 30')
  assert.deepEqual(store.getTotalProgress(reloaded), { solved: 36, total: 1050 })

  // V2 -> V3 migration drops cleanMask while preserving all 150-bit mask words
  const v2Payload = {
    version: 2,
    lastBand: 'r1400',
    bands: {
      r1400: {
        cursor: 42,
        mask: [0x1, 0x2, 0x4, 0x8, 0x10],
        cleanMask: [0x1, 0, 0, 0, 0],
      },
    },
  }
  backing[PROGRESS_STORAGE_KEY] = JSON.stringify(v2Payload)
  const writesBeforeV2 = writes
  const migratedFromV2 = createProgressStore(mockStorage, PUZZLE_BANDS).loadProgress()
  assert.equal(writes, writesBeforeV2 + 1, 'V2 migrated and re-persisted as V3')
  assert.equal(migratedFromV2.version, 3)
  assert.equal(migratedFromV2.lastBand, 'r1400')
  assert.equal(migratedFromV2.bands.r1400.cursor, 42)
  assert.deepEqual(migratedFromV2.bands.r1400.mask, [0x1, 0x2, 0x4, 0x8, 0x10])
  assert.equal('cleanMask' in migratedFromV2.bands.r1400, false)
  assert.equal(backing[PROGRESS_STORAGE_KEY].includes('cleanMask'), false)

  // Corrupt JSON degrades cleanly to default V3 state
  backing[PROGRESS_STORAGE_KEY] = '{corrupt'
  const fallback = createProgressStore(mockStorage, PUZZLE_BANDS).loadProgress()
  assert.equal(fallback.version, 3)
  assert.deepEqual(store.getTotalProgress(fallback), { solved: 0, total: 1050 })
})

test('ChessEngine V1.5: per-square move gen parity, external pseudo buffer, draw rules & position key', () => {
  // Verify generateLegalMovesFrom matches generateLegalMoves for every square on complex positions
  const fens = [
    'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
    '7k/8/8/K2pP2r/8/8/8/8 w - d6 0 1',
  ]
  const allBuf = new Int32Array(256)
  const extPseudo = new Int32Array(256)
  const sqBuf = new Int32Array(64)

  for (const fen of fens) {
    const engine = new ChessEngine(fen)
    const total = engine.generateLegalMoves(allBuf, extPseudo)
    let sumPerSq = 0
    for (let sq = 0; sq < 64; sq++) {
      const c = engine.generateLegalMovesFrom(sq, sqBuf)
      sumPerSq += c
      const expected = []
      for (let i = 0; i < total; i++) {
        if (moveFrom(allBuf[i]) === sq) expected.push(allBuf[i])
      }
      assert.deepEqual(Array.from(sqBuf.subarray(0, c)), expected, `parity at sq=${sq} for ${fen}`)
    }
    assert.equal(sumPerSq, total)
  }

  // Draw detection: 50-move rule
  const e = new ChessEngine('4k3/8/8/8/8/8/4R3/4K3 w - - 99 60')
  assert.equal(e.isFiftyMoveDraw(), false)
  assert.equal(e.isDraw(), false)
  assert.equal(e.isGameOver(), false)
  assert.ok(e.makeUciMove('e2e3'))
  assert.equal(e.isFiftyMoveDraw(), true)
  assert.equal(e.isDraw(), true)
  assert.equal(e.isGameOver(), true)

  // Draw detection: insufficient material (FIDE rules)
  const insufficient = [
    '4k3/8/8/8/8/8/8/4K3 w - - 0 1',         // K vs K
    '4k3/8/8/8/8/8/8/4K1N1 w - - 0 1',       // K+N vs K
    '4k3/8/8/8/8/8/8/4K1B1 w - - 0 1',       // K+B vs K
    '4k1b1/8/8/8/8/8/8/4K2B w - - 0 1',      // K+B(light h1) vs K+B(light g8): (0+6)&1=0, (7+7)&1=0
  ]
  for (const fen of insufficient) {
    e.loadFen(fen)
    assert.equal(e.isInsufficientMaterial(), true, `Expected insufficient material: ${fen}`)
    assert.equal(e.isDraw(), true)
  }

  const sufficient = [
    '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1',       // K+P vs K
    '4k1b1/8/8/8/8/8/8/4K1B1 w - - 0 1',     // K+B(dark g1) vs K+B(light g8)
    '4k1n1/8/8/8/8/8/8/4K1N1 w - - 0 1',     // K+N vs K+N
    '4k3/8/8/8/8/8/8/3BK1N1 w - - 0 1',      // K+B+N vs K
    '4k3/8/8/8/8/8/8/2B1K2B w - - 0 1',      // K+B(dark c1)+B(light h1) vs K
  ]
  for (const fen of sufficient) {
    e.loadFen(fen)
    assert.equal(e.isInsufficientMaterial(), false, `Expected sufficient material: ${fen}`)
  }

  // Position key normalizes ineffective EP square vs real EP capture
  e.loadFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')
  assert.equal(e.getPositionKey().endsWith(' -'), true, 'no black pawn can capture on e3')
  e.loadFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1')
  assert.equal(e.getPositionKey().endsWith(' d6'), true, 'white pawn on e5 can capture EP on d6')
})

test('PuzzleSession snapshot & restore preserves mid-puzzle progress, hints, and solved states', () => {
  const puzzle = [
    'snap01',
    '6rk/5p1p/5p2/8/8/5Q2/5PPP/6K1 b - - 0 1',
    'g8g6 f3a8 g6g8 a8g8',
    1200,
    'backRankMate short',
  ]

  // 1. Mid-puzzle with active hint
  const s1 = new PuzzleSession()
  s1.load(puzzle)
  s1.submitMove(algToSquare('f3'), algToSquare('a8'))
  s1.applyOpponentReply()
  s1.requestHint()
  const fenMid = s1.engine.toFen()
  const snapMid = s1.getSnapshot()

  const s1Restored = new PuzzleSession()
  s1Restored.restoreSnapshot(puzzle, snapMid)
  assert.equal(s1Restored.engine.toFen(), fenMid)
  assert.equal(s1Restored.state, STATE_PLAYER_TURN)
  assert.equal(s1Restored.stepIndex, 3)
  assert.equal(s1Restored.hintLevel, 1)
  assert.equal(s1Restored.hintFrom, algToSquare('a8'))

  // 2. Snapshot taken while waiting for opponent reply completes reply cleanly on restore
  const s2 = new PuzzleSession()
  s2.load(puzzle)
  s2.submitMove(algToSquare('f3'), algToSquare('a8'))
  assert.equal(s2.state, STATE_OPPONENT_WAIT)
  const snapWait = s2.getSnapshot()

  const s2Restored = new PuzzleSession()
  s2Restored.restoreSnapshot(puzzle, snapWait)
  assert.equal(s2Restored.engine.toFen(), fenMid)
  assert.equal(s2Restored.state, STATE_PLAYER_TURN)

  // 3. Normal solved state restore
  s1Restored.submitMove(algToSquare('a8'), algToSquare('g8'))
  assert.equal(s1Restored.state, STATE_SOLVED)
  const fenSolved = s1Restored.engine.toFen()
  const s3Restored = new PuzzleSession()
  s3Restored.restoreSnapshot(puzzle, s1Restored.getSnapshot())
  assert.equal(s3Restored.state, STATE_SOLVED)
  assert.equal(s3Restored.engine.toFen(), fenSolved)

  // 4. Alternative mate solved state restore
  const altPuzzle = [
    'alt01',
    '6k1/2p2ppp/8/8/8/8/1R6/R5K1 b - - 0 1',
    'c7c6 a1a8',
    900,
    'mateIn1',
  ]
  const s4 = new PuzzleSession()
  s4.load(altPuzzle)
  s4.submitMove(algToSquare('b2'), algToSquare('b8'))
  const fenAlt = s4.engine.toFen()
  const s4Restored = new PuzzleSession()
  s4Restored.restoreSnapshot(altPuzzle, s4.getSnapshot())
  assert.equal(s4Restored.state, STATE_SOLVED)
  assert.equal(s4Restored.engine.toFen(), fenAlt)
})

test('decodeUtf8Buffer handles multi-chunk ASCII, multi-byte UTF-8, and partial lengths', () => {
  const encode = (str) => {
    const buf = Buffer.from(str, 'utf8')
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  }

  assert.equal(decodeUtf8Buffer(new ArrayBuffer(0), 0), '')

  // Long ASCII crossing multiple 1024-byte chunks (simulates 21 KB puzzle pack)
  const longAscii = '["00sHx","rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"],'.repeat(60)
  assert.equal(decodeUtf8Buffer(encode(longAscii)), longAscii)

  // Mixed ASCII + 2-byte (PT accents) + 3-byte (·, —, ♔) + 4-byte (emoji)
  const mixed = 'Configurações · Errou — refaz ♔ ♟ 🚀 ' + 'a'.repeat(1023) + 'é' + 'b'.repeat(1025) + '🎉'
  assert.equal(decodeUtf8Buffer(encode(mixed)), mixed)

  // Respects explicit byteLength smaller than buffer size
  const ab = encode('abcdef')
  assert.equal(decodeUtf8Buffer(ab, 3), 'abc')
})
