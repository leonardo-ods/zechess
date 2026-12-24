/**
 * Screen wake & wrist-drop protection during active play:
 * brightTime 60s, pauseDropWristScreenOff(0), wakeUpRelaunch(true),
 * with mandatory cleanup on page onDestroy.
 */

import {
  setPageBrightTime,
  pauseDropWristScreenOff,
  resetDropWristScreenOff,
  setWakeUpRelaunch,
} from '@zos/display'

const DEFAULT_BRIGHT_TIME_MS = 60000

export function activatePuzzleDisplayGuard(brightTime = DEFAULT_BRIGHT_TIME_MS) {
  try {
    setPageBrightTime({ brightTime })
  } catch (e) {
    console.log('[display] setPageBrightTime failed:', e)
  }

  try {
    pauseDropWristScreenOff({ duration: 0 })
  } catch (e) {
    console.log('[display] pauseDropWristScreenOff failed:', e)
  }

  try {
    setWakeUpRelaunch({ relaunch: true })
  } catch (e) {
    console.log('[display] setWakeUpRelaunch(true) failed:', e)
  }
}

export function deactivatePuzzleDisplayGuard() {
  try {
    resetDropWristScreenOff()
  } catch (e) {
    console.log('[display] resetDropWristScreenOff failed:', e)
  }

  try {
    setWakeUpRelaunch({ relaunch: false })
  } catch (e) {
    console.log('[display] setWakeUpRelaunch(false) failed:', e)
  }
}
