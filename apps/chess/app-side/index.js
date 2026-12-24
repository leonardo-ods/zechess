/**
 * Side Service stub (offline-first).
 *
 * Performs ZERO network calls and stores ZERO credentials.
 * Future online sync can upgrade this module to BaseSideService
 * (@zeppos/zml/base-side) without changing the watch UI.
 */

const OFFLINE_RESPONSE = {
  ok: false,
  mode: 'offline',
  message: 'Offline-only mode.',
}

export function handleSideServiceRequest(method) {
  return {
    ...OFFLINE_RESPONSE,
    method: method || 'UNKNOWN',
  }
}

if (typeof AppSideService === 'function') {
  AppSideService({
    onInit() {
      console.log('[chess-side] onInit (V1 offline stub)')
    },

    onRun() {
      console.log('[chess-side] onRun (V1 offline stub)')
    },

    onDestroy() {
      console.log('[chess-side] onDestroy')
    },
  })
}
