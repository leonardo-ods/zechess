import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  WHITE,
  BLACK,
  QUEEN,
  KNIGHT,
  algToSquare,
  promoCharToType,
} from '../lib/chess-engine.js'
import {
  PuzzleSession,
  STATE_PLAYER_TURN,
  STATE_OPPONENT_WAIT,
  STATE_SOLVED,
  formatThemeLabel,
} from '../lib/puzzle-session.js'
import { PUZZLE_BANDS } from '../shared/constants.js'
import { handleSideServiceRequest } from '../app-side/index.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.resolve(__dirname, '..')

test('PuzzleSession applies Moves[0] automatically, handles wrong move undo, and completes multi-move solution', () => {
  // Position before Black's blunder Rg8-g6?? allowing White:
  // 1. Qh5+ Kg7 (forced) 2. Qh7#
  const puzzle = [
    'test01',
    '6rk/5p1p/5p2/8/8/5Q2/5PPP/6K1 b - - 0 1',
    'g8g6 f3a8 g6g8 a8g8',
    1200,
    'backRankMate short',
  ]

  const session = new PuzzleSession()
  const info = session.load(puzzle)

  // Moves[0] = g8g6 applied as setup move; now it's White's turn
  assert.equal(session.state, STATE_PLAYER_TURN)
  assert.equal(session.playerColor, WHITE)
  assert.equal(session.lastMoveFrom, algToSquare('g8'))
  assert.equal(session.lastMoveTo, algToSquare('g6'))
  assert.equal(info.themeLabel, 'Back rank')
  assert.equal(formatThemeLabel('backRankMate short', 'pt'), 'Mate corredor')

  const fenAfterSetup = session.engine.toFen()

  // Wrong legal move (g1f1) must NOT alter board state
  const wrong = session.submitMove(algToSquare('g1'), algToSquare('f1'))
  assert.equal(wrong.outcome, 'wrong')
  assert.equal(session.mistakes, 1)
  assert.equal(session.hadMistake, true)
  assert.equal(session.state, STATE_PLAYER_TURN)
  assert.equal(session.engine.toFen(), fenAfterSetup)

  // Hint level 1 -> origin f3; Hint level 2 -> f3 to a8
  const h1 = session.requestHint()
  assert.equal(h1.level, 1)
  assert.equal(h1.fromSq, algToSquare('f3'))
  assert.equal(h1.toSq, -1)
  const h2 = session.requestHint()
  assert.equal(h2.level, 2)
  assert.equal(h2.toSq, algToSquare('a8'))

  // Correct first player move: f3a8
  const step1 = session.submitMove(algToSquare('f3'), algToSquare('a8'))
  assert.equal(step1.outcome, 'correct')
  assert.equal(step1.replyUci, 'g6g8')
  assert.equal(session.state, STATE_OPPONENT_WAIT)

  // Auto opponent reply: g6g8
  const reply = session.applyOpponentReply()
  assert.equal(reply.state, STATE_PLAYER_TURN)
  assert.equal(session.lastMoveFrom, algToSquare('g6'))
  assert.equal(session.lastMoveTo, algToSquare('g8'))

  // Final player move: a8g8
  const step2 = session.submitMove(algToSquare('a8'), algToSquare('g8'))
  assert.equal(step2.outcome, 'solved')
  assert.equal(step2.altMate, false)
  assert.equal(session.state, STATE_SOLVED)
})

test('PuzzleSession accepts alternative checkmate on the final step', () => {
  // After Black setup move c7c6 (f7/g7/h7 block king escape), White has TWO mates in 1:
  // Expected in solution: a1a8# (back-rank rook mate)
  // Alternative legal mate: b2b8# (also back-rank rook mate!)
  const puzzle = [
    'altmate01',
    '6k1/2p2ppp/8/8/8/8/1R6/R5K1 b - - 0 1',
    'c7c6 a1a8',
    900,
    'mateIn1 oneMove',
  ]

  const session = new PuzzleSession()
  session.load(puzzle)
  assert.equal(session.playerColor, WHITE)

  // Play alternative mate b2b8 instead of a1a8
  const res = session.submitMove(algToSquare('b2'), algToSquare('b8'))
  assert.equal(res.outcome, 'solved')
  assert.equal(res.altMate, true)
  assert.equal(session.state, STATE_SOLVED)
  assert.equal(session.engine.isCheckmate(), true)
  assert.equal(session.getPlayerCompletedMoves(), 1)
})

test('PuzzleSession handles pawn promotion puzzles cleanly', () => {
  // After White plays g1h1, Black promotes a2a1q#
  const puzzle = [
    'promo01',
    '6k1/8/8/8/8/8/p4PPP/6K1 w - - 0 1',
    'g1h1 a2a1q',
    1100,
    'promotion mateIn1',
  ]

  const session = new PuzzleSession()
  session.load(puzzle)
  assert.equal(session.playerColor, BLACK)

  // Underpromotion to knight does not mate and does not match solution -> wrong
  const wrongPromo = session.submitMove(algToSquare('a2'), algToSquare('a1'), KNIGHT)
  assert.equal(wrongPromo.outcome, 'wrong')

  // Queen promotion solves it
  const rightPromo = session.submitMove(algToSquare('a2'), algToSquare('a1'), QUEEN)
  assert.equal(rightPromo.outcome, 'solved')
  assert.equal(session.state, STATE_SOLVED)
})

test('V1 Side Service stub reports offline mode cleanly', () => {
  const res = handleSideServiceRequest('PUZZLE_DAILY')
  assert.equal(res.ok, false)
  assert.equal(res.mode, 'offline')
  assert.equal(res.method, 'PUZZLE_DAILY')
})

test('formatThemeLabel prefers specific tactical tags in English (default) and Portuguese', () => {
  assert.equal(formatThemeLabel('middlegame short fork'), 'Fork')
  assert.equal(formatThemeLabel('endgame mateIn2 short'), 'Mate in 2')
  assert.equal(formatThemeLabel('endgame rookEndgame'), 'Rook endgame')

  assert.equal(formatThemeLabel('middlegame short fork', 'pt'), 'Garfo')
  assert.equal(formatThemeLabel('endgame mateIn2 short', 'pt'), 'Mate em 2')
  assert.equal(formatThemeLabel('endgame rookEndgame', 'pt'), 'Final torres')
})

test('All 7 generated offline puzzle packs (1050 puzzles) validate end-to-end', () => {
  const bands = [
    { key: 'r800', min: 725, max: 875 },
    { key: 'r1000', min: 925, max: 1075 },
    { key: 'r1200', min: 1125, max: 1275 },
    { key: 'r1400', min: 1325, max: 1475 },
    { key: 'r1600', min: 1525, max: 1675 },
    { key: 'r1800', min: 1725, max: 1875 },
    { key: 'r2000', min: 1925, max: 9999 },
  ]

  const expectedByBand = new Map(PUZZLE_BANDS.map((b) => [b.key, b.count]))
  const expectedTotal = PUZZLE_BANDS.reduce((sum, b) => sum + b.count, 0)
  assert.equal(expectedTotal, 1050)

  const canonicalDir = path.join(APP_ROOT, 'assets', 'puzzles')
  const rawDir = path.join(APP_ROOT, 'assets', 'raw', 'puzzles')
  const session = new PuzzleSession()
  const globalIds = new Set()
  let totalValidated = 0

  for (const band of bands) {
    const filePath = path.join(canonicalDir, `${band.key}.json`)
    const rawPath = path.join(rawDir, `${band.key}.json`)
    assert.ok(fs.existsSync(filePath), `Missing ${filePath}`)
    assert.ok(fs.existsSync(rawPath), `Missing Zepp raw copy ${rawPath}`)

    const jsonText = fs.readFileSync(filePath, 'utf8')
    assert.equal(jsonText, fs.readFileSync(rawPath, 'utf8'), `${band.key} raw copy out of sync`)

    const list = JSON.parse(jsonText)
    const expectedCount = expectedByBand.get(band.key)
    assert.equal(list.length, expectedCount, `${band.key} should contain ${expectedCount} puzzles`)

    for (const tuple of list) {
      assert.equal(Array.isArray(tuple), true)
      assert.equal(tuple.length, 5)
      const [id, fen, movesStr, rating] = tuple
      assert.ok(id && fen && movesStr)
      assert.equal(globalIds.has(id), false, `Duplicate puzzle id ${id}`)
      globalIds.add(id)
      assert.ok(
        rating >= band.min && rating <= band.max,
        `Puzzle ${id} rating ${rating} outside ${band.key} [${band.min}..${band.max}]`
      )

      // Load and replay full solution via PuzzleSession
      session.load(tuple)
      const moves = movesStr.trim().split(/\s+/)
      assert.ok(moves.length >= 2)

      for (let i = 1; i < moves.length; i += 2) {
        const uci = moves[i]
        const fromSq = algToSquare(uci.slice(0, 2))
        const toSq = algToSquare(uci.slice(2, 4))
        const promo = uci.length >= 5 ? promoCharToType(uci[4]) : 0
        const res = session.submitMove(fromSq, toSq, promo)
        if (i === moves.length - 1) {
          assert.equal(res.outcome, 'solved', `Puzzle ${id} failed to solve on final move ${uci}`)
        } else {
          assert.equal(res.outcome, 'correct', `Puzzle ${id} failed at step ${i} (${uci})`)
          const reply = session.applyOpponentReply()
          assert.ok(reply, `Puzzle ${id} failed opponent reply after step ${i}`)
        }
      }
      assert.equal(session.state, STATE_SOLVED)
      totalValidated++
    }
  }

  assert.equal(totalValidated, 1050)
})
