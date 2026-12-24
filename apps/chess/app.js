import { BaseApp } from '@zeppos/zml/base-app'
import { APP_VERSION } from './shared/constants.js'

App(
  BaseApp({
    globalData: {
      mode: 'offline',
      version: APP_VERSION,
      activePuzzle: null,
      resumeBotGame: false,
      finishedBotGame: null,
      resumeLichessGame: null,
    },

    onCreate() {
      console.log('[chess] app onCreate (v' + APP_VERSION + ' offline-first + optional Lichess)')
    },

    onDestroy() {
      this.globalData.activePuzzle = null
      this.globalData.resumeBotGame = false
      this.globalData.finishedBotGame = null
      this.globalData.resumeLichessGame = null
      console.log('[chess] app onDestroy')
    },
  })
)
