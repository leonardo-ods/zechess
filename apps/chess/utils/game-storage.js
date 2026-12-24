/**
 * Persistent offline bot game store backed by shared @zos/storage LocalStorage.
 */

import { createBotGameStore } from '../lib/game-session.js'
import { getLocalStorageBackend } from './local-storage.js'

let _store = null

function getStore() {
  if (_store) return _store
  _store = createBotGameStore(getLocalStorageBackend())
  return _store
}

export function loadBotGame() {
  return getStore().load()
}

export function saveBotGame(serialized) {
  return getStore().save(serialized)
}

export function clearBotGame() {
  return getStore().clear()
}

export function hasSavedBotGame() {
  return getStore().hasActiveGame()
}
