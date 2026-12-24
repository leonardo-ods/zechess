/**
 * Settings Screen — Amazfit Bip 6 / square Zepp OS watches.
 *
 * Single-screen layout strictly below the 64 px status bar and inside safe area:
 *   - Vibration toggle (ON / OFF)
 *   - Correspondence move confirmation toggle (ON / OFF, default ON)
 *   - Language selector (English / Português) side-by-side
 *   - Back button + physical back key
 */

import { createWidget, widget, align, text_style, prop } from '@zos/ui'
import { back } from '@zos/router'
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
import {
  loadSettings,
  setLanguage,
  setVibration,
  setConfirmCorrMove,
} from '../utils/settings.js'
import { createHaptics } from '../utils/haptics.js'

Page({
  onInit() {
    this._settings = loadSettings()
    this._haptics = createHaptics()
  },

  build() {
    const L = getRuntimeLayout()
    this._layout = L
    const S = L.settings
    const lang = this._settings.language

    // Full-screen dark AMOLED background
    createWidget(widget.FILL_RECT, {
      x: 0,
      y: 0,
      w: L.width,
      h: L.height,
      color: COLORS.HUD_BG,
    })

    // Header (strictly below system status bar)
    this._titleText = createWidget(widget.TEXT, {
      x: L.hudSafeX,
      y: S.titleY,
      w: L.hudSafeW,
      h: 28,
      text: t(lang, 'settings.title'),
      text_size: 22,
      color: COLORS.TEXT_PRIMARY,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    // Section 1: Vibration
    this._vibLabel = createWidget(widget.TEXT, {
      x: L.hudSafeX,
      y: S.vibLabelY,
      w: L.hudSafeW,
      h: 18,
      text: t(lang, 'settings.vibrationLabel'),
      text_size: 13,
      color: COLORS.TEXT_MUTED,
      align_h: align.LEFT,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    this._vibBtn = createWidget(widget.BUTTON, {
      x: S.vibBtn.x,
      y: S.vibBtn.y,
      w: S.vibBtn.w,
      h: S.vibBtn.h,
      radius: S.vibBtn.radius,
      normal_color: this._settings.vibration ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
      press_color: this._settings.vibration ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 18,
      text: t(
        lang,
        this._settings.vibration ? 'settings.vibrationOn' : 'settings.vibrationOff'
      ),
      click_func: () => {
        const nextEnabled = !this._settings.vibration
        this._settings = setVibration(nextEnabled)
        this._refreshUI()
        if (this._settings.vibration) {
          this._haptics.trigger(false, true)
        }
      },
    })

    // Section 2: Correspondence move confirmation
    this._corrLabel = createWidget(widget.TEXT, {
      x: L.hudSafeX,
      y: S.corrLabelY,
      w: L.hudSafeW,
      h: 18,
      text: t(lang, 'settings.confirmCorrLabel'),
      text_size: 13,
      color: COLORS.TEXT_MUTED,
      align_h: align.LEFT,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    this._corrBtn = createWidget(widget.BUTTON, {
      x: S.corrBtn.x,
      y: S.corrBtn.y,
      w: S.corrBtn.w,
      h: S.corrBtn.h,
      radius: S.corrBtn.radius,
      normal_color: this._settings.confirmCorrMove ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
      press_color: this._settings.confirmCorrMove
        ? COLORS.ACCENT_GREEN_PRESS
        : COLORS.HUD_CARD_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 17,
      text: t(
        lang,
        this._settings.confirmCorrMove ? 'settings.confirmCorrOn' : 'settings.confirmCorrOff'
      ),
      click_func: () => {
        const nextEnabled = !this._settings.confirmCorrMove
        this._settings = setConfirmCorrMove(nextEnabled)
        this._refreshUI()
        this._haptics.trigger(false, this._settings.vibration)
      },
    })

    // Section 3: Language (side-by-side)
    this._langLabel = createWidget(widget.TEXT, {
      x: L.hudSafeX,
      y: S.langLabelY,
      w: L.hudSafeW,
      h: 18,
      text: t(lang, 'settings.languageLabel'),
      text_size: 13,
      color: COLORS.TEXT_MUTED,
      align_h: align.LEFT,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    this._enBtn = createWidget(widget.BUTTON, {
      x: S.enBtn.x,
      y: S.enBtn.y,
      w: S.enBtn.w,
      h: S.enBtn.h,
      radius: S.enBtn.radius,
      normal_color: lang === 'en' ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
      press_color: lang === 'en' ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 17,
      text: t(lang, 'settings.langEn'),
      click_func: () => {
        if (this._settings.language === 'en') return
        this._settings = setLanguage('en')
        this._refreshUI()
        this._haptics.trigger(false, this._settings.vibration)
      },
    })

    this._ptBtn = createWidget(widget.BUTTON, {
      x: S.ptBtn.x,
      y: S.ptBtn.y,
      w: S.ptBtn.w,
      h: S.ptBtn.h,
      radius: S.ptBtn.radius,
      normal_color: lang === 'pt' ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
      press_color: lang === 'pt' ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 17,
      text: t(lang, 'settings.langPt'),
      click_func: () => {
        if (this._settings.language === 'pt') return
        this._settings = setLanguage('pt')
        this._refreshUI()
        this._haptics.trigger(false, this._settings.vibration)
      },
    })

    // Touch-friendly Back button
    this._backBtn = createWidget(widget.BUTTON, {
      x: S.backBtn.x,
      y: S.backBtn.y,
      w: S.backBtn.w,
      h: S.backBtn.h,
      radius: S.backBtn.radius,
      normal_color: COLORS.HUD_CARD,
      press_color: COLORS.HUD_CARD_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 19,
      text: t(lang, 'settings.backBtn'),
      click_func: () => {
        back()
      },
    })

    this._bindKeys()
  },

  _refreshUI() {
    const S = this._layout.settings
    const lang = this._settings.language
    const vibOn = this._settings.vibration
    const corrOn = this._settings.confirmCorrMove

    this._titleText.setProperty(prop.TEXT, t(lang, 'settings.title'))
    this._vibLabel.setProperty(prop.TEXT, t(lang, 'settings.vibrationLabel'))
    this._corrLabel.setProperty(prop.TEXT, t(lang, 'settings.confirmCorrLabel'))
    this._langLabel.setProperty(prop.TEXT, t(lang, 'settings.languageLabel'))

    this._vibBtn.setProperty(prop.MORE, {
      x: S.vibBtn.x,
      y: S.vibBtn.y,
      w: S.vibBtn.w,
      h: S.vibBtn.h,
      radius: S.vibBtn.radius,
      normal_color: vibOn ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
      press_color: vibOn ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
      text: t(lang, vibOn ? 'settings.vibrationOn' : 'settings.vibrationOff'),
    })

    this._corrBtn.setProperty(prop.MORE, {
      x: S.corrBtn.x,
      y: S.corrBtn.y,
      w: S.corrBtn.w,
      h: S.corrBtn.h,
      radius: S.corrBtn.radius,
      normal_color: corrOn ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
      press_color: corrOn ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
      text: t(lang, corrOn ? 'settings.confirmCorrOn' : 'settings.confirmCorrOff'),
    })

    this._enBtn.setProperty(prop.MORE, {
      x: S.enBtn.x,
      y: S.enBtn.y,
      w: S.enBtn.w,
      h: S.enBtn.h,
      radius: S.enBtn.radius,
      normal_color: lang === 'en' ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
      press_color: lang === 'en' ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
      text: t(lang, 'settings.langEn'),
    })

    this._ptBtn.setProperty(prop.MORE, {
      x: S.ptBtn.x,
      y: S.ptBtn.y,
      w: S.ptBtn.w,
      h: S.ptBtn.h,
      radius: S.ptBtn.radius,
      normal_color: lang === 'pt' ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
      press_color: lang === 'pt' ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
      text: t(lang, 'settings.langPt'),
    })

    this._backBtn.setProperty(prop.MORE, {
      x: S.backBtn.x,
      y: S.backBtn.y,
      w: S.backBtn.w,
      h: S.backBtn.h,
      radius: S.backBtn.radius,
      normal_color: COLORS.HUD_CARD,
      press_color: COLORS.HUD_CARD_PRESS,
      text: t(lang, 'settings.backBtn'),
    })
  },

  _bindKeys() {
    try {
      onKey({
        callback: (key, keyEvent) => {
          console.log('[chess-settings-key] key=' + key + ' event=' + keyEvent)
          if (keyEvent !== KEY_EVENT_CLICK) return false
          if (key === KEY_BACK || key === KEY_DOWN || key === KEY_SHORTCUT) {
            back()
            return true
          }
          return false
        },
      })
    } catch (e) {
      console.log('[chess-settings-key] onKey unavailable:', e)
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
  },
})
