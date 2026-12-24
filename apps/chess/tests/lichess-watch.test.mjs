import test from 'node:test'
import assert from 'node:assert/strict'

import { WHITE, BLACK } from '../lib/chess-engine.js'
import {
  GAME_STATUS_PLAYING,
  GAME_STATUS_CHECKMATE,
  GAME_STATUS_STALEMATE,
  GAME_STATUS_DRAW_50,
  GAME_STATUS_RESIGNED,
  GAME_STATUS_ABORTED,
  GAME_STATUS_OUT_OF_TIME,
} from '../lib/game-session.js'
import {
  classifyBridgeError,
  formatTimeLeft,
  formatGameTitle,
  formatGameRowLabel,
  mapRemoteStatus,
} from '../lib/lichess-watch.js'

test('classifyBridgeError normalizes ZML codes, HTTP codes, and offline messages', () => {
  assert.equal(classifyBridgeError(null).code, 'NETWORK_ERROR')
  assert.equal(classifyBridgeError({ code: 'NO_TOKEN' }).code, 'NO_TOKEN')
  assert.equal(classifyBridgeError({ code: 'UNAUTHORIZED', status: 401 }).code, 'UNAUTHORIZED')
  assert.equal(classifyBridgeError({ code: 'RATE_LIMITED', status: 429 }).code, 'RATE_LIMITED')
  assert.equal(classifyBridgeError({ code: 2, reason: 'ble disconnect' }).code, 'BLE_OFFLINE')
  assert.equal(classifyBridgeError({ code: 3, reason: 'side service is not running' }).code, 'BLE_OFFLINE')
  assert.equal(classifyBridgeError({ code: 1, reason: 'shake timeout' }).code, 'TIMEOUT')
  assert.equal(classifyBridgeError({ code: 4, reason: 'request timeout' }).code, 'TIMEOUT')
  assert.equal(classifyBridgeError(new Error('connection is not ready')).code, 'BLE_OFFLINE')
  assert.equal(classifyBridgeError(new Error('random failure')).code, 'NETWORK_ERROR')
})

test('formatTimeLeft, formatGameTitle, and formatGameRowLabel format terse watch strings', () => {
  assert.equal(formatTimeLeft(-1), '')
  assert.equal(formatTimeLeft(1200, 'en'), '<1h')
  assert.equal(formatTimeLeft(7200, 'en'), '2h')
  assert.equal(formatTimeLeft(86400 * 3, 'pt'), '3d')

  assert.equal(formatGameTitle({ s: 'ai', ai: 5 }), 'SF Lv5')
  assert.equal(formatGameTitle({ s: 'ai', ai: 0 }), 'Stockfish')
  assert.equal(formatGameTitle({ opp: 'very_long_lichess_handle' }).length, 14)

  assert.equal(
    formatGameRowLabel({ s: 'ai', ai: 4, t: 1, sec: -1 }, 'en'),
    '● SF Lv4 · Your turn'
  )
  assert.equal(
    formatGameRowLabel({ s: 'ai', ai: 4, t: 1, sec: -1 }, 'pt'),
    '● SF Lv4 · Sua vez'
  )
  assert.equal(
    formatGameRowLabel({ opp: 'alice', t: 1, sec: 86400 * 2 }, 'en'),
    '● alice · 2d'
  )
  assert.equal(
    formatGameRowLabel({ opp: 'alice', t: 0, sec: 86400 * 2 }, 'pt'),
    'alice · Aguard.'
  )
})

test('mapRemoteStatus maps Lichess export statuses cleanly', () => {
  assert.deepEqual(mapRemoteStatus('mate', 'w'), { status: GAME_STATUS_CHECKMATE, winner: WHITE })
  assert.deepEqual(mapRemoteStatus('resign', 'b'), { status: GAME_STATUS_RESIGNED, winner: BLACK })
  assert.deepEqual(mapRemoteStatus('stalemate', ''), { status: GAME_STATUS_STALEMATE, winner: 0 })
  assert.deepEqual(mapRemoteStatus('draw', ''), { status: GAME_STATUS_DRAW_50, winner: 0 })
  assert.deepEqual(mapRemoteStatus('outoftime', 'w'), { status: GAME_STATUS_OUT_OF_TIME, winner: WHITE })
  assert.deepEqual(mapRemoteStatus('aborted', ''), { status: GAME_STATUS_ABORTED, winner: 0 })
  assert.deepEqual(mapRemoteStatus('started', ''), { status: GAME_STATUS_PLAYING, winner: 0 })
})
