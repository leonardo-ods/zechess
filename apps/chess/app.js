import { APP_VERSION } from './shared/constants.js'

App({
  globalData: {
    mode: 'offline',
    version: APP_VERSION,
    activePuzzle: null,
    resumeBotGame: false,
    finishedBotGame: null,
  },

  onCreate() {
    console.log('[chess] app onCreate (v' + APP_VERSION + ' offline-first)')
  },

  onDestroy() {
    this.globalData.activePuzzle = null
    this.globalData.resumeBotGame = false
    this.globalData.finishedBotGame = null
    console.log('[chess] app onDestroy')
  },
})
