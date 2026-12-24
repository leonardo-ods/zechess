/**
 * Pure watch-side Lichess formatting and error classification helpers
 * (QuickJS & Node compatible, zero Zepp OS or ZML imports).
 */

import {
  GAME_STATUS_PLAYING,
  GAME_STATUS_CHECKMATE,
  GAME_STATUS_STALEMATE,
  GAME_STATUS_DRAW_50,
  GAME_STATUS_RESIGNED,
  GAME_STATUS_ABORTED,
  GAME_STATUS_OUT_OF_TIME,
} from './game-session.js'
import { normalizeLanguage } from './i18n.js'

/**
 * Classifies a ZML / BLE rejection or Side Service error payload into a
 * normalized `{ ok: false, code, message }` result.
 *
 * ZML internal transport codes (from @zeppos/zml):
 *   1 = SHAKE_TIME_OUT
 *   2 = BLE_CLOSE
 *   3 = APP_CLOSE
 *   4 = REQUEST_TIME_OUT
 */
export function classifyBridgeError(err) {
  if (!err) {
    return { ok: false, code: 'NETWORK_ERROR', message: '' }
  }

  const rawCode = err.code
  const msg = String(err.message || err.reason || (typeof err === 'string' ? err : '')).trim()
  const lower = msg.toLowerCase()

  if (
    rawCode === 'NO_TOKEN' ||
    rawCode === 'UNAUTHORIZED' ||
    rawCode === 'RATE_LIMITED' ||
    rawCode === 'TIMEOUT' ||
    rawCode === 'BLE_OFFLINE' ||
    rawCode === 'NETWORK_ERROR' ||
    rawCode === 'API_ERROR'
  ) {
    return { ok: false, code: rawCode, message: msg, status: err.status }
  }

  if (rawCode === 2 || rawCode === 3 || lower.indexOf('ble') >= 0 || lower.indexOf('side service') >= 0 || lower.indexOf('connection is not ready') >= 0 || lower.indexOf('connection closed') >= 0) {
    return { ok: false, code: 'BLE_OFFLINE', message: msg }
  }

  if (rawCode === 1 || rawCode === 4 || lower.indexOf('timeout') >= 0) {
    return { ok: false, code: 'TIMEOUT', message: msg }
  }

  return { ok: false, code: 'NETWORK_ERROR', message: msg }
}

/**
 * Formats correspondence seconds remaining into a terse watch string.
 */
export function formatTimeLeft(secondsLeft, lang = 'en') {
  if (typeof secondsLeft !== 'number' || !Number.isFinite(secondsLeft) || secondsLeft < 0) {
    return ''
  }
  const code = normalizeLanguage(lang)
  if (secondsLeft < 3600) {
    return code === 'pt' ? '<1h' : '<1h'
  }
  if (secondsLeft < 86400) {
    return Math.floor(secondsLeft / 3600) + 'h'
  }
  return Math.floor(secondsLeft / 86400) + 'd'
}

/**
 * Short display title for the Top HUD during a Lichess game.
 */
export function formatGameTitle(game) {
  const g = game && typeof game === 'object' ? game : {}
  if (g.s === 'ai' || (typeof g.ai === 'number' && g.ai > 0)) {
    return g.ai > 0 ? 'SF Lv' + g.ai : 'Stockfish'
  }
  const name = String(g.opp || 'Lichess').trim()
  return name.length > 14 ? name.slice(0, 14) : name
}

/**
 * Single-line row label for the watch Active Games list.
 */
export function formatGameRowLabel(game, lang = 'en') {
  const g = game && typeof game === 'object' ? game : {}
  const code = normalizeLanguage(lang)
  const title = formatGameTitle(g)
  const myTurn = g.t === 1 || g.t === true
  const timeStr = formatTimeLeft(g.sec, code)

  if (myTurn) {
    const suffix = timeStr || (code === 'pt' ? 'Sua vez' : 'Your turn')
    return '● ' + title + ' · ' + suffix
  }
  const wait = code === 'pt' ? 'Aguard.' : 'Wait'
  return title + ' · ' + wait
}

/**
 * Maps Lichess export status strings into GameSession terminal statuses.
 * Winner side is normalized to 1 (White), -1 (Black), or 0 (none/draw).
 */
export function mapRemoteStatus(statusStr, winnerCode) {
  const s = String(statusStr || '').toLowerCase()
  const winner = winnerCode === 'w' ? 1 : winnerCode === 'b' ? -1 : 0

  switch (s) {
    case 'mate':
      return { status: GAME_STATUS_CHECKMATE, winner }
    case 'resign':
      return { status: GAME_STATUS_RESIGNED, winner }
    case 'stalemate':
      return { status: GAME_STATUS_STALEMATE, winner: 0 }
    case 'draw':
    case 'fifty':
    case 'cheat':
    case 'variantend':
      return { status: GAME_STATUS_DRAW_50, winner: 0 }
    case 'outoftime':
    case 'timeout':
      return { status: GAME_STATUS_OUT_OF_TIME, winner }
    case 'aborted':
    case 'nostart':
      return { status: GAME_STATUS_ABORTED, winner: 0 }
    default:
      return { status: GAME_STATUS_PLAYING, winner: 0 }
  }
}
