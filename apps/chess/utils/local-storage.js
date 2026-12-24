/**
 * Shared @zos/storage LocalStorage singleton with silent in-memory fallback.
 *
 * Avoids duplicating LocalStorage instantiation and fallback logic across
 * progress, settings, and future game-state stores.
 */

import { LocalStorage } from '@zos/storage'

let _sharedBackend = null

function createFallbackMemoryStorage() {
  const mem = {}
  return {
    getItem(k, defVal) {
      return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : defVal
    },
    setItem(k, v) {
      mem[k] = v
    },
    removeItem(k) {
      delete mem[k]
      return true
    },
  }
}

export function getLocalStorageBackend() {
  if (_sharedBackend) return _sharedBackend
  try {
    _sharedBackend = new LocalStorage()
  } catch (e) {
    _sharedBackend = createFallbackMemoryStorage()
  }
  return _sharedBackend
}
