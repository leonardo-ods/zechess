/**
 * Puzzle Data Layer Abstraction (V1 Offline + V2 Online Hook).
 *
 * V1 uses OfflineAssetPuzzleProvider, loading strictly ONE rating band JSON
 * at a time via @zos/fs (`statAssetsSync` + `openAssetsSync` + `readSync` +
 * `closeSync`) to keep QuickJS heap usage flat (~20-22 KB JSON per band).
 *
 * Future online providers (via app-side / ZML) can implement
 * the exact same async/sync contract returning normalized puzzle entries.
 */

import { openAssetsSync, statAssetsSync, readSync, closeSync, O_RDONLY } from '@zos/fs'
import { decodeUtf8Buffer } from '../lib/utf8.js'
import { PUZZLE_BANDS, getBandMeta } from './constants.js'

export { decodeUtf8Buffer }

export class OfflineAssetPuzzleProvider {
  constructor() {
    this.mode = 'offline'
    this._loadedBandKey = ''
    this._loadedPuzzles = null
  }

  getBands() {
    return PUZZLE_BANDS
  }

  /**
   * Loads one rating band from `/assets/raw/puzzles/<band>.json`.
   * Explicitly drops any previously loaded band to keep only 1 pack in RAM.
   */
  loadBand(bandKey) {
    if (this._loadedBandKey === bandKey && this._loadedPuzzles) {
      return this._loadedPuzzles
    }

    // Release previous band before allocating the next one
    this.release()

    const meta = getBandMeta(bandKey)
    const stats = statAssetsSync({ path: meta.assetPath })
    if (!stats || !stats.size) {
      throw new Error('Missing puzzle asset: ' + meta.assetPath)
    }

    const fd = openAssetsSync({ path: meta.assetPath, flag: O_RDONLY })
    if (fd === undefined || fd < 0) {
      throw new Error('Failed to open puzzle asset: ' + meta.assetPath)
    }

    let rawText = ''
    try {
      const buffer = new ArrayBuffer(stats.size)
      const bytesRead = readSync({
        fd,
        buffer,
        options: { offset: 0, length: stats.size, position: 0 },
      })
      rawText = decodeUtf8Buffer(buffer, bytesRead > 0 ? bytesRead : stats.size)
    } finally {
      closeSync({ fd })
    }

    const parsed = JSON.parse(rawText)
    this._loadedBandKey = meta.key
    this._loadedPuzzles = parsed
    return parsed
  }

  release() {
    this._loadedBandKey = ''
    this._loadedPuzzles = null
  }
}

/**
 * V2 extension hook: Online puzzle/game provider backed by app-side Side Service.
 * In V1 this stub always reports offline mode without touching the network.
 */
export class OnlinePuzzleProviderStub {
  constructor() {
    this.mode = 'offline'
  }

  isAvailable() {
    return false
  }

  fetchDailyPuzzle() {
    return Promise.resolve({ ok: false, mode: 'offline', reason: 'V1 offline-only build' })
  }

  fetchPuzzleBatch() {
    return Promise.resolve({ ok: false, mode: 'offline', reason: 'V1 offline-only build' })
  }
}

export function createPuzzleDataProvider() {
  return new OfflineAssetPuzzleProvider()
}
