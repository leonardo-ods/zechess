/**
 * Puzzle Solving Screen — Amazfit Bip 6 (390x450, rAngle = 86, status bar = 64).
 *
 * Safe-area layout (all content below the 64 px Zepp OS status bar):
 *   Status bar (y:   0.. 64): Reserved for Zepp OS system app title + clock
 *   Top HUD    (y:  67.. 91, x: 24..366): Turn dot + Rating/Theme + Progress (idx/total)
 *   Board      (y:  93..397, x: 43..347): Single 304x304 widget.CANVAS (38x38 squares)
 *   Bottom HUD (y: 400..432, x: 62..326): Status line + Quick Action button ("Menu" / "Next")
 *
 * Physical buttons (@zos/interaction onKey — defensive mapping for Bip 6):
 *   Button 1 (KEY_SELECT / KEY_UP / KEY_HOME): Quick Menu (or Next Puzzle when solved)
 *   Button 2 (KEY_BACK / KEY_DOWN / KEY_SHORTCUT): Close overlay -> Deselect -> Back to Home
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

import { WHITE, BLACK, squareToAlg } from '../lib/chess-engine.js'
import {
  PuzzleSession,
  STATE_PLAYER_TURN,
  STATE_OPPONENT_WAIT,
  STATE_SOLVED,
  formatThemeLabel,
} from '../lib/puzzle-session.js'
import { t } from '../lib/i18n.js'
import { COLORS, getBandMeta } from '../shared/constants.js'
import { createPuzzleDataProvider } from '../shared/data-provider.js'
import { getRuntimeLayout } from '../utils/device-layout.js'
import { BoardController } from '../utils/board-controller.js'
import {
  loadProgress,
  markPuzzleSolved,
  setBandCursor,
  getNextPuzzleIndex,
  getFollowingPuzzleIndex,
} from '../utils/storage.js'
import { loadSettings } from '../utils/settings.js'
import { createHaptics } from '../utils/haptics.js'
import {
  activatePuzzleDisplayGuard,
  deactivatePuzzleDisplayGuard,
} from '../utils/display-guard.js'
import { sampleMemoryStats, formatMemorySummary } from '../utils/perf-monitor.js'

const REPLY_DELAY_MS = 320
const WRONG_FLASH_MS = 380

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
    this._progress = loadProgress()
    this._settings = loadSettings()
    this._lang = this._settings.language
    this._vibrationEnabled = this._settings.vibration

    let bandKey = (this._progress && this._progress.lastBand) || 'r800'
    if (params) {
      try {
        const parsed = typeof params === 'string' ? JSON.parse(params) : params
        if (parsed && parsed.band) bandKey = parsed.band
      } catch (e) {
        if (typeof params === 'string' && params.startsWith('r')) {
          bandKey = params
        }
      }
    }

    this._bandMeta = getBandMeta(bandKey)
    this._provider = createPuzzleDataProvider()
    this._session = new PuzzleSession()
    this._puzzles = []
    this._puzzleIndex = 0
    this._wrongSq = -1

    // Quick menu overlay state
    this._menuOpen = false
    this._menuWidgets = []

    // Timers & haptics
    this._replyTimer = null
    this._wrongTimer = null
    this._deferTimer = null
    this._destroyed = false
    this._haptics = createHaptics()

    // Reusable view object passed to BoardController.render() (avoids per-render allocs)
    this._renderView = {
      board: this._session.engine.board,
      flipped: false,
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

    // Top HUD (below system status bar)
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

    // Reusable interactive board controller (CANVAS + tap-to-move + promo overlay)
    this._board = new BoardController({
      layout: L,
      getEngine: () => this._session.engine,
      getPlayerColor: () => this._session.playerColor,
      canInteract: () =>
        !this._menuOpen && this._session.state === STATE_PLAYER_TURN,
      getPromoTitle: () => t(this._lang, 'puzzle.promoTitle'),
      onMove: (fromSq, toSq, promoType) => {
        this._submitPlayerMove(fromSq, toSq, promoType)
      },
      onSelectionChanged: () => {
        const dirty = this._renderBoard()
        console.log('[chess-render] select dirty squares:', dirty)
      },
    })

    // Bottom HUD (safe area away from bottom rounded corners)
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
      text: t(this._lang, 'puzzle.menuBtn'),
      click_func: () => {
        if (this._board.isPromoOpen()) {
          this._board.closePromo()
          return
        }
        if (this._session.state === STATE_SOLVED && !this._menuOpen) {
          this._loadNextPuzzle()
        } else {
          this._toggleQuickMenu()
        }
      },
    })

    // Register defensive physical button handler
    this._bindKeys()

    // Load ONLY the selected rating band JSON from /assets/raw/puzzles/
    try {
      this._puzzles = this._provider.loadBand(this._bandMeta.key)

      // Resume exact mid-puzzle state if returning from Settings
      const gd = getAppGlobalData()
      const saved = gd ? gd.activePuzzle : null
      if (gd) gd.activePuzzle = null

      if (
        saved &&
        saved.band === this._bandMeta.key &&
        saved.index >= 0 &&
        saved.index < this._puzzles.length
      ) {
        this._puzzleIndex = saved.index
        this._loadCurrentPuzzle(saved.snapshot)
      } else {
        this._puzzleIndex = getNextPuzzleIndex(
          this._progress,
          this._bandMeta.key,
          this._puzzles.length
        )
        this._loadCurrentPuzzle()
      }

      const mem = sampleMemoryStats()
      console.log(
        '[chess-puzzle] loaded band',
        this._bandMeta.key,
        '| count:',
        this._puzzles.length,
        '|',
        formatMemorySummary(mem, this._lang)
      )
    } catch (e) {
      console.log('[chess-puzzle] failed to load puzzles:', e)
      this._setStatus(t(this._lang, 'puzzle.loadError'), COLORS.ACCENT_RED)
    }
  },

  _bindKeys() {
    try {
      onKey({
        callback: (key, keyEvent) => {
          console.log('[chess-key] key=' + key + ' event=' + keyEvent)
          if (keyEvent !== KEY_EVENT_CLICK) return false

          // Button 1 (Upper / Select): Quick menu (or next puzzle if solved)
          if (key === KEY_SELECT || key === KEY_UP || key === KEY_HOME) {
            if (this._board.isPromoOpen()) {
              this._board.closePromo()
              return true
            }
            if (this._session.state === STATE_SOLVED && !this._menuOpen) {
              this._loadNextPuzzle()
            } else {
              this._toggleQuickMenu()
            }
            return true
          }

          // Button 2 (Lower / Back / Shortcut): close overlay -> deselect -> back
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
            this._clearSavedSnapshot()
            back()
            return true
          }

          return false
        },
      })
    } catch (e) {
      console.log('[chess-key] onKey unavailable:', e)
    }
  },

  _clearTimers() {
    if (this._replyTimer !== null) {
      clearTimeout(this._replyTimer)
      this._replyTimer = null
    }
    if (this._wrongTimer !== null) {
      clearTimeout(this._wrongTimer)
      this._wrongTimer = null
    }
    if (this._deferTimer !== null) {
      clearTimeout(this._deferTimer)
      this._deferTimer = null
    }
  },

  /**
   * Runs `fn` on the next tick. Used by overlay buttons so that the overlay
   * (including the very widget whose click_func is executing) is never
   * deleted from inside its own event callback.
   */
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

  _saveSnapshotForSettings() {
    const gd = getAppGlobalData()
    if (!gd) return
    gd.activePuzzle = {
      band: this._bandMeta.key,
      index: this._puzzleIndex,
      snapshot: this._session.getSnapshot(),
    }
  },

  _clearSavedSnapshot() {
    const gd = getAppGlobalData()
    if (gd) gd.activePuzzle = null
  },

  _turnStatusText() {
    return t(
      this._lang,
      this._session.playerColor === WHITE
        ? 'puzzle.whiteToPlay'
        : 'puzzle.blackToPlay'
    )
  },

  _loadCurrentPuzzle(snapshot = null) {
    this._clearTimers()
    this._board.closePromo()
    this._closeQuickMenu()
    this._wrongSq = -1
    this._board.clearSelection()

    if (!this._puzzles || this._puzzles.length === 0) return

    const raw = this._puzzles[this._puzzleIndex]
    const info = snapshot
      ? this._session.restoreSnapshot(raw, snapshot, this._lang)
      : this._session.load(raw, this._lang)
    setBandCursor(this._progress, this._bandMeta.key, this._puzzleIndex)

    const p = this._session.puzzle
    const themeLabel = info.themeLabel || formatThemeLabel(p.themes, this._lang)
    const isWhite = this._session.playerColor === WHITE

    this._turnDotInner.setProperty(
      prop.COLOR,
      isWhite ? COLORS.TEXT_PRIMARY : 0x22201d
    )
    this._topTitle.setProperty(prop.TEXT, `${p.rating} · ${themeLabel}`)
    this._topCounter.setProperty(
      prop.TEXT,
      `${this._puzzleIndex + 1}/${this._puzzles.length}`
    )

    const isSolved = this._session.state === STATE_SOLVED
    if (isSolved) {
      this._setStatus(t(this._lang, 'puzzle.solved'), COLORS.ACCENT_GREEN_PRESS)
    } else if (this._session.hintLevel === 1 && this._session.hintFrom >= 0) {
      this._setStatus(
        t(this._lang, 'puzzle.hintOriginStatus', {
          from: squareToAlg(this._session.hintFrom),
        }),
        COLORS.HINT_LIGHT
      )
    } else if (
      this._session.hintLevel >= 2 &&
      this._session.hintFrom >= 0 &&
      this._session.hintTo >= 0
    ) {
      this._setStatus(
        t(this._lang, 'puzzle.hintMoveStatus', {
          from: squareToAlg(this._session.hintFrom),
          to: squareToAlg(this._session.hintTo),
        }),
        COLORS.HINT_LIGHT
      )
    } else {
      this._setStatus(this._turnStatusText(), COLORS.TEXT_PRIMARY)
    }
    this._setActionButton(isSolved)

    // Full redraw on new puzzle load (especially when orientation changes)
    const dirty = this._renderBoard(true)
    console.log('[chess-render] puzzle', p.id, 'initial dirty squares:', dirty)
  },

  _loadNextPuzzle() {
    if (!this._puzzles || this._puzzles.length === 0) return
    this._clearSavedSnapshot()
    this._puzzleIndex = getFollowingPuzzleIndex(
      this._progress,
      this._bandMeta.key,
      this._puzzleIndex,
      this._puzzles.length
    )
    this._loadCurrentPuzzle()
  },

  _restartCurrentPuzzle() {
    this._clearSavedSnapshot()
    this._loadCurrentPuzzle()
  },

  _setStatus(text, color) {
    this._statusText.setProperty(prop.TEXT, text)
    this._statusText.setProperty(prop.COLOR, color)
  },

  _setActionButton(isSolved) {
    const L = this._layout
    this._actionBtn.setProperty(prop.MORE, {
      x: L.actionBtnX,
      y: L.actionBtnY,
      w: L.actionBtnW,
      h: L.actionBtnH,
      radius: L.actionBtnRadius,
      normal_color: isSolved ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
      press_color: isSolved ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
      text: t(this._lang, isSolved ? 'puzzle.nextBtn' : 'puzzle.menuBtn'),
    })
  },

  _renderBoard(forceFull = false) {
    const engine = this._session.engine
    const rv = this._renderView
    rv.board = engine.board
    rv.flipped = this._session.playerColor === BLACK
    rv.lastFrom = this._session.lastMoveFrom
    rv.lastTo = this._session.lastMoveTo
    rv.hintFrom = this._session.hintFrom
    rv.hintTo = this._session.hintTo
    rv.wrongSq = this._wrongSq
    rv.checkSq = engine.isInCheck()
      ? engine.turn === WHITE
        ? engine.kingSqW
        : engine.kingSqB
      : -1

    return this._board.render(rv, forceFull)
  },

  _submitPlayerMove(fromSq, toSq, promoType) {
    if (this._wrongTimer !== null) {
      clearTimeout(this._wrongTimer)
      this._wrongTimer = null
    }
    this._wrongSq = -1

    const res = this._session.submitMove(fromSq, toSq, promoType)

    if (res.outcome === 'wrong') {
      this._vibrate(true)
      this._setStatus(t(this._lang, 'puzzle.wrongMove'), COLORS.ACCENT_RED)
      this._wrongSq = toSq
      this._renderBoard()

      this._wrongTimer = setTimeout(() => {
        this._wrongTimer = null
        if (this._destroyed) return
        this._wrongSq = -1
        this._renderBoard()
      }, WRONG_FLASH_MS)
      return
    }

    if (res.outcome === 'solved') {
      this._vibrate(false)
      markPuzzleSolved(
        this._progress,
        this._bandMeta.key,
        this._puzzleIndex,
        this._puzzles.length
      )
      this._setStatus(
        t(this._lang, res.altMate ? 'puzzle.solvedMate' : 'puzzle.solved'),
        COLORS.ACCENT_GREEN_PRESS
      )
      this._setActionButton(true)
      this._renderBoard()
      return
    }

    if (res.outcome === 'correct') {
      this._vibrate(false)
      this._setStatus(t(this._lang, 'puzzle.correctMove'), COLORS.ACCENT_GREEN_PRESS)
      this._renderBoard()

      this._replyTimer = setTimeout(() => {
        this._replyTimer = null
        if (this._destroyed) return
        if (this._session.state !== STATE_OPPONENT_WAIT) return
        this._session.applyOpponentReply()
        this._setStatus(this._turnStatusText(), COLORS.TEXT_PRIMARY)
        this._renderBoard()
      }, REPLY_DELAY_MS)
    }
  },

  // --- Quick Menu Overlay (Physical Button 1 or HUD "Menu") ---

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

    // Safe area below status bar and clear of bottom corners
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
      text: t(lang, 'puzzle.quickMenuTitle', { band: this._bandMeta.label }),
      text_size: 18,
      color: COLORS.TEXT_PRIMARY,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    this._menuWidgets.push(bg, border, header)

    const actions = [
      {
        label: t(
          lang,
          this._session.hintLevel === 0
            ? 'puzzle.hintOriginBtn'
            : 'puzzle.hintMoveBtn'
        ),
        color: COLORS.ACCENT_BLUE,
        onClick: () => {
          this._closeQuickMenu()
          const hint = this._session.requestHint()
          if (hint) {
            const label =
              hint.level === 1
                ? t(lang, 'puzzle.hintOriginStatus', {
                    from: squareToAlg(hint.fromSq),
                  })
                : t(lang, 'puzzle.hintMoveStatus', {
                    from: squareToAlg(hint.fromSq),
                    to: squareToAlg(hint.toSq),
                  })
            this._setStatus(label, COLORS.HINT_LIGHT)
            this._renderBoard()
          }
        },
      },
      {
        label: t(lang, 'puzzle.nextPuzzleBtn'),
        color: COLORS.ACCENT_GREEN,
        onClick: () => {
          this._loadNextPuzzle()
        },
      },
      {
        label: t(lang, 'puzzle.restartPuzzleBtn'),
        color: COLORS.HUD_CARD,
        onClick: () => {
          this._restartCurrentPuzzle()
        },
      },
      {
        label: t(lang, 'puzzle.settingsBtn'),
        color: COLORS.HUD_CARD,
        onClick: () => {
          this._saveSnapshotForSettings()
          this._closeQuickMenu()
          push({ url: 'page/settings' })
        },
      },
      {
        label: t(lang, 'puzzle.backToMenuBtn'),
        color: COLORS.HUD_CARD,
        onClick: () => {
          this._clearSavedSnapshot()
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
        color: COLORS.TEXT_PRIMARY,
        text_size: 18,
        text: act.label,
        click_func: () => {
          // Defer: the handler deletes this very button via _closeQuickMenu()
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

    const closeBtn = createWidget(widget.TEXT, {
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

    this._menuWidgets.push(memText, closeBtn)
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
    this._clearTimers()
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

    if (this._haptics) {
      this._haptics.destroy()
      this._haptics = null
    }

    // Release loaded puzzle band from heap
    if (this._provider) {
      this._provider.release()
      this._provider = null
    }
    this._puzzles = null
  },
})
