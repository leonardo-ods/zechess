/**
 * Unified Full-Game Screen — square Zepp OS watches.
 *
 * Modes:
 * - `bot` (default, 100% offline): Easy / Medium / Hard PeSTO Alpha-Beta AI
 *   with persistent auto-save (`chess_bot_game_v1`), non-blocking search, Undo,
 *   New, Settings (preserving exact game state), and Menu.
 * - `lichess` (optional, via Side Service BLE bridge):
 *   - Correspondence: move confirmation bar (default ON, toggleable in Settings)
 *     + sync on open and manual Sync (no background polling drain).
 *   - vs Stockfish AI: direct tap-to-move + short ~2.5s polling only while
 *     waiting for Stockfish + `↩ Undo` takeback request with graceful fallback.
 *   - 2-tap Resign confirmation in Quick Menu.
 *
 * Reuses `BoardController`, `PromoOverlay`, `display-guard`, and `haptics`.
 */

import { createWidget, deleteWidget, widget, align, text_style, prop } from '@zos/ui'
import { push, back } from '@zos/router'
import {
  onKey,
  offKey,
  KEY_SELECT,
  KEY_UP,
  KEY_HOME,
  KEY_BACK,
  KEY_DOWN,
  KEY_SHORTCUT,
  KEY_EVENT_CLICK,
} from '@zos/interaction'
import { BasePage } from '@zeppos/zml/base-page'

import { WHITE, BLACK, moveToUci } from '../lib/chess-engine.js'
import {
  GameSession,
  GAME_STATUS_PLAYING,
  GAME_STATUS_CHECKMATE,
  GAME_STATUS_STALEMATE,
  GAME_STATUS_DRAW_50,
  GAME_STATUS_DRAW_INSUFFICIENT,
  GAME_STATUS_DRAW_REPETITION,
  GAME_STATUS_RESIGNED,
  GAME_STATUS_ABORTED,
  GAME_STATUS_OUT_OF_TIME,
  normalizeBotLevel,
} from '../lib/game-session.js'
import { BotEngine } from '../lib/bot-engine.js'
import { formatGameTitle, mapRemoteStatus } from '../lib/lichess-watch.js'
import { t } from '../lib/i18n.js'
import { COLORS } from '../shared/constants.js'
import { getRuntimeLayout } from '../utils/device-layout.js'
import { BoardController } from '../utils/board-controller.js'
import { loadBotGame, saveBotGame, clearBotGame } from '../utils/game-storage.js'
import { loadSettings } from '../utils/settings.js'
import { createHaptics } from '../utils/haptics.js'
import {
  activatePuzzleDisplayGuard,
  deactivatePuzzleDisplayGuard,
} from '../utils/display-guard.js'
import { sampleMemoryStats, formatMemorySummary } from '../utils/perf-monitor.js'
import {
  syncGame,
  sendMove,
  requestTakeback,
  resignGame,
} from '../utils/lichess-bridge.js'

const BOT_START_DELAY_MS = 120
const LICHESS_AI_POLL_MS = 2500

const LEVEL_KEYS = {
  easy: 'botSetup.levelEasy',
  medium: 'botSetup.levelMedium',
  hard: 'botSetup.levelHard',
}

function getAppGlobalData() {
  try {
    if (typeof getApp === 'function') {
      const app = getApp()
      if (app && app.globalData) return app.globalData
    }
  } catch (e) {
    // Ignore outside Zepp OS runtime
  }
  return null
}

Page(
  BasePage({
    onInit(params) {
      this._settings = loadSettings()
      this._lang = this._settings.language
      this._vibrationEnabled = this._settings.vibration

      let parsed = {}
      if (params) {
        try {
          parsed = typeof params === 'string' ? JSON.parse(params) : params || {}
        } catch (e) {
          parsed = {}
        }
      }

      this._session = new GameSession()
      this._bot = null
      this._haptics = createHaptics()
      this._menuOpen = false
      this._menuWidgets = []
      this._confirmWidgets = []
      this._pendingMove = null
      this._resignArmed = false
      this._resignBtnWidget = null

      this._botThinking = false
      this._botDelayTimer = null
      this._pollTimer = null
      this._deferTimer = null
      this._syncing = false
      this._sending = false
      this._destroyed = false

      const gd = getAppGlobalData()
      const resumeBotFlag = gd ? gd.resumeBotGame : false
      const finishedBotSnap = gd ? gd.finishedBotGame : null
      const resumeLichessSnap = gd ? gd.resumeLichessGame : null
      if (gd) {
        gd.resumeBotGame = false
        gd.finishedBotGame = null
        gd.resumeLichessGame = null
      }

      const incomingLichess =
        parsed.mode === 'lichess' && parsed.game ? parsed.game : null
      const lichessGameData =
        incomingLichess || (parsed.mode !== 'bot' ? resumeLichessSnap : null)
      if (lichessGameData) {
        this._mode = 'lichess'
        this._lichessGame = lichessGameData
        this._isAi =
          this._lichessGame.s === 'ai' ||
          (typeof this._lichessGame.ai === 'number' && this._lichessGame.ai > 0)
        this._session.loadExternalPosition({
          fen: this._lichessGame.f,
          playerColor: this._lichessGame.c === 'b' ? BLACK : WHITE,
          lastMove: this._lichessGame.m,
          status: this._lichessGame._status || null,
          winner: this._lichessGame._winner || 0,
        })
      } else {
        this._mode = 'bot'
        this._lichessGame = null
        this._isAi = false
        this._bot = new BotEngine()

        if (resumeBotFlag && finishedBotSnap && this._session.loadSaved(finishedBotSnap)) {
          // Restored completed board after returning from Settings
        } else if (parsed.resume || resumeBotFlag) {
          const saved = loadBotGame()
          if (!saved || !this._session.loadSaved(saved)) {
            this._session.startNew({
              playerColor: WHITE,
              level: normalizeBotLevel(parsed.level),
            })
            saveBotGame(this._session.serialize())
          }
        } else {
          const playerColor = parsed.color === 'b' ? BLACK : WHITE
          const level = normalizeBotLevel(parsed.level)
          this._session.startNew({ playerColor, level })
          saveBotGame(this._session.serialize())
        }
      }

      this._renderView = {
        board: this._session.engine.board,
        flipped: this._session.playerColor === BLACK,
        lastFrom: -1,
        lastTo: -1,
        selectedSq: -1,
        checkSq: -1,
        hintFrom: -1,
        hintTo: -1,
        wrongSq: -1,
      }
    },

    onResume() {
      // Clear resume snapshots if page stayed mounted while visiting Settings
      const gd = getAppGlobalData()
      if (gd) {
        gd.resumeBotGame = false
        gd.finishedBotGame = null
        gd.resumeLichessGame = null
      }
      // Refresh settings when returning from Settings page (language / vibration / confirmCorrMove)
      const latest = loadSettings()
      if (latest) {
        this._settings = latest
        this._lang = latest.language
        this._vibrationEnabled = latest.vibration
        if (this._statusText) {
          this._syncHud()
        }
      }
    },

    build() {
      const L = getRuntimeLayout()
      this._layout = L
      activatePuzzleDisplayGuard(60000)

      // Full-screen HUD background (#161512)
      createWidget(widget.FILL_RECT, {
        x: 0,
        y: 0,
        w: L.width,
        h: L.height,
        color: COLORS.HUD_BG,
      })

      // Top HUD
      this._turnDotOuter = createWidget(widget.CIRCLE, {
        center_x: L.turnDotCenterX,
        center_y: L.turnDotCenterY,
        radius: 7,
        color: COLORS.TEXT_MUTED,
      })
      this._turnDotInner = createWidget(widget.CIRCLE, {
        center_x: L.turnDotCenterX,
        center_y: L.turnDotCenterY,
        radius: 5,
        color: COLORS.TEXT_PRIMARY,
      })

      this._topTitle = createWidget(widget.TEXT, {
        x: L.topTitleX,
        y: L.topHudY,
        w: L.topTitleW,
        h: L.topHudH,
        text: '',
        text_size: 17,
        color: COLORS.TEXT_PRIMARY,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.ELLIPSIS,
      })

      this._topCounter = createWidget(widget.TEXT, {
        x: L.topCounterX,
        y: L.topHudY,
        w: L.topCounterW,
        h: L.topHudH,
        text: '',
        text_size: 16,
        color: COLORS.TEXT_MUTED,
        align_h: align.RIGHT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })

      // Reusable interactive board controller
      this._board = new BoardController({
        layout: L,
        getEngine: () => this._session.engine,
        getPlayerColor: () => this._session.playerColor,
        canInteract: () =>
          !this._menuOpen &&
          !this._botThinking &&
          !this._pendingMove &&
          !this._sending &&
          this._session.isPlayerTurn(),
        getPromoTitle: () => t(this._lang, 'puzzle.promoTitle'),
        onMove: (fromSq, toSq, promoType) => {
          this._handlePlayerMove(fromSq, toSq, promoType)
        },
        onSelectionChanged: () => {
          this._renderBoard()
        },
      })

      // Bottom HUD
      this._statusText = createWidget(widget.TEXT, {
        x: L.statusX,
        y: L.bottomHudContentY,
        w: L.statusW,
        h: L.bottomHudContentH,
        text: '',
        text_size: 16,
        color: COLORS.TEXT_PRIMARY,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.ELLIPSIS,
      })

      this._actionBtn = createWidget(widget.BUTTON, {
        x: L.actionBtnX,
        y: L.actionBtnY,
        w: L.actionBtnW,
        h: L.actionBtnH,
        radius: L.actionBtnRadius,
        normal_color: COLORS.HUD_CARD,
        press_color: COLORS.HUD_CARD_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 16,
        text: t(this._lang, 'game.menuBtn'),
        click_func: () => {
          if (this._board.isPromoOpen()) {
            this._board.closePromo()
            return
          }
          if (this._pendingMove) return
          if (this._session.isGameOver() && !this._menuOpen) {
            this._startNewGameFlow()
          } else {
            this._toggleQuickMenu()
          }
        },
      })

      this._bindKeys()
      this._syncHud()
      this._renderBoard(true)

      if (this._mode === 'bot') {
        if (!this._session.isGameOver() && !this._session.isPlayerTurn()) {
          this._scheduleBotMove()
        }
      } else if (!this._session.isGameOver()) {
        this._syncLichessGame(true)
      }
    },

    _levelLabel() {
      return t(this._lang, LEVEL_KEYS[this._session.level] || 'botSetup.levelMedium')
    },

    _syncHud() {
      const isWhiteTurn = this._session.engine.turn === WHITE
      this._turnDotInner.setProperty(
        prop.COLOR,
        isWhiteTurn ? COLORS.TEXT_PRIMARY : 0x22201d
      )

      const title =
        this._mode === 'lichess'
          ? formatGameTitle(this._lichessGame)
          : t(this._lang, 'game.botTitle', { level: this._levelLabel() })
      this._topTitle.setProperty(prop.TEXT, title)
      this._topCounter.setProperty(prop.TEXT, '#' + this._session.getFullMoveNumber())

      const status = this._session.status
      const over = status !== GAME_STATUS_PLAYING
      if (status === GAME_STATUS_CHECKMATE) {
        const won = this._session.winner === this._session.playerColor
        const loseKey = this._mode === 'lichess' ? 'game.oppWins' : 'game.botWins'
        this._setStatus(
          t(this._lang, won ? 'game.youWin' : loseKey),
          won ? COLORS.ACCENT_GREEN_PRESS : COLORS.ACCENT_RED
        )
      } else if (status === GAME_STATUS_STALEMATE) {
        this._setStatus(t(this._lang, 'game.drawStalemate'), COLORS.ACCENT_AMBER)
      } else if (status === GAME_STATUS_DRAW_50) {
        this._setStatus(
          t(this._lang, this._mode === 'lichess' ? 'game.drawGeneric' : 'game.draw50'),
          COLORS.ACCENT_AMBER
        )
      } else if (status === GAME_STATUS_DRAW_INSUFFICIENT) {
        this._setStatus(t(this._lang, 'game.drawMaterial'), COLORS.ACCENT_AMBER)
      } else if (status === GAME_STATUS_DRAW_REPETITION) {
        this._setStatus(t(this._lang, 'game.drawRepetition'), COLORS.ACCENT_AMBER)
      } else if (status === GAME_STATUS_RESIGNED) {
        this._setStatus(t(this._lang, 'game.resigned'), COLORS.ACCENT_RED)
      } else if (status === GAME_STATUS_OUT_OF_TIME) {
        this._setStatus(t(this._lang, 'game.outOfTime'), COLORS.ACCENT_RED)
      } else if (status === GAME_STATUS_ABORTED) {
        this._setStatus(t(this._lang, 'game.aborted'), COLORS.TEXT_MUTED)
      } else if (this._sending) {
        this._setStatus(t(this._lang, 'game.sending'), COLORS.TEXT_MUTED)
      } else if (this._syncing) {
        this._setStatus(t(this._lang, 'game.syncing'), COLORS.TEXT_MUTED)
      } else if (this._botThinking) {
        this._setStatus(t(this._lang, 'game.thinking'), COLORS.TEXT_MUTED)
      } else if (!this._session.isPlayerTurn()) {
        this._setStatus(
          t(this._lang, this._mode === 'lichess' ? 'game.waitingOpp' : 'game.thinking'),
          COLORS.TEXT_MUTED
        )
      } else if (this._session.engine.isInCheck()) {
        this._setStatus(t(this._lang, 'game.check'), COLORS.ACCENT_RED)
      } else {
        this._setStatus(t(this._lang, 'game.yourTurn'), COLORS.TEXT_PRIMARY)
      }

      const L = this._layout
      const btnTextKey =
        over && this._mode === 'bot' ? 'game.newBtn' : 'game.menuBtn'
      this._actionBtn.setProperty(prop.MORE, {
        x: L.actionBtnX,
        y: L.actionBtnY,
        w: L.actionBtnW,
        h: L.actionBtnH,
        radius: L.actionBtnRadius,
        normal_color: over && this._mode === 'bot' ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
        press_color:
          over && this._mode === 'bot' ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
        text: t(this._lang, btnTextKey),
      })
    },

    _setStatus(text, color) {
      this._statusText.setProperty(prop.TEXT, text)
      this._statusText.setProperty(prop.COLOR, color)
    },

    _renderBoard(forceFull = false) {
      const engine = this._session.engine
      const rv = this._renderView
      rv.board = engine.board
      rv.flipped = this._session.playerColor === BLACK
      rv.lastFrom = this._session.lastMoveFrom
      rv.lastTo = this._session.lastMoveTo
      rv.hintFrom = -1
      rv.hintTo = -1
      rv.wrongSq = -1
      rv.checkSq = engine.isInCheck()
        ? engine.turn === WHITE
          ? engine.kingSqW
          : engine.kingSqB
        : -1

      return this._board.render(rv, forceFull)
    },

    _persistState() {
      if (this._mode !== 'bot') return
      if (this._session.isGameOver()) {
        clearBotGame()
      } else {
        saveBotGame(this._session.serialize())
      }
    },

    _handlePlayerMove(fromSq, toSq, promoType) {
      const res = this._session.applyMove(fromSq, toSq, promoType)
      if (!res.ok) return

      this._vibrate(false)

      if (this._mode === 'bot') {
        this._persistState()
        this._syncHud()
        this._renderBoard()
        if (!this._session.isGameOver() && !this._session.isPlayerTurn()) {
          this._scheduleBotMove()
        }
        return
      }

      // Lichess mode
      const uci = res.uci || moveToUci(res.move)
      if (!this._isAi && this._settings.confirmCorrMove) {
        this._pendingMove = { uci }
        this._renderBoard()
        this._openConfirmBar()
        return
      }

      this._submitLichessMove(uci)
    },

    // --- Correspondence Move Confirmation Bar (on-demand) ---

    _openConfirmBar() {
      this._closeConfirmBar()
      const CB = this._layout.confirmBar
      const lang = this._lang

      this._statusText.setProperty(prop.VISIBLE, false)
      this._actionBtn.setProperty(prop.VISIBLE, false)

      const cancelBtn = createWidget(widget.BUTTON, {
        x: CB.cancelBtn.x,
        y: CB.cancelBtn.y,
        w: CB.cancelBtn.w,
        h: CB.cancelBtn.h,
        radius: CB.cancelBtn.radius,
        normal_color: COLORS.HUD_CARD,
        press_color: COLORS.HUD_CARD_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 16,
        text: t(lang, 'game.confirmCancel'),
        click_func: () => {
          this._cancelPendingMove()
        },
      })

      const sendBtn = createWidget(widget.BUTTON, {
        x: CB.confirmBtn.x,
        y: CB.confirmBtn.y,
        w: CB.confirmBtn.w,
        h: CB.confirmBtn.h,
        radius: CB.confirmBtn.radius,
        normal_color: COLORS.ACCENT_GREEN,
        press_color: COLORS.ACCENT_GREEN_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 16,
        text: t(lang, 'game.confirmSend'),
        click_func: () => {
          const pending = this._pendingMove
          this._pendingMove = null
          this._closeConfirmBar()
          if (pending) {
            this._submitLichessMove(pending.uci)
          }
        },
      })

      this._confirmWidgets.push(cancelBtn, sendBtn)
    },

    _closeConfirmBar() {
      for (let i = 0; i < this._confirmWidgets.length; i++) {
        try {
          deleteWidget(this._confirmWidgets[i])
        } catch (e) {
          // Ignore
        }
      }
      this._confirmWidgets = []
      if (this._statusText) this._statusText.setProperty(prop.VISIBLE, true)
      if (this._actionBtn) this._actionBtn.setProperty(prop.VISIBLE, true)
    },

    _cancelPendingMove() {
      if (!this._pendingMove) return
      this._pendingMove = null
      this._closeConfirmBar()
      this._session.undoLastMove()
      this._syncHud()
      this._renderBoard()
    },

    // --- Lichess Network Actions & AI Polling ---

    _submitLichessMove(uci) {
      if (!this._lichessGame || this._sending || this._destroyed) return
      this._cancelPoll()
      this._sending = true
      this._syncHud()
      this._renderBoard()

      sendMove(this, this._lichessGame.id, uci).then((res) => {
        this._sending = false
        if (this._destroyed) return
        if (!res.ok) {
          this._session.undoLastMove()
          this._syncHud()
          this._setStatus(this._bridgeErrorLabel(res.code), COLORS.ACCENT_RED)
          this._renderBoard()
          return
        }
        this._lichessGame.f = this._session.engine.toFen()
        this._lichessGame.m = uci.slice(0, 4)
        this._syncHud()
        if (this._isAi && !this._session.isGameOver()) {
          this._scheduleAiPoll()
        }
      })
    },

    _syncLichessGame(quiet = false) {
      if (!this._lichessGame || this._syncing || this._sending || this._pendingMove || this._destroyed) {
        return
      }
      this._syncing = true
      if (!quiet) this._syncHud()

      syncGame(this, this._lichessGame.id).then((res) => {
        this._syncing = false
        if (this._destroyed || this._pendingMove) return
        if (!res.ok) {
          this._syncHud()
          if (!quiet) {
            this._setStatus(this._bridgeErrorLabel(res.code), COLORS.ACCENT_RED)
          }
          if (this._isAi && !this._session.isPlayerTurn() && !this._session.isGameOver()) {
            this._scheduleAiPoll()
          }
          return
        }

        const prevFen = this._session.engine.toFen()
        if (res.active && res.game) {
          this._lichessGame = res.game
          this._session.loadExternalPosition({
            fen: res.game.f,
            playerColor: res.game.c === 'b' ? BLACK : WHITE,
            lastMove: res.game.m,
          })
        } else if (res.game) {
          const mapped = mapRemoteStatus(res.game.status, res.game.winner)
          this._lichessGame.f = res.game.fen || this._lichessGame.f
          this._lichessGame._status = mapped.status
          this._lichessGame._winner = mapped.winner
          this._session.loadExternalPosition({
            fen: res.game.fen || this._session.engine.toFen(),
            playerColor: this._session.playerColor,
            lastMove: res.game.lastMove || this._lichessGame.m,
            status: mapped.status,
            winner: mapped.winner,
          })
        }

        const changed = this._session.engine.toFen() !== prevFen
        if (changed) {
          this._vibrate(this._session.engine.isInCheck() || this._session.isGameOver())
        }
        this._syncHud()
        this._renderBoard()

        if (this._isAi && !this._session.isPlayerTurn() && !this._session.isGameOver()) {
          this._scheduleAiPoll()
        }
      })
    },

    _scheduleAiPoll() {
      this._cancelPoll()
      if (
        this._destroyed ||
        this._mode !== 'lichess' ||
        !this._isAi ||
        this._menuOpen ||
        this._session.isPlayerTurn() ||
        this._session.isGameOver()
      ) {
        return
      }
      this._pollTimer = setTimeout(() => {
        this._pollTimer = null
        if (!this._destroyed && !this._menuOpen) {
          this._syncLichessGame(true)
        }
      }, LICHESS_AI_POLL_MS)
    },

    _cancelPoll() {
      if (this._pollTimer !== null) {
        clearTimeout(this._pollTimer)
        this._pollTimer = null
      }
    },

    _bridgeErrorLabel(code) {
      if (code === 'RATE_LIMITED') return t(this._lang, 'lichess.rateLimitMsg').split('\n')[0]
      if (code === 'BLE_OFFLINE') return t(this._lang, 'lichess.offlineMsg').split('\n')[0]
      return t(this._lang, 'game.networkErr')
    },

    _handleLichessTakeback() {
      if (!this._lichessGame || this._destroyed) return
      this._cancelPoll()
      this._setStatus(t(this._lang, 'game.syncing'), COLORS.TEXT_MUTED)
      requestTakeback(this, this._lichessGame.id).then((res) => {
        if (this._destroyed) return
        if (!res.ok) {
          this._setStatus(t(this._lang, 'game.takebackFailed'), COLORS.ACCENT_AMBER)
          return
        }
        this._setStatus(t(this._lang, 'game.takebackRequested'), COLORS.ACCENT_GREEN_PRESS)
        this._syncLichessGame(true)
      })
    },

    _handleLichessResign() {
      if (!this._lichessGame || this._destroyed) return
      this._cancelPoll()
      this._setStatus(t(this._lang, 'game.sending'), COLORS.TEXT_MUTED)
      resignGame(this, this._lichessGame.id).then((res) => {
        if (this._destroyed) return
        if (!res.ok) {
          this._setStatus(this._bridgeErrorLabel(res.code), COLORS.ACCENT_RED)
          return
        }
        if (res.aborted) {
          this._lichessGame._status = GAME_STATUS_ABORTED
          this._lichessGame._winner = 0
          this._session.loadExternalPosition({
            fen: this._session.engine.toFen(),
            playerColor: this._session.playerColor,
            lastMove: this._lichessGame.m,
            status: GAME_STATUS_ABORTED,
            winner: 0,
          })
        } else {
          this._session.resign(this._session.playerColor)
          this._lichessGame._status = this._session.status
          this._lichessGame._winner = this._session.winner
        }
        this._syncHud()
        this._renderBoard()
      })
    },

    // --- Offline Bot Search ---

    _scheduleBotMove() {
      this._cancelBotThinking()
      this._botThinking = true
      this._syncHud()

      this._botDelayTimer = setTimeout(() => {
        this._botDelayTimer = null
        if (this._destroyed || this._session.isGameOver() || this._session.isPlayerTurn()) {
          this._botThinking = false
          this._syncHud()
          return
        }

        const repHashes = this._session.getPositionHashSet()
        this._bot.thinkAsync(this._session.engine, this._session.level, {
          repHashes,
          sliceMs: 25,
          onDone: (result) => {
            this._botThinking = false
            if (this._destroyed || !result || !result.uci) {
              this._syncHud()
              return
            }
            const applied = this._session.applyUciMove(result.uci)
            if (applied.ok) {
              this._vibrate(this._session.engine.isInCheck() || this._session.isGameOver())
              this._persistState()
            }
            this._syncHud()
            this._renderBoard()
          },
        })
      }, BOT_START_DELAY_MS)
    },

    _cancelBotThinking() {
      if (this._botDelayTimer !== null) {
        clearTimeout(this._botDelayTimer)
        this._botDelayTimer = null
      }
      this._botThinking = false
      if (this._bot) this._bot.cancel()
    },

    _handleUndo() {
      this._cancelBotThinking()
      if (!this._session.canUndo()) {
        this._setStatus(t(this._lang, 'game.noUndo'), COLORS.TEXT_MUTED)
        return
      }
      const res = this._session.undoPlayerTurn()
      if (res.ok) {
        this._board.clearSelection()
        this._persistState()
        this._syncHud()
        this._setStatus(t(this._lang, 'game.undone'), COLORS.ACCENT_GREEN_PRESS)
        this._renderBoard()
      }
    },

    _startNewGameFlow() {
      this._cancelBotThinking()
      this._cancelPoll()
      if (this._mode === 'bot') clearBotGame()
      back()
    },

    _defer(fn) {
      if (this._deferTimer !== null) clearTimeout(this._deferTimer)
      this._deferTimer = setTimeout(() => {
        this._deferTimer = null
        if (this._destroyed) return
        fn()
      }, 0)
    },

    _vibrate(strong) {
      if (!this._haptics) return
      this._haptics.trigger(strong, this._vibrationEnabled)
    },

    _bindKeys() {
      try {
        onKey({
          callback: (key, keyEvent) => {
            if (keyEvent !== KEY_EVENT_CLICK) return false

            if (key === KEY_SELECT || key === KEY_UP || key === KEY_HOME) {
              if (this._board.isPromoOpen()) {
                this._board.closePromo()
                return true
              }
              if (this._pendingMove) return true
              if (this._session.isGameOver() && !this._menuOpen && this._mode === 'bot') {
                this._startNewGameFlow()
              } else {
                this._toggleQuickMenu()
              }
              return true
            }

            if (key === KEY_BACK || key === KEY_DOWN || key === KEY_SHORTCUT) {
              if (this._board.isPromoOpen()) {
                this._board.closePromo()
                return true
              }
              if (this._pendingMove) {
                this._cancelPendingMove()
                return true
              }
              if (this._menuOpen) {
                this._closeQuickMenu()
                return true
              }
              if (this._board.selectedSq >= 0) {
                this._board.clearSelection()
                this._renderBoard()
                return true
              }
              this._cancelBotThinking()
              this._cancelPoll()
              this._persistState()
              back()
              return true
            }

            return false
          },
        })
      } catch (e) {
        // Ignore outside watch runtime
      }
    },

    // --- Compact Quick Menu ---

    _toggleQuickMenu() {
      if (this._menuOpen) this._closeQuickMenu()
      else this._openQuickMenu()
    },

    _openQuickMenu() {
      this._board.closePromo()
      this._closeQuickMenu()
      this._cancelPoll()
      this._menuOpen = true
      this._resignArmed = false
      this._resignBtnWidget = null

      const M = this._layout.quickMenu
      const lang = this._lang
      const memSummary = formatMemorySummary(sampleMemoryStats(), lang)

      const bg = createWidget(widget.FILL_RECT, {
        x: M.x,
        y: M.y,
        w: M.w,
        h: M.h,
        radius: 16,
        color: COLORS.HUD_BG,
      })
      const border = createWidget(widget.STROKE_RECT, {
        x: M.x,
        y: M.y,
        w: M.w,
        h: M.h,
        radius: 16,
        line_width: 2,
        color: COLORS.HUD_BORDER,
      })
      const header = createWidget(widget.TEXT, {
        x: M.headerX,
        y: M.headerY,
        w: M.headerW,
        h: 24,
        text:
          this._mode === 'lichess'
            ? formatGameTitle(this._lichessGame)
            : t(lang, 'game.quickMenuTitle', { level: this._levelLabel() }),
        text_size: 18,
        color: COLORS.TEXT_PRIMARY,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.ELLIPSIS,
      })

      this._menuWidgets.push(bg, border, header)

      const actions =
        this._mode === 'lichess'
          ? this._buildLichessMenuActions()
          : this._buildBotMenuActions()

      for (let i = 0; i < actions.length; i++) {
        const act = actions[i]
        const y = M.btnStartY + i * M.btnStep
        const btn = createWidget(widget.BUTTON, {
          x: M.btnX,
          y,
          w: M.btnW,
          h: M.btnH,
          radius: 11,
          normal_color: act.color,
          press_color: COLORS.HUD_CARD_PRESS,
          color: act.textColor,
          text_size: 17,
          text: act.label,
          click_func: () => {
            if (act.immediate) {
              act.onClick(btn, y)
            } else {
              this._defer(act.onClick)
            }
          },
        })
        if (act.isResign) this._resignBtnWidget = btn
        this._menuWidgets.push(btn)
      }

      const memText = createWidget(widget.TEXT, {
        x: M.memX,
        y: M.memY,
        w: M.memW,
        h: 20,
        text: memSummary,
        text_size: 13,
        color: COLORS.TEXT_MUTED,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.ELLIPSIS,
      })

      const closeHint = createWidget(widget.TEXT, {
        x: M.closeX,
        y: M.closeY,
        w: M.closeW,
        h: 20,
        text: t(lang, 'puzzle.closeHint'),
        text_size: 13,
        color: COLORS.TEXT_MUTED,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })

      this._menuWidgets.push(memText, closeHint)
    },

    _buildBotMenuActions() {
      const lang = this._lang
      const undoAvailable = this._session.canUndo()
      return [
        {
          label: t(lang, 'game.undoBtn'),
          color: undoAvailable ? COLORS.ACCENT_BLUE : COLORS.HUD_CARD,
          textColor: undoAvailable ? COLORS.TEXT_PRIMARY : COLORS.TEXT_MUTED,
          onClick: () => {
            this._closeQuickMenu()
            this._handleUndo()
          },
        },
        {
          label: t(lang, 'game.newGameBtn'),
          color: COLORS.ACCENT_GREEN,
          textColor: COLORS.TEXT_PRIMARY,
          onClick: () => {
            this._closeQuickMenu()
            this._startNewGameFlow()
          },
        },
        {
          label: t(lang, 'game.settingsBtn'),
          color: COLORS.HUD_CARD,
          textColor: COLORS.TEXT_PRIMARY,
          onClick: () => {
            this._cancelBotThinking()
            const gd = getAppGlobalData()
            if (gd) {
              gd.resumeBotGame = true
              gd.finishedBotGame = this._session.isGameOver()
                ? this._session.serialize()
                : null
            }
            this._persistState()
            this._closeQuickMenu()
            push({ url: 'page/settings' })
          },
        },
        {
          label: t(lang, 'game.backToMenuBtn'),
          color: COLORS.HUD_CARD,
          textColor: COLORS.TEXT_PRIMARY,
          onClick: () => {
            this._cancelBotThinking()
            this._persistState()
            this._closeQuickMenu()
            back()
          },
        },
      ]
    },

    _buildLichessMenuActions() {
      const lang = this._lang
      const M = this._layout.quickMenu
      const actions = [
        {
          label: t(lang, 'game.refreshBtn'),
          color: COLORS.ACCENT_GREEN,
          textColor: COLORS.TEXT_PRIMARY,
          onClick: () => {
            this._closeQuickMenu()
            this._syncLichessGame(false)
          },
        },
      ]

      if (this._isAi && !this._session.isGameOver()) {
        actions.push({
          label: t(lang, 'game.undoBtn'),
          color: COLORS.ACCENT_BLUE,
          textColor: COLORS.TEXT_PRIMARY,
          onClick: () => {
            this._closeQuickMenu()
            this._handleLichessTakeback()
          },
        })
      }

      if (!this._session.isGameOver()) {
        actions.push({
          label: t(lang, 'game.resignBtn'),
          color: COLORS.HUD_CARD,
          textColor: COLORS.ACCENT_RED,
          isResign: true,
          immediate: true,
          onClick: (btn, y) => {
            if (!this._resignArmed) {
              this._resignArmed = true
              btn.setProperty(prop.MORE, {
                x: M.btnX,
                y,
                w: M.btnW,
                h: M.btnH,
                radius: 11,
                normal_color: COLORS.ACCENT_RED,
                press_color: COLORS.HUD_CARD_PRESS,
                color: COLORS.TEXT_PRIMARY,
                text: t(lang, 'game.resignConfirmBtn'),
              })
              return
            }
            this._defer(() => {
              this._closeQuickMenu()
              this._handleLichessResign()
            })
          },
        })
      }

      actions.push(
        {
          label: t(lang, 'game.settingsBtn'),
          color: COLORS.HUD_CARD,
          textColor: COLORS.TEXT_PRIMARY,
          onClick: () => {
            this._cancelPoll()
            const gd = getAppGlobalData()
            if (gd) {
              gd.resumeLichessGame = {
                ...this._lichessGame,
                f: this._session.engine.toFen(),
                _status: this._session.isGameOver() ? this._session.status : null,
                _winner: this._session.isGameOver() ? this._session.winner : 0,
              }
            }
            this._closeQuickMenu()
            push({ url: 'page/settings' })
          },
        },
        {
          label: t(lang, 'game.backToMenuBtn'),
          color: COLORS.HUD_CARD,
          textColor: COLORS.TEXT_PRIMARY,
          onClick: () => {
            this._cancelPoll()
            this._closeQuickMenu()
            back()
          },
        }
      )

      return actions
    },

    _closeQuickMenu() {
      const wasOpen = this._menuOpen
      this._menuOpen = false
      this._resignArmed = false
      this._resignBtnWidget = null
      for (let i = 0; i < this._menuWidgets.length; i++) {
        try {
          deleteWidget(this._menuWidgets[i])
        } catch (e) {
          // Ignore
        }
      }
      this._menuWidgets = []
      if (
        wasOpen &&
        !this._destroyed &&
        this._mode === 'lichess' &&
        this._isAi &&
        !this._session.isPlayerTurn() &&
        !this._session.isGameOver()
      ) {
        this._scheduleAiPoll()
      }
    },

    onDestroy() {
      this._destroyed = true
      this._cancelBotThinking()
      this._cancelPoll()
      if (this._deferTimer !== null) {
        clearTimeout(this._deferTimer)
        this._deferTimer = null
      }
      this._closeConfirmBar()
      if (this._board) {
        this._board.destroy()
        this._board = null
      }
      this._closeQuickMenu()

      try {
        offKey()
      } catch (e) {
        // Ignore
      }

      deactivatePuzzleDisplayGuard()

      if (this._bot) {
        this._bot.destroy()
        this._bot = null
      }
      if (this._haptics) {
        this._haptics.destroy()
        this._haptics = null
      }
    },
  })
)
