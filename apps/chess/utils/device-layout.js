/**
 * Runtime device layout resolver backed by `@zos/device` `getDeviceInfo()`.
 *
 * Reads screen width, height, screenShape and deviceSource once and caches
 * the resulting `computeLayout()` geometry. Falls back cleanly to Amazfit Bip 6
 * defaults (390x450, square, rAngle=86, statusBar=64) if `getDeviceInfo()` is
 * unavailable or returns incomplete data.
 */

import { getDeviceInfo } from '@zos/device'
import { computeLayout } from '../lib/layout.js'

let _cachedLayout = null

export function getRuntimeLayout() {
  if (_cachedLayout) return _cachedLayout

  let info = null
  try {
    info = getDeviceInfo()
  } catch (e) {
    console.log('[chess-layout] getDeviceInfo unavailable, using Bip 6 fallback:', e)
  }

  _cachedLayout = computeLayout({
    width: info && typeof info.width === 'number' ? info.width : 390,
    height: info && typeof info.height === 'number' ? info.height : 450,
    screenShape: info && typeof info.screenShape === 'number' ? info.screenShape : 0,
    deviceSource: info && typeof info.deviceSource === 'number' ? info.deviceSource : undefined,
  })

  console.log(
    '[chess-layout] screen=' +
      _cachedLayout.width +
      'x' +
      _cachedLayout.height +
      ' shape=' +
      _cachedLayout.screenShape +
      ' r=' +
      _cachedLayout.cornerRadius +
      ' sb=' +
      _cachedLayout.statusBarH +
      ' sq=' +
      _cachedLayout.squareSize +
      ' board=' +
      _cachedLayout.boardSize +
      '@' +
      _cachedLayout.boardX +
      ',' +
      _cachedLayout.boardY
  )

  return _cachedLayout
}
