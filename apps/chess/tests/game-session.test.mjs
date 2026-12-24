import test from 'node:test'
import assert from 'node:assert/strict'

import { WHITE, BLACK, algToSquare } from '../lib/chess-engine.js'
import {
  BOT_GAME_STORAGE_KEY,
  GAME_STATUS_PLAYING,
  GAME_STATUS_CHECKMATE,
  GAME_STATUS_STALEMATE,
  GAME_STATUS_DRAW_50,
  GAME_STATUS_DRAW_INSUFFICIENT,
  GAME_STATUS_DRAW_REPETITION,
  GAME_STATUS_RESIGNED,
  GAME_STATUS_ABORTED,
  GAME_STATUS_OUT_OF_TIME,
  hashPositionKey,
  normalizeBotLevel,
  GameSession,
  createBotGameStore,
} from '../lib/game-session.js'

test('GameSession detects checkmate for both sides and resign', () => {
  const s = new GameSession()

  // Fool's mate: Black wins
  s.startNew({ playerColor: WHITE, level: 'medium' })
  assert.equal(s.isPlayerTurn(), true)
  assert.equal(s.applyUciMove('f2f3').ok, true)
  assert.equal(s.isPlayerTurn(), false)
  assert.equal(s.applyUciMove('e7e5').ok, true)
  assert.equal(s.applyUciMove('g2g4').ok, true)
  const res = s.applyUciMove('d8h4')
  assert.equal(res.ok, true)
  assert.equal(res.status, GAME_STATUS_CHECKMATE)
  assert.equal(res.winner, BLACK)
  assert.equal(s.isGameOver(), true)
  assert.equal(s.applyUciMove('e2e4').ok, false, 'no moves after checkmate')

  // Scholar's mate: White wins
  s.startNew({ playerColor: WHITE, level: 'easy' })
  for (const uci of ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7']) {
    assert.equal(s.applyUciMove(uci).ok, true)
  }
  assert.equal(s.status, GAME_STATUS_CHECKMATE)
  assert.equal(s.winner, WHITE)

  // Resign
  s.startNew({ playerColor: BLACK, level: 'hard' })
  assert.equal(s.resign(), true)
  assert.equal(s.status, GAME_STATUS_RESIGNED)
  assert.equal(s.winner, WHITE)
  assert.equal(s.isGameOver(), true)
})

test('GameSession detects stalemate, 50-move, insufficient material, and threefold repetition', () => {
  const s = new GameSession()

  // Stalemate
  s.startNew({ fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' })
  assert.equal(s.status, GAME_STATUS_STALEMATE)
  assert.equal(s.winner, 0)

  // 50-move rule
  s.startNew({ fen: '4k3/8/8/8/8/8/4R3/4K3 w - - 99 60' })
  assert.equal(s.status, GAME_STATUS_PLAYING)
  const m50 = s.applyUciMove('e2e3')
  assert.equal(m50.status, GAME_STATUS_DRAW_50)
  assert.equal(s.winner, 0)

  // Insufficient material (K+B vs K after capture)
  s.startNew({ fen: '4k3/8/8/8/8/8/4p3/4K1B1 w - - 0 1' })
  const cap = s.applyUciMove('g1e3')
  assert.equal(cap.ok, true)
  assert.equal(s.status, GAME_STATUS_PLAYING)
  s.startNew({ fen: '4k3/8/8/8/8/3p4/8/4KB2 w - - 0 1' })
  assert.equal(s.applyUciMove('f1d3').status, GAME_STATUS_DRAW_INSUFFICIENT)

  // Threefold repetition
  s.startNew({ playerColor: WHITE })
  const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8']
  for (let i = 0; i < 7; i++) {
    const r = s.applyUciMove(cycle[i % 4])
    assert.equal(r.status, GAME_STATUS_PLAYING, `ply ${i} should still be playing`)
  }
  const rep = s.applyUciMove('f6g8')
  assert.equal(rep.status, GAME_STATUS_DRAW_REPETITION)
  assert.equal(s.winner, 0)
})

test('GameSession undoPlayerTurn handles White, Black, single-ply, and game-over recovery', () => {
  const s = new GameSession()

  // (a) White after bot reply -> undoes 2 plies
  s.startNew({ playerColor: WHITE })
  assert.equal(s.canUndo(), false)
  s.applyMove(algToSquare('e2'), algToSquare('e4'))
  const fenAfterE4 = s.engine.toFen()
  // (b) White before bot reply -> undoes 1 ply
  assert.equal(s.canUndo(), true)
  assert.deepEqual(s.undoPlayerTurn(), { ok: true, undone: 1 })
  assert.equal(s.lastMoveFrom, -1)
  assert.equal(s.lastMoveTo, -1)
  assert.equal(s.isPlayerTurn(), true)

  // Re-play 1.e4 e5 -> undo 2 plies back to start
  s.applyUciMove('e2e4')
  s.applyUciMove('e7e5')
  assert.equal(s.undoPlayerTurn().undone, 2)
  assert.equal(s.lastMoveFrom, -1)
  assert.equal(s.isPlayerTurn(), true)
  assert.notEqual(s.engine.toFen(), fenAfterE4)

  // (c) Black cannot undo White's opening move
  s.startNew({ playerColor: BLACK })
  s.applyUciMove('e2e4')
  assert.equal(s.canUndo(), false)
  assert.deepEqual(s.undoPlayerTurn(), { ok: false, undone: 0 })

  // (d) Black after 1.e4 e5 2.Nf3 -> undoes 2 plies back to Black's turn after 1.e4
  s.applyUciMove('e7e5')
  s.applyUciMove('g1f3')
  assert.equal(s.canUndo(), true)
  assert.deepEqual(s.undoPlayerTurn(), { ok: true, undone: 2 })
  assert.equal(s.lastMoveFrom, algToSquare('e2'))
  assert.equal(s.lastMoveTo, algToSquare('e4'))
  assert.equal(s.isPlayerTurn(), true)

  // (e) Undoing after checkmate restores GAME_STATUS_PLAYING
  s.startNew({ playerColor: WHITE })
  s.applyUciMove('f2f3')
  s.applyUciMove('e7e5')
  s.applyUciMove('g2g4')
  s.applyUciMove('d8h4')
  assert.equal(s.status, GAME_STATUS_CHECKMATE)
  assert.deepEqual(s.undoPlayerTurn(), { ok: true, undone: 2 })
  assert.equal(s.status, GAME_STATUS_PLAYING)
  assert.equal(s.winner, 0)
  assert.equal(s.isPlayerTurn(), true)
})

test('GameSession compact serialization stays < 300 bytes and preserves repetition across reload', () => {
  const s = new GameSession()
  s.startNew({ playerColor: BLACK, level: 'hard' })

  // Play 10 quiet reversible plies (2.5 full cycles toward threefold repetition)
  const moves = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']
  for (let i = 0; i < 7; i++) {
    assert.equal(s.applyUciMove(moves[i]).status, GAME_STATUS_PLAYING)
  }
  const saved = s.serialize()
  const json = JSON.stringify(saved)
  assert.ok(Buffer.byteLength(json, 'utf8') < 300, `Save payload too big: ${Buffer.byteLength(json, 'utf8')} bytes`)
  assert.equal(saved.c, 'b')
  assert.equal(saved.l, 'hard')
  assert.equal(saved.m, 'f3g1')

  // Reload into a brand-new session and play the 3rd repetition move
  const expectedFen = s.engine.toFen()
  const reloaded = new GameSession()
  assert.equal(reloaded.loadSaved(json), true)
  assert.equal(reloaded.engine.toFen(), expectedFen)
  assert.equal(reloaded.playerColor, BLACK)
  assert.equal(reloaded.level, 'hard')
  assert.equal(reloaded.lastMoveFrom, algToSquare('f3'))
  assert.equal(reloaded.lastMoveTo, algToSquare('g1'))
  assert.equal(reloaded.canUndo(), false, 'move meta is cleared after reload')

  const final = reloaded.applyUciMove('f6g8')
  assert.equal(final.status, GAME_STATUS_DRAW_REPETITION)

  // Verify 10+ quiet distinct moves stay strictly under 300 bytes
  const s2 = new GameSession()
  for (const uci of ['g1f3', 'g8f6', 'b1c3', 'b8c6', 'h1g1', 'h8g8', 'a1b1', 'a8b8', 'g1h1', 'g8h8', 'b1a1', 'b8a8']) {
    s2.applyUciMove(uci)
  }
  const bigJson = JSON.stringify(s2.serialize())
  assert.ok(Buffer.byteLength(bigJson, 'utf8') < 300, `Quiet 12-ply save too big: ${Buffer.byteLength(bigJson, 'utf8')} bytes`)
})

test('createBotGameStore saves, loads, clears, and degrades gracefully on corrupt data', () => {
  const mem = {}
  const mock = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : undefined),
    setItem: (k, v) => {
      mem[k] = v
    },
    removeItem: (k) => {
      delete mem[k]
    },
  }

  const store = createBotGameStore(mock)
  assert.equal(store.hasActiveGame(), false)
  assert.equal(store.load(), null)

  const s = new GameSession()
  s.startNew({ playerColor: WHITE, level: 'easy' })
  s.applyUciMove('e2e4')
  assert.equal(store.save(s.serialize()), true)
  assert.equal(store.hasActiveGame(), true)

  const loaded = store.load()
  assert.equal(loaded.c, 'w')
  assert.equal(loaded.l, 'easy')
  assert.equal(loaded.m, 'e2e4')
  assert.equal(loaded.fullMove, 1)

  store.clear()
  assert.equal(store.hasActiveGame(), false)
  assert.equal(store.load(), null)

  mem[BOT_GAME_STORAGE_KEY] = '{not valid json'
  assert.equal(store.load(), null)
  mem[BOT_GAME_STORAGE_KEY] = JSON.stringify({ f: 'bad' })
  assert.equal(store.load(), null)

  // Helpers sanity
  assert.equal(normalizeBotLevel('invalid'), 'medium')
  assert.equal(hashPositionKey('a') === hashPositionKey('b'), false)
  assert.equal(hashPositionKey('abc') >>> 0, hashPositionKey('abc'))
})

test('GameSession undoLastMove and loadExternalPosition support Lichess flows', () => {
  const s = new GameSession()
  s.loadExternalPosition({
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
    playerColor: BLACK,
    lastMove: 'e2e4',
  })
  assert.equal(s.playerColor, BLACK)
  assert.equal(s.isPlayerTurn(), true)
  assert.equal(s.lastMoveFrom, algToSquare('e2'))
  assert.equal(s.lastMoveTo, algToSquare('e4'))
  assert.equal(s.undoLastMove().ok, false)

  // Apply 1 move then revert 1 ply (Correspondence cancel / network rollback)
  const fenBefore = s.engine.toFen()
  assert.equal(s.applyUciMove('e7e5').ok, true)
  assert.equal(s.isPlayerTurn(), false)
  assert.equal(s.undoLastMove().ok, true)
  assert.equal(s.engine.toFen(), fenBefore)
  assert.equal(s.lastMoveFrom, algToSquare('e2'))
  assert.equal(s.lastMoveTo, algToSquare('e4'))
  assert.equal(s.isPlayerTurn(), true)

  // Remote terminal status override
  s.loadExternalPosition({
    fen: fenBefore,
    playerColor: WHITE,
    status: GAME_STATUS_OUT_OF_TIME,
    winner: BLACK,
  })
  assert.equal(s.status, GAME_STATUS_OUT_OF_TIME)
  assert.equal(s.winner, BLACK)
  assert.equal(s.isGameOver(), true)

  s.loadExternalPosition({
    fen: fenBefore,
    playerColor: WHITE,
    status: GAME_STATUS_ABORTED,
    winner: 0,
  })
  assert.equal(s.status, GAME_STATUS_ABORTED)
  assert.equal(s.isGameOver(), true)
})
