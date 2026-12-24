import { APP_VERSION } from './shared/constants.js'

App({
  globalData: {
    mode: 'offline',
    version: APP_VERSION,
    activePuzzle: null,
  },

  onCreate() {
    console.log('[chess] app onCreate (v' + APP_VERSION + ' offline-first)')
  },

  onDestroy() {
    this.globalData.activePuzzle = null
    console.log('[chess] app onDestroy')
  },
})
