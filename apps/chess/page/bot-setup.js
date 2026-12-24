/**
 * Offline Bot Setup Screen — square Zepp OS watches.
 *
 * Displays:
 * - Optional green "Continue" CTA when a saved offline bot game exists
 * - Difficulty selector: Easy (~600) / Medium (~1000) / Hard (~1400-1500)
 * - Color selector: White / Random / Black
 * - Start game & Back buttons (plus physical Back key handling)
 */

import { createWidget, widget, align, text_style, prop } from '@zos/ui'
import { push, back } from '@zos/router'
import {
  onKey,
  offKey,
  KEY_BACK,
  KEY_DOWN,
  KEY_SHORTCUT,
  KEY_EVENT_CLICK,
} from '@zos/interaction'

import { COLORS } from '../shared/constants.js'
import { t } from '../lib/i18n.js'
import { getRuntimeLayout } from '../utils/device-layout.js'
import { loadSettings } from '../utils/settings.js'
import { loadBotGame, clearBotGame } from '../utils/game-storage.js'
import { createHaptics } from '../utils/haptics.js'

const LEVELS = ['easy', 'medium', 'hard']
const LEVEL_KEYS = {
  easy: 'botSetup.levelEasy',
  medium: 'botSetup.levelMedium',
  hard: 'botSetup.levelHard',
}

const COLOR_OPTS = ['w', 'r', 'b']
const COLOR_KEYS = {
  w: 'botSetup.colorWhite',
  r: 'botSetup.colorRandom',
  b: 'botSetup.colorBlack',
}

Page({
  onInit() {
    this._settings = loadSettings()
    this._lang = this._settings.language
    this._vibration = this._settings.vibration
    this._savedGame = loadBotGame()
    this._selectedLevel = 'medium'
    this._selectedColor = 'r'
    this._haptics = createHaptics()
    this._levelBtns = []
    this._colorBtns = []
  },

  build() {
    const L = getRuntimeLayout()
    this._layout = L
    const B = L.botSetup
    const lang = this._lang
    const hasSaved = !!this._savedGame
    const yOff = hasSaved ? 0 : -20

    // Dark AMOLED background
    createWidget(widget.FILL_RECT, {
      x: 0,
      y: 0,
      w: L.width,
      h: L.height,
      color: COLORS.HUD_BG,
    })

    // Header title (strictly below status bar)
    createWidget(widget.TEXT, {
      x: L.hudSafeX,
      y: B.titleY,
      w: L.hudSafeW,
      h: 28,
      text: t(lang, 'botSetup.title'),
      text_size: 22,
      color: COLORS.TEXT_PRIMARY,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    // Resume saved game CTA (if an unfinished offline game exists)
    if (hasSaved) {
      const levelLabel = t(lang, LEVEL_KEYS[this._savedGame.l] || 'botSetup.levelMedium')
      createWidget(widget.BUTTON, {
        x: B.continueBtn.x,
        y: B.continueBtn.y,
        w: B.continueBtn.w,
        h: B.continueBtn.h,
        radius: B.continueBtn.radius,
        normal_color: COLORS.ACCENT_GREEN,
        press_color: COLORS.ACCENT_GREEN_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 18,
        text: t(lang, 'botSetup.continueBtn', {
          level: levelLabel,
          move: this._savedGame.fullMove,
        }),
        click_func: () => {
          this._resumeSavedGame()
        },
      })
    }

    // Difficulty label + 3 buttons
    createWidget(widget.TEXT, {
      x: B.continueBtn.x + 2,
      y: B.levelLabelY + yOff,
      w: B.continueBtn.w - 4,
      h: 18,
      text: t(lang, 'botSetup.levelLabel'),
      text_size: 13,
      color: COLORS.TEXT_MUTED,
      align_h: align.LEFT,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    for (let i = 0; i < LEVELS.length; i++) {
      const lvl = LEVELS[i]
      const x = B.rowStartX + i * B.rowStep
      const y = B.levelRowY + yOff
      const active = lvl === this._selectedLevel
      const btn = createWidget(widget.BUTTON, {
        x,
        y,
        w: B.rowBtnW,
        h: B.rowBtnH,
        radius: B.rowRadius,
        normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
        press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 17,
        text: t(lang, LEVEL_KEYS[lvl]),
        click_func: () => {
          if (this._selectedLevel === lvl) return
          this._selectedLevel = lvl
          this._haptics.trigger(false, this._vibration)
          this._refreshSelectors(yOff)
        },
      })
      this._levelBtns.push({ lvl, btn, x, y })
    }

    // Color label + 3 buttons
    createWidget(widget.TEXT, {
      x: B.continueBtn.x + 2,
      y: B.colorLabelY + yOff,
      w: B.continueBtn.w - 4,
      h: 18,
      text: t(lang, 'botSetup.colorLabel'),
      text_size: 13,
      color: COLORS.TEXT_MUTED,
      align_h: align.LEFT,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    for (let i = 0; i < COLOR_OPTS.length; i++) {
      const col = COLOR_OPTS[i]
      const x = B.rowStartX + i * B.rowStep
      const y = B.colorRowY + yOff
      const active = col === this._selectedColor
      const btn = createWidget(widget.BUTTON, {
        x,
        y,
        w: B.rowBtnW,
        h: B.rowBtnH,
        radius: B.rowRadius,
        normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
        press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 17,
        text: t(lang, COLOR_KEYS[col]),
        click_func: () => {
          if (this._selectedColor === col) return
          this._selectedColor = col
          this._haptics.trigger(false, this._vibration)
          this._refreshSelectors(yOff)
        },
      })
      this._colorBtns.push({ col, btn, x, y })
    }

    // Start new game CTA
    createWidget(widget.BUTTON, {
      x: B.startBtn.x,
      y: B.startBtn.y + yOff,
      w: B.startBtn.w,
      h: B.startBtn.h,
      radius: B.startBtn.radius,
      normal_color: hasSaved ? COLORS.ACCENT_BLUE : COLORS.ACCENT_GREEN,
      press_color: COLORS.ACCENT_GREEN_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 19,
      text: t(lang, 'botSetup.startBtn'),
      click_func: () => {
        this._startNewGame()
      },
    })

    // Back button
    createWidget(widget.BUTTON, {
      x: B.backBtn.x,
      y: B.backBtn.y + yOff,
      w: B.backBtn.w,
      h: B.backBtn.h,
      radius: B.backBtn.radius,
      normal_color: COLORS.HUD_CARD,
      press_color: COLORS.HUD_CARD_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 18,
      text: t(lang, 'botSetup.backBtn'),
      click_func: () => {
        back()
      },
    })

    this._bindKeys()
  },

  _refreshSelectors() {
    const B = this._layout.botSetup
    for (let i = 0; i < this._levelBtns.length; i++) {
      const item = this._levelBtns[i]
      const active = item.lvl === this._selectedLevel
      item.btn.setProperty(prop.MORE, {
        x: item.x,
        y: item.y,
        w: B.rowBtnW,
        h: B.rowBtnH,
        radius: B.rowRadius,
        normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
        press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
        text: t(this._lang, LEVEL_KEYS[item.lvl]),
      })
    }
    for (let i = 0; i < this._colorBtns.length; i++) {
      const item = this._colorBtns[i]
      const active = item.col === this._selectedColor
      item.btn.setProperty(prop.MORE, {
        x: item.x,
        y: item.y,
        w: B.rowBtnW,
        h: B.rowBtnH,
        radius: B.rowRadius,
        normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
        press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
        text: t(this._lang, COLOR_KEYS[item.col]),
      })
    }
  },

  _resumeSavedGame() {
    push({
      url: 'page/game',
      params: JSON.stringify({ mode: 'bot', resume: true }),
    })
  },

  _startNewGame() {
    clearBotGame()
    const resolvedColor =
      this._selectedColor === 'r'
        ? Math.random() < 0.5
          ? 'w'
          : 'b'
        : this._selectedColor
    push({
      url: 'page/game',
      params: JSON.stringify({
        mode: 'bot',
        level: this._selectedLevel,
        color: resolvedColor,
      }),
    })
  },

  _bindKeys() {
    try {
      onKey({
        callback: (key, keyEvent) => {
          if (keyEvent !== KEY_EVENT_CLICK) return false
          if (key === KEY_BACK || key === KEY_DOWN || key === KEY_SHORTCUT) {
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

  onDestroy() {
    try {
      offKey()
    } catch (e) {
      // Ignore
    }
    if (this._haptics) {
      this._haptics.destroy()
      this._haptics = null
    }
    this._levelBtns = []
    this._colorBtns = []
  },
})
