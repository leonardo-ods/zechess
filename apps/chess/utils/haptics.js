/**
 * Safe haptic feedback wrapper around @zos/sensor Vibrator (Zepp OS API 4.2).
 *
 * All native calls are guarded with try/catch so missing hardware, simulator
 * quirks, or disabled vibration settings fail silently without impacting UX.
 */

import {
  Vibrator,
  VIBRATOR_SCENE_SHORT_LIGHT,
  VIBRATOR_SCENE_SHORT_STRONG,
} from '@zos/sensor'

export function createHaptics() {
  let vibrator = null
  try {
    vibrator = new Vibrator()
  } catch (e) {
    vibrator = null
  }

  function trigger(strong = false, enabled = true) {
    if (!enabled || !vibrator) return false
    try {
      if (typeof vibrator.stop === 'function') {
        vibrator.stop()
      }
      const mode = strong
        ? VIBRATOR_SCENE_SHORT_STRONG
        : VIBRATOR_SCENE_SHORT_LIGHT

      if (typeof vibrator.setMode === 'function') {
        vibrator.setMode(mode)
        vibrator.start()
      } else if (typeof vibrator.start === 'function') {
        vibrator.start({ mode })
      }
      return true
    } catch (e) {
      return false
    }
  }

  function stop() {
    if (!vibrator) return
    try {
      if (typeof vibrator.stop === 'function') {
        vibrator.stop()
      }
    } catch (e) {
      // Silent fallback
    }
  }

  function destroy() {
    stop()
    vibrator = null
  }

  return {
    trigger,
    stop,
    destroy,
  }
}
