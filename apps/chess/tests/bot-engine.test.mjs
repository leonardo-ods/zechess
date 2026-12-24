import test from 'node:test'
import assert from 'node:assert/strict'

import { ChessEngine, START_FEN } from '../lib/chess-engine.js'
import { OPENING_BOOK, lookupBookMove } from '../lib/opening-book.js'
import {
  BotEngine,
  evaluatePosition,
  computeZobristHash,
} from '../lib/bot-engine.js'

test('OPENING_BOOK contains valid position keys and 100% legal UCI moves', () => {
  const keys = Object.keys(OPENING_BOOK)
  assert.ok(keys.length >= 40, `expected >= 40 book positions, got ${keys.length}`)

  const engine = new ChessEngine()
  for (const key of keys) {
    // Reconstruct FEN from position key (append halfmove=0 fullmove=1)
    engine.loadFen(`${key} 0 1`)
    assert.equal(engine.getPositionKey(), key, `position key round-trip mismatch: ${key}`)
    const moves = OPENING_BOOK[key]
    assert.ok(Array.isArray(moves) && moves.length > 0, `empty moves at ${key}`)
    for (const uci of moves) {
      assert.ok(engine.findLegalMoveUci(uci) > 0, `illegal book move ${uci} at ${key}`)
    }
  }

  engine.reset()
  const bm = lookupBookMove(engine, () => 0.1)
  assert.ok(bm > 0, 'start position returns a book move')
})

test('PeSTO evaluation symmetry and Zobrist hash stability', () => {
  const e = new ChessEngine(START_FEN)
  assert.equal(evaluatePosition(e), 0, 'starting position must be balanced')

  const [h1, l1] = computeZobristHash(e)
  e.makeUciMove('e2e4')
  const [h2, l2] = computeZobristHash(e)
  assert.equal(h1 === h2 && l1 === l2, false, 'hash must change after move')
  e.unmakeMove()
  const [h3, l3] = computeZobristHash(e)
  assert.equal(h3, h1)
  assert.equal(l3, l1)

  // White up a queen evaluates strongly positive for White, strongly negative for Black
  e.loadFen('4k3/8/8/8/8/8/8/3QK3 w - - 0 1')
  assert.ok(evaluatePosition(e) > 800)
  e.loadFen('4k3/8/8/8/8/8/8/3QK3 b - - 0 1')
  assert.ok(evaluatePosition(e) < -800)
})

test('BotEngine finds Mate in 1, captures hanging queen, and avoids blundering mate', () => {
  const bot = new BotEngine()

  // Mate in 1: White Ra1-a8# or Rb2-b8#
  const mateFen = '6k1/2p2ppp/8/8/8/8/1R6/R5K1 w - - 0 1'
  for (const level of ['easy', 'medium', 'hard']) {
    const e = new ChessEngine(mateFen)
    const res = bot.chooseMoveSync(e, level, {
      skipBook: true,
      maxDepth: level === 'easy' ? 1 : 2,
      timeBudgetMs: 400,
    })
    assert.ok(res.move > 0, `${level} must return a move`)
    e.makeMove(res.move)
    assert.equal(e.isCheckmate(), true, `${level} must play mate in 1 (played ${res.uci})`)
  }

  // Hanging Black queen on d5 attacked by White rook on d1
  const queenFen = '6k1/5ppp/8/3q4/8/8/5PPP/3R2K1 w - - 0 1'
  for (const level of ['medium', 'hard']) {
    const e = new ChessEngine(queenFen)
    const res = bot.chooseMoveSync(e, level, {
      skipBook: true,
      maxDepth: 2,
      timeBudgetMs: 400,
    })
    assert.equal(res.uci, 'd1d5', `${level} must capture hanging queen`)
  }

  // Must NOT play g2-g4?? (Fool's mate blunder allowing ...Qh4#)
  const avoidFen = 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2'
  for (const level of ['medium', 'hard']) {
    const e = new ChessEngine(avoidFen)
    const res = bot.chooseMoveSync(e, level, {
      skipBook: true,
      maxDepth: 2,
      timeBudgetMs: 500,
      rng: () => 0.5,
    })
    assert.notEqual(res.uci, 'g2g4', `${level} must not allow mate in 1`)
  }

  bot.destroy()
})

test('BotEngine preserves engine state on sync abort, async search, cancel, and destroy', async () => {
  const bot = new BotEngine()
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3'
  const e = new ChessEngine(fen)

  // Forced abort via tiny maxNodes leaves FEN and _undoPly untouched
  const aborted = bot.chooseMoveSync(e, 'hard', {
    skipBook: true,
    maxDepth: 6,
    maxNodes: 300,
    timeBudgetMs: 500,
  })
  assert.equal(e.toFen(), fen)
  assert.equal(e._undoPly, 0)
  assert.ok(aborted.move > 0 && e.findLegalMoveUci(aborted.uci) > 0)

  // Quick hard search NPS diagnostic (kept fast for CI)
  const diag = bot.chooseMoveSync(e, 'hard', {
    skipBook: true,
    maxDepth: 3,
    timeBudgetMs: 500,
  })
  const nps = diag.elapsedMs > 0 ? Math.round((diag.nodes * 1000) / diag.elapsedMs) : diag.nodes
  console.log(`[bot-bench] depth=${diag.depth} nodes=${diag.nodes} ms=${diag.elapsedMs} nps=${nps} move=${diag.uci}`)
  assert.equal(e.toFen(), fen)
  assert.equal(e._undoPly, 0)

  // Async search returns a legal move via callback
  const asyncRes = await new Promise((resolve) => {
    bot.thinkAsync(e, 'medium', {
      skipBook: true,
      maxDepth: 2,
      sliceMs: 5,
      timeBudgetMs: 500,
      onDone: resolve,
    })
  })
  assert.ok(asyncRes.move > 0 && e.findLegalMoveUci(asyncRes.uci) > 0)
  assert.equal(e.toFen(), fen)
  assert.equal(e._undoPly, 0)

  // Cancel prevents onDone from firing and leaves engine untouched
  let fired = false
  bot.thinkAsync(e, 'hard', {
    skipBook: true,
    maxDepth: 4,
    sliceMs: 5,
    timeBudgetMs: 1000,
    onDone: () => {
      fired = true
    },
  })
  bot.cancel()
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(fired, false, 'cancelled search must not invoke onDone')
  assert.equal(e.toFen(), fen)
  assert.equal(e._undoPly, 0)

  // destroy() frees transposition table and subsequent search re-allocates cleanly
  bot.destroy()
  assert.equal(bot._ttKeyHi, null)
  const afterDestroy = bot.chooseMoveSync(e, 'medium', {
    skipBook: true,
    maxDepth: 1,
    timeBudgetMs: 200,
  })
  assert.ok(afterDestroy.move > 0)
  assert.notEqual(bot._ttKeyHi, null)
  bot.destroy()
})

test('Regression #14: thinkAsync invokes onDone on forced single legal move and opening book fast-paths', async () => {
  const bot = new BotEngine()

  // 1. Exact Bip 6 check position: Black Kf8 in check from Qe7+ (protected by Re1) -> only legal move is f8g8
  const checkFen = 'r1b2k1r/ppp1Qppp/5n2/2nP4/2B4N/1P6/P1PP1PPP/RNb1R1K1 b - - 0 11'
  const checkEngine = new ChessEngine(checkFen)
  assert.deepEqual(checkEngine.getLegalUciMoves(), ['f8g8'])

  const forcedRes = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('thinkAsync hung on single legal move')), 500)
    bot.thinkAsync(checkEngine, 'easy', {
      skipBook: true,
      onDone: (res) => {
        clearTimeout(t)
        resolve(res)
      },
    })
  })
  assert.equal(forcedRes.uci, 'f8g8')
  assert.equal(forcedRes.fromBook, false)
  assert.equal(checkEngine.toFen(), checkFen)

  // 2. Opening book fast-path via thinkAsync (hard always uses book on move 1)
  const startEngine = new ChessEngine(START_FEN)
  const bookRes = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('thinkAsync hung on opening book fast-path')), 500)
    bot.thinkAsync(startEngine, 'hard', {
      rng: () => 0.0,
      onDone: (res) => {
        clearTimeout(t)
        resolve(res)
      },
    })
  })
  assert.equal(bookRes.fromBook, true)
  assert.ok(bookRes.move > 0 && startEngine.findLegalMoveUci(bookRes.uci) > 0)

  // 3. Cancellation still suppresses onDone on fast-paths
  let fired = false
  bot.thinkAsync(checkEngine, 'easy', {
    skipBook: true,
    onDone: () => {
      fired = true
    },
  })
  bot.cancel()
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(fired, false, 'cancel() must still suppress fast-path callback')

  bot.destroy()
})

test('Regression #17: bot never plays blind Qxpawn+ blunder on tight budget and solves Mate in 2', () => {
  const bot = new BotEngine()

  // 1. Queen on h4 attacked by Nf3; under tight maxNodes=256 bot must NOT fall back to depth=0 f6e4 blunder
  const attackedQueenFen = 'r1bqkb1r/ppp2ppp/2np1n2/4p3/2B1P2q/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 0 6'
  const e1 = new ChessEngine(attackedQueenFen)
  const r1 = bot.chooseMoveSync(e1, 'hard', {
    skipBook: true,
    maxNodes: 256,
    timeBudgetMs: 10000,
  })
  assert.ok(r1.depth >= 1, `expected depth >= 1, got ${r1.depth}`)
  assert.equal(r1.uci.startsWith('h4'), true, `expected Queen retreat/capture, got ${r1.uci}`)
  assert.notEqual(r1.uci, 'h4f2', 'must not sacrifice Queen on f2')

  // 2. Tempting Qxpawn+ check onto f2 defended by Ke1: Easy/Medium/Hard must all refuse Qxf2+
  const qxpFen = 'r1b1kbnr/pppp1ppp/2n5/4p3/2B1P2q/2N5/PPPP1PPP/R1BQK1NR b KQkq - 0 4'
  for (const level of ['easy', 'medium', 'hard']) {
    const e2 = new ChessEngine(qxpFen)
    const r2 = bot.chooseMoveSync(e2, level, {
      skipBook: true,
      timeBudgetMs: 1500,
      rng: () => 0.5,
    })
    assert.notEqual(r2.uci, 'h4f2', `${level} must not sacrifice Queen for f2 pawn check`)
    assert.notEqual(r2.uci, 'h4h2', `${level} must not hang Queen on h2`)
  }

  // 3. Hard solves forced Mate in 2 (1. Rxa8 Rxa8 2. Rxa8#)
  const mate2Fen = 'r2r2k1/5ppp/8/8/8/8/R4PPP/R5K1 w - - 0 1'
  const e3 = new ChessEngine(mate2Fen)
  const r3 = bot.chooseMoveSync(e3, 'hard', {
    skipBook: true,
    maxDepth: 3,
    timeBudgetMs: 1500,
  })
  assert.equal(r3.uci, 'a2a8', `expected Rxa8 forcing mate in 2, got ${r3.uci}`)

  // 4. Hard reaches much higher NPS with lazy legality & capture-only qsearch
  const mgFen = 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 7'
  const e4 = new ChessEngine(mgFen)
  const r4 = bot.chooseMoveSync(e4, 'hard', {
    skipBook: true,
    maxDepth: 4,
    timeBudgetMs: 3000,
  })
  const nps = r4.elapsedMs > 0 ? Math.round((r4.nodes * 1000) / r4.elapsedMs) : r4.nodes
  console.log(`[bot-bench-v161] depth=${r4.depth} nodes=${r4.nodes} ms=${r4.elapsedMs} nps=${nps} move=${r4.uci}`)
  assert.equal(r4.depth, 4)

  bot.destroy()
})
