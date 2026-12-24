/**
 * Pure settings normalization and storage store factory (QuickJS & Node compatible).
 *
 * Keeps settings persistence 100% testable in Node using a mock storage backend,
 * while utils/settings.js binds it to Zepp OS @zos/storage LocalStorage.
 */

import { DEFAULT_LANG, normalizeLanguage } from './i18n.js'

export const SETTINGS_STORAGE_KEY = 'chess_settings_v1'

export const DEFAULT_SETTINGS = Object.freeze({
  version: 1,
  language: DEFAULT_LANG,
  vibration: true,
  confirmCorrMove: true,
})

export function createDefaultSettings() {
  return {
    version: 1,
    language: DEFAULT_LANG,
    vibration: true,
    confirmCorrMove: true,
  }
}

/**
 * Parses and normalizes raw settings data (JSON string, object, or malformed).
 * Always returns a complete, valid settings object with safe defaults.
 */
export function normalizeSettings(raw) {
  const base = createDefaultSettings()
  if (raw === null || raw === undefined || raw === '') {
    return base
  }

  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch (e) {
      return base
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return base
  }

  base.language = normalizeLanguage(parsed.language)
  if (typeof parsed.vibration === 'boolean') {
    base.vibration = parsed.vibration
  } else if (parsed.vibration === 0 || parsed.vibration === 'false') {
    base.vibration = false
  } else if (parsed.vibration === 1 || parsed.vibration === 'true') {
    base.vibration = true
  }

  if (typeof parsed.confirmCorrMove === 'boolean') {
    base.confirmCorrMove = parsed.confirmCorrMove
  } else if (parsed.confirmCorrMove === 0 || parsed.confirmCorrMove === 'false') {
    base.confirmCorrMove = false
  } else if (parsed.confirmCorrMove === 1 || parsed.confirmCorrMove === 'true') {
    base.confirmCorrMove = true
  }

  return base
}

export function serializeSettings(settings) {
  return JSON.stringify(normalizeSettings(settings))
}

/**
 * Builds a persistent settings store around any `{ getItem, setItem }` storage
 * implementation (Zepp OS LocalStorage or a Node mock).
 */
export function createSettingsStore(storage, storageKey = SETTINGS_STORAGE_KEY) {
  function load() {
    if (!storage || typeof storage.getItem !== 'function') {
      return createDefaultSettings()
    }
    try {
      const raw = storage.getItem(storageKey)
      return normalizeSettings(raw)
    } catch (e) {
      return createDefaultSettings()
    }
  }

  function save(settings) {
    const normalized = normalizeSettings(settings)
    if (storage && typeof storage.setItem === 'function') {
      try {
        storage.setItem(storageKey, JSON.stringify(normalized))
      } catch (e) {
        // Silent fallback if storage write fails
      }
    }
    return normalized
  }

  function update(patch) {
    const current = load()
    const merged = {
      version: 1,
      language:
        patch && Object.prototype.hasOwnProperty.call(patch, 'language')
          ? patch.language
          : current.language,
      vibration:
        patch && Object.prototype.hasOwnProperty.call(patch, 'vibration')
          ? patch.vibration
          : current.vibration,
      confirmCorrMove:
        patch && Object.prototype.hasOwnProperty.call(patch, 'confirmCorrMove')
          ? patch.confirmCorrMove
          : current.confirmCorrMove,
    }
    return save(merged)
  }

  function setLanguage(language) {
    return update({ language })
  }

  function setVibration(enabled) {
    return update({ vibration: !!enabled })
  }

  function toggleVibration() {
    const current = load()
    return setVibration(!current.vibration)
  }

  function setConfirmCorrMove(enabled) {
    return update({ confirmCorrMove: !!enabled })
  }

  function toggleConfirmCorrMove() {
    const current = load()
    return setConfirmCorrMove(!current.confirmCorrMove)
  }

  return {
    load,
    save,
    update,
    setLanguage,
    setVibration,
    toggleVibration,
    setConfirmCorrMove,
    toggleConfirmCorrMove,
  }
}
