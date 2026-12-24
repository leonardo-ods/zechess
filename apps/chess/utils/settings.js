/**
 * Persistent user settings store backed by @zos/storage (LocalStorage).
 *
 * Persists:
 *   - language: 'en' (default) | 'pt'
 *   - vibration: true (default) | false
 *   - confirmCorrMove: true (default) | false
 */

import { createSettingsStore } from '../lib/settings-utils.js'
import { getLocalStorageBackend } from './local-storage.js'

let _store = null

function getStore() {
  if (_store) return _store
  _store = createSettingsStore(getLocalStorageBackend())
  return _store
}

export function loadSettings() {
  return getStore().load()
}

export function saveSettings(settings) {
  return getStore().save(settings)
}

export function updateSettings(patch) {
  return getStore().update(patch)
}

export function setLanguage(lang) {
  return getStore().setLanguage(lang)
}

export function setVibration(enabled) {
  return getStore().setVibration(enabled)
}

export function toggleVibration() {
  return getStore().toggleVibration()
}

export function setConfirmCorrMove(enabled) {
  return getStore().setConfirmCorrMove(enabled)
}

export function toggleConfirmCorrMove() {
  return getStore().toggleConfirmCorrMove()
}
