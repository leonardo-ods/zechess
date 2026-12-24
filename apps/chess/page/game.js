/**
 * Unified Full-Game Screen — square Zepp OS watches.
 *
 * Phase 1: Offline Bot games (Easy / Medium / Hard) with persistent auto-save
 * via LocalStorage (`chess_bot_game_v1`), time-sliced non-blocking AI, Undo,
 * New, Settings (preserving exact game state), and Menu.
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

import { WHITE, BLACK } from '../lib/chess-engine.js'
import {
  GameSession,
  GAME_STATUS_PLAYING,
  GAME_STATUS_CHECKMATE,
  GAME_STATUS_STALEMATE,
  GAME_STATUS_DRAW_50,
  GAME_STATUS_DRAW_INSUFFICIENT,
  GAME_STATUS_DRAW_REPETITION,
  GAME_STATUS_RESIGNED,
  normalizeBotLevel,
} from '../lib/game-session.js'
import { BotEngine } from '../lib/bot-engine.js'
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

const BOT_START_DELAY_MS = 120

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

Page({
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
    this._bot = new BotEngine()
    this._haptics = createHaptics()
    this._menuOpen = false
    this._menuWidgets = []
    this._botThinking = false
    this._botDelayTimer = null
    this._deferTimer = null
    this._destroyed = false

    const gd = getAppGlobalData()
    const resumeFlag = gd ? gd.resumeBotGame : false
    const finishedSnap = gd ? gd.finishedBotGame : null
    if (gd) {
      gd.resumeBotGame = false
      gd.finishedBotGame = null
    }

    if (resumeFlag && finishedSnap && this._session.loadSaved(finishedSnap)) {
      // Restored completed board after returning from Settings
    } else if (parsed.resume || resumeFlag) {
      const saved = loadBotGame()
      if (!saved || !this._session.loadSaved(saved)) {
        this._session.startNew({ playerColor: WHITE, level: normalizeBotLevel(parsed.level) })
        saveBotGame(this._session.serialize())
      }
    } else {
      const playerColor = parsed.color === 'b' ? BLACK : WHITE
      const level = normalizeBotLevel(parsed.level)
      this._session.startNew({ playerColor, level })
      saveBotGame(this._session.serialize())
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
        !this._menuOpen && !this._botThinking && this._session.isPlayerTurn(),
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

    if (!this._session.isGameOver() && !this._session.isPlayerTurn()) {
      this._scheduleBotMove()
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
    this._topTitle.setProperty(
      prop.TEXT,
      t(this._lang, 'game.botTitle', { level: this._levelLabel() })
    )
    this._topCounter.setProperty(
      prop.TEXT,
      '#' + this._session.getFullMoveNumber()
    )

    const status = this._session.status
    const over = status !== GAME_STATUS_PLAYING
    if (status === GAME_STATUS_CHECKMATE) {
      const won = this._session.winner === this._session.playerColor
      this._setStatus(
        t(this._lang, won ? 'game.youWin' : 'game.botWins'),
        won ? COLORS.ACCENT_GREEN_PRESS : COLORS.ACCENT_RED
      )
    } else if (status === GAME_STATUS_STALEMATE) {
      this._setStatus(t(this._lang, 'game.drawStalemate'), COLORS.ACCENT_AMBER)
    } else if (status === GAME_STATUS_DRAW_50) {
      this._setStatus(t(this._lang, 'game.draw50'), COLORS.ACCENT_AMBER)
    } else if (status === GAME_STATUS_DRAW_INSUFFICIENT) {
      this._setStatus(t(this._lang, 'game.drawMaterial'), COLORS.ACCENT_AMBER)
    } else if (status === GAME_STATUS_DRAW_REPETITION) {
      this._setStatus(t(this._lang, 'game.drawRepetition'), COLORS.ACCENT_AMBER)
    } else if (status === GAME_STATUS_RESIGNED) {
      this._setStatus(t(this._lang, 'game.resigned'), COLORS.ACCENT_RED)
    } else if (this._botThinking || !this._session.isPlayerTurn()) {
      this._setStatus(t(this._lang, 'game.thinking'), COLORS.TEXT_MUTED)
    } else if (this._session.engine.isInCheck()) {
      this._setStatus(t(this._lang, 'game.check'), COLORS.ACCENT_RED)
    } else {
      this._setStatus(t(this._lang, 'game.yourTurn'), COLORS.TEXT_PRIMARY)
    }

    const L = this._layout
    this._actionBtn.setProperty(prop.MORE, {
      x: L.actionBtnX,
      y: L.actionBtnY,
      w: L.actionBtnW,
      h: L.actionBtnH,
      radius: L.actionBtnRadius,
      normal_color: over ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
      press_color: over ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
      text: t(this._lang, over ? 'game.newBtn' : 'game.menuBtn'),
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
    this._persistState()
    this._syncHud()
    this._renderBoard()

    if (!this._session.isGameOver() && !this._session.isPlayerTurn()) {
      this._scheduleBotMove()
    }
  },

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
    clearBotGame()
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
            if (this._session.isGameOver() && !this._menuOpen) {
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

  // --- Compact Quick Menu (↩ Undo / New / Settings / Menu) ---

  _toggleQuickMenu() {
    if (this._menuOpen) this._closeQuickMenu()
    else this._openQuickMenu()
  },

  _openQuickMenu() {
    this._board.closePromo()
    this._closeQuickMenu()
    this._menuOpen = true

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
      text: t(lang, 'game.quickMenuTitle', { level: this._levelLabel() }),
      text_size: 18,
      color: COLORS.TEXT_PRIMARY,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    this._menuWidgets.push(bg, border, header)

    const undoAvailable = this._session.canUndo()
    const actions = [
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

    for (let i = 0; i < actions.length; i++) {
      const act = actions[i]
      const btn = createWidget(widget.BUTTON, {
        x: M.btnX,
        y: M.btnStartY + i * M.btnStep,
        w: M.btnW,
        h: M.btnH,
        radius: 11,
        normal_color: act.color,
        press_color: COLORS.HUD_CARD_PRESS,
        color: act.textColor,
        text_size: 18,
        text: act.label,
        click_func: () => {
          this._defer(act.onClick)
        },
      })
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

  _closeQuickMenu() {
    this._menuOpen = false
    for (let i = 0; i < this._menuWidgets.length; i++) {
      try {
        deleteWidget(this._menuWidgets[i])
      } catch (e) {
        // Ignore
      }
    }
    this._menuWidgets = []
  },

  onDestroy() {
    this._destroyed = true
    this._cancelBotThinking()
    if (this._deferTimer !== null) {
      clearTimeout(this._deferTimer)
      this._deferTimer = null
    }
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
