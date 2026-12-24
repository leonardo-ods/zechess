/**
 * Watch-side BLE bridge over `@zeppos/zml` (`BasePage.request`).
 *
 * Returns normalized `{ ok, ... }` objects so watch pages never leak
 * unhandled rejections when Bluetooth is off or the phone is unreachable.
 */

import { classifyBridgeError } from '../lib/lichess-watch.js'

const DEFAULT_TIMEOUT_MS = 12000

async function sendBridgeRequest(page, method, params, timeoutMs = DEFAULT_TIMEOUT_MS) {
  if (!page || typeof page.request !== 'function') {
    return { ok: false, code: 'BLE_OFFLINE', message: 'Bridge unavailable' }
  }
  try {
    const res = await page.request(
      params ? { method, params } : { method },
      { timeout: timeoutMs }
    )
    if (!res || typeof res !== 'object') {
      return { ok: false, code: 'NETWORK_ERROR', message: 'Empty response' }
    }
    if (res.ok === false) {
      return classifyBridgeError(res)
    }
    return res
  } catch (err) {
    return classifyBridgeError(err)
  }
}

export function fetchPlaying(page, maxGames = 12) {
  return sendBridgeRequest(page, 'LICHESS_PLAYING', { maxGames })
}

export function syncGame(page, gameId) {
  return sendBridgeRequest(page, 'LICHESS_SYNC_GAME', { gameId }, 10000)
}

export function createAiGame(page, { level, color }) {
  return sendBridgeRequest(page, 'LICHESS_NEW_AI', { level, color }, 15000)
}

export function createCorrSeek(page, { days, color, rated }) {
  return sendBridgeRequest(page, 'LICHESS_NEW_CORR', { days, color, rated }, 15000)
}

export function sendMove(page, gameId, uci) {
  return sendBridgeRequest(page, 'LICHESS_MOVE', { gameId, uci }, 12000)
}

export function requestTakeback(page, gameId) {
  return sendBridgeRequest(page, 'LICHESS_TAKEBACK', { gameId }, 10000)
}

export function resignGame(page, gameId) {
  return sendBridgeRequest(page, 'LICHESS_RESIGN', { gameId }, 10000)
}
