/**
 * Zepp OS Side Service (runs on the phone inside the Zepp app).
 *
 * Bridges watch BLE requests (`@zeppos/zml`) and Settings App test triggers
 * to the finite Lichess REST client (`lib/lichess-client.js`).
 * Credentials stay strictly on the phone in `settingsStorage`.
 */

import { BaseSideService } from '@zeppos/zml/base-side'
import { LichessClient } from '../lib/lichess-client.js'
import {
  STORAGE_TOKEN_KEY,
  createSideController,
} from '../lib/lichess-side.js'

function createControllerForService(service) {
  const storage = service.settings
  const fetchFn =
    typeof service.fetch === 'function'
      ? (opts) => service.fetch(opts)
      : typeof fetch === 'function'
        ? (opts) => fetch(opts)
        : null

  const client = new LichessClient({
    fetchImpl: fetchFn,
    getToken: () => (storage ? storage.getItem(STORAGE_TOKEN_KEY) : ''),
  })

  return createSideController({ client, storage })
}

AppSideService(
  BaseSideService({
    onInit() {
      this._controller = createControllerForService(this)
      console.log('[chess-side] onInit (Lichess REST ready)')
    },

    onRun() {
      console.log('[chess-side] onRun')
    },

    onRequest(req, res) {
      if (!this._controller) {
        this._controller = createControllerForService(this)
      }
      this._controller
        .handleWatchRequest(req)
        .then((payload) => {
          res(null, payload)
        })
        .catch((err) => {
          res(null, {
            ok: false,
            code: 'SIDE_ERROR',
            message: err && err.message ? String(err.message) : String(err || 'error'),
          })
        })
    },

    onSettingsChange(event) {
      if (!this._controller) {
        this._controller = createControllerForService(this)
      }
      this._controller.handleSettingsChange(event).catch((err) => {
        console.log('[chess-side] settings change error:', err)
      })
    },

    onDestroy() {
      this._controller = null
      console.log('[chess-side] onDestroy')
    },
  })
)
