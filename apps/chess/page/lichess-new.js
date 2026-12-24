/**
 * Lichess New Game Screen — square Zepp OS watches.
 *
 * Supports:
 * - kind === 'ai': Stockfish levels 1–8 (2x4 grid), color (W/R/B), Start
 * - kind === 'corr': Correspondence days (1/2/3/5/7), color, Casual/Rated, Seek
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
import { BasePage } from '@zeppos/zml/base-page'

import { COLORS } from '../shared/constants.js'
import { t } from '../lib/i18n.js'
import { getRuntimeLayout } from '../utils/device-layout.js'
import { loadSettings } from '../utils/settings.js'
import { createHaptics } from '../utils/haptics.js'
import { createAiGame, createCorrSeek } from '../utils/lichess-bridge.js'

const CORR_DAYS = [1, 2, 3, 5, 7]
const COLOR_OPTS = ['w', 'r', 'b']
const COLOR_KEYS = {
  w: 'botSetup.colorWhite',
  r: 'botSetup.colorRandom',
  b: 'botSetup.colorBlack',
}

Page(
  BasePage({
    onInit(params) {
      let parsed = {}
      if (params) {
        try {
          parsed = typeof params === 'string' ? JSON.parse(params) : params || {}
        } catch (e) {
          parsed = {}
        }
      }
      this._kind = parsed.kind === 'corr' ? 'corr' : 'ai'
      this._settings = loadSettings()
      this._lang = this._settings.language
      this._vibration = this._settings.vibration
      this._haptics = createHaptics()
      this._level = 4
      this._days = 3
      this._color = 'r'
      this._rated = false
      this._busy = false
      this._destroyed = false
      this._returnTimer = null

      this._levelBtns = []
      this._daysBtns = []
      this._colorBtns = []
      this._ratedBtns = []
      this._startBtn = null
      this._statusLabel = null
    },

    build() {
      const L = getRuntimeLayout()
      this._layout = L
      const N = L.lichessNew

      createWidget(widget.FILL_RECT, {
        x: 0,
        y: 0,
        w: L.width,
        h: L.height,
        color: COLORS.HUD_BG,
      })

      createWidget(widget.TEXT, {
        x: L.hudSafeX,
        y: N.titleY,
        w: L.hudSafeW,
        h: 28,
        text: t(this._lang, this._kind === 'corr' ? 'lichessNew.corrTitle' : 'lichessNew.aiTitle'),
        text_size: 21,
        color: COLORS.TEXT_PRIMARY,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })

      if (this._kind === 'corr') {
        this._buildCorr(L, N.corr)
      } else {
        this._buildAi(L, N.ai)
      }

      this._bindKeys()
    },

    _buildAi(L, A) {
      const lang = this._lang

      createWidget(widget.TEXT, {
        x: L.cardX + 2,
        y: A.levelLabelY,
        w: L.cardW - 4,
        h: 18,
        text: t(lang, 'lichessNew.levelLabel'),
        text_size: 13,
        color: COLORS.TEXT_MUTED,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })

      for (let lvl = 1; lvl <= 8; lvl++) {
        const row = lvl <= 4 ? 0 : 1
        const col = (lvl - 1) % 4
        const x = A.levelStartX + col * A.levelStep
        const y = row === 0 ? A.levelRow1Y : A.levelRow2Y
        const active = lvl === this._level
        const btn = createWidget(widget.BUTTON, {
          x,
          y,
          w: A.levelBtnW,
          h: A.levelBtnH,
          radius: 11,
          normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
          press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
          color: COLORS.TEXT_PRIMARY,
          text_size: 18,
          text: String(lvl),
          click_func: () => {
            if (this._busy || this._level === lvl) return
            this._level = lvl
            this._haptics.trigger(false, this._vibration)
            this._refreshAi()
          },
        })
        this._levelBtns.push({ lvl, btn, x, y })
      }

      this._buildColorRow(L, A.colorLabelY, A.colorRowY, A.colorStartX, A.colorStep, A.colorBtnW, A.colorBtnH)

      this._startBtn = createWidget(widget.BUTTON, {
        x: A.startBtn.x,
        y: A.startBtn.y,
        w: A.startBtn.w,
        h: A.startBtn.h,
        radius: A.startBtn.radius,
        normal_color: COLORS.ACCENT_GREEN,
        press_color: COLORS.ACCENT_GREEN_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 19,
        text: t(lang, 'lichessNew.startBtn'),
        click_func: () => {
          this._submitAi()
        },
      })

      createWidget(widget.BUTTON, {
        x: A.backBtn.x,
        y: A.backBtn.y,
        w: A.backBtn.w,
        h: A.backBtn.h,
        radius: A.backBtn.radius,
        normal_color: COLORS.HUD_CARD,
        press_color: COLORS.HUD_CARD_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 17,
        text: t(lang, 'lichess.backBtn'),
        click_func: () => {
          back()
        },
      })
    },

    _buildCorr(L, C) {
      const lang = this._lang

      createWidget(widget.TEXT, {
        x: L.cardX + 2,
        y: C.daysLabelY,
        w: L.cardW - 4,
        h: 18,
        text: t(lang, 'lichessNew.daysLabel'),
        text_size: 13,
        color: COLORS.TEXT_MUTED,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })

      for (let i = 0; i < CORR_DAYS.length; i++) {
        const d = CORR_DAYS[i]
        const x = C.daysStartX + i * C.daysStep
        const active = d === this._days
        const btn = createWidget(widget.BUTTON, {
          x,
          y: C.daysRowY,
          w: C.daysBtnW,
          h: C.daysBtnH,
          radius: 11,
          normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
          press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
          color: COLORS.TEXT_PRIMARY,
          text_size: 16,
          text: d + 'd',
          click_func: () => {
            if (this._busy || this._days === d) return
            this._days = d
            this._haptics.trigger(false, this._vibration)
            this._refreshCorr()
          },
        })
        this._daysBtns.push({ d, btn, x, y: C.daysRowY })
      }

      this._buildColorRow(L, C.colorLabelY, C.colorRowY, C.colorStartX, C.colorStep, C.colorBtnW, C.colorBtnH)

      createWidget(widget.TEXT, {
        x: L.cardX + 2,
        y: C.ratedLabelY,
        w: L.cardW - 4,
        h: 18,
        text: t(lang, 'lichessNew.ratedLabel'),
        text_size: 13,
        color: COLORS.TEXT_MUTED,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })

      const opts = [
        { rated: false, key: 'lichessNew.modeCasual' },
        { rated: true, key: 'lichessNew.modeRated' },
      ]
      for (let i = 0; i < opts.length; i++) {
        const opt = opts[i]
        const x = C.ratedStartX + i * C.ratedStep
        const active = opt.rated === this._rated
        const btn = createWidget(widget.BUTTON, {
          x,
          y: C.ratedRowY,
          w: C.ratedBtnW,
          h: C.ratedBtnH,
          radius: 11,
          normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
          press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
          color: COLORS.TEXT_PRIMARY,
          text_size: 16,
          text: t(lang, opt.key),
          click_func: () => {
            if (this._busy || this._rated === opt.rated) return
            this._rated = opt.rated
            this._haptics.trigger(false, this._vibration)
            this._refreshCorr()
          },
        })
        this._ratedBtns.push({ rated: opt.rated, key: opt.key, btn, x, y: C.ratedRowY })
      }

      this._startBtn = createWidget(widget.BUTTON, {
        x: C.startBtn.x,
        y: C.startBtn.y,
        w: C.startBtn.w,
        h: C.startBtn.h,
        radius: C.startBtn.radius,
        normal_color: COLORS.ACCENT_GREEN,
        press_color: COLORS.ACCENT_GREEN_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 18,
        text: t(lang, 'lichessNew.seekBtn'),
        click_func: () => {
          this._submitCorr()
        },
      })

      createWidget(widget.BUTTON, {
        x: C.backBtn.x,
        y: C.backBtn.y,
        w: C.backBtn.w,
        h: C.backBtn.h,
        radius: C.backBtn.radius,
        normal_color: COLORS.HUD_CARD,
        press_color: COLORS.HUD_CARD_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 16,
        text: t(lang, 'lichess.backBtn'),
        click_func: () => {
          back()
        },
      })
    },

    _buildColorRow(L, labelY, rowY, startX, step, btnW, btnH) {
      createWidget(widget.TEXT, {
        x: L.cardX + 2,
        y: labelY,
        w: L.cardW - 4,
        h: 18,
        text: t(this._lang, 'botSetup.colorLabel'),
        text_size: 13,
        color: COLORS.TEXT_MUTED,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })

      for (let i = 0; i < COLOR_OPTS.length; i++) {
        const col = COLOR_OPTS[i]
        const x = startX + i * step
        const active = col === this._color
        const btn = createWidget(widget.BUTTON, {
          x,
          y: rowY,
          w: btnW,
          h: btnH,
          radius: 11,
          normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
          press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
          color: COLORS.TEXT_PRIMARY,
          text_size: 16,
          text: t(this._lang, COLOR_KEYS[col]),
          click_func: () => {
            if (this._busy || this._color === col) return
            this._color = col
            this._haptics.trigger(false, this._vibration)
            if (this._kind === 'corr') this._refreshCorr()
            else this._refreshAi()
          },
        })
        this._colorBtns.push({ col, btn, x, y: rowY, w: btnW, h: btnH })
      }
    },

    _refreshAi() {
      const A = this._layout.lichessNew.ai
      for (let i = 0; i < this._levelBtns.length; i++) {
        const item = this._levelBtns[i]
        const active = item.lvl === this._level
        item.btn.setProperty(prop.MORE, {
          x: item.x,
          y: item.y,
          w: A.levelBtnW,
          h: A.levelBtnH,
          radius: 11,
          normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
          press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
          text: String(item.lvl),
        })
      }
      this._refreshColors()
    },

    _refreshCorr() {
      const C = this._layout.lichessNew.corr
      for (let i = 0; i < this._daysBtns.length; i++) {
        const item = this._daysBtns[i]
        const active = item.d === this._days
        item.btn.setProperty(prop.MORE, {
          x: item.x,
          y: item.y,
          w: C.daysBtnW,
          h: C.daysBtnH,
          radius: 11,
          normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
          press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
          text: item.d + 'd',
        })
      }
      for (let i = 0; i < this._ratedBtns.length; i++) {
        const item = this._ratedBtns[i]
        const active = item.rated === this._rated
        item.btn.setProperty(prop.MORE, {
          x: item.x,
          y: item.y,
          w: C.ratedBtnW,
          h: C.ratedBtnH,
          radius: 11,
          normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
          press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
          text: t(this._lang, item.key),
        })
      }
      this._refreshColors()
    },

    _refreshColors() {
      for (let i = 0; i < this._colorBtns.length; i++) {
        const item = this._colorBtns[i]
        const active = item.col === this._color
        item.btn.setProperty(prop.MORE, {
          x: item.x,
          y: item.y,
          w: item.w,
          h: item.h,
          radius: 11,
          normal_color: active ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
          press_color: active ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
          text: t(this._lang, COLOR_KEYS[item.col]),
        })
      }
    },

    _setStartBtn(text, color) {
      const box = this._kind === 'corr' ? this._layout.lichessNew.corr.startBtn : this._layout.lichessNew.ai.startBtn
      this._startBtn.setProperty(prop.MORE, {
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        radius: box.radius,
        normal_color: color,
        press_color: COLORS.HUD_CARD_PRESS,
        text,
      })
    },

    _errorLabel(code) {
      if (code === 'RATE_LIMITED') return t(this._lang, 'lichess.rateLimitMsg').split('\n')[0]
      if (code === 'BLE_OFFLINE') return t(this._lang, 'lichess.offlineMsg').split('\n')[0]
      return t(this._lang, 'game.networkErr')
    },

    _submitAi() {
      if (this._busy || this._destroyed) return
      this._busy = true
      this._setStartBtn(t(this._lang, 'lichessNew.creating'), COLORS.HUD_CARD)

      createAiGame(this, {
        level: this._level,
        color: this._color,
      }).then((res) => {
        this._busy = false
        if (this._destroyed) return
        if (!res.ok || !res.game || !res.game.id) {
          this._setStartBtn(this._errorLabel(res.code), COLORS.ACCENT_RED)
          return
        }
        push({
          url: 'page/game',
          params: JSON.stringify({ mode: 'lichess', game: res.game }),
        })
      })
    },

    _submitCorr() {
      if (this._busy || this._destroyed) return
      this._busy = true
      this._setStartBtn(t(this._lang, 'lichessNew.creating'), COLORS.HUD_CARD)

      createCorrSeek(this, {
        days: this._days,
        color: this._color,
        rated: this._rated,
      }).then((res) => {
        this._busy = false
        if (this._destroyed) return
        if (!res.ok) {
          this._setStartBtn(this._errorLabel(res.code), COLORS.ACCENT_RED)
          return
        }
        this._setStartBtn(t(this._lang, 'lichessNew.seekCreated'), COLORS.ACCENT_BLUE)
        this._returnTimer = setTimeout(() => {
          this._returnTimer = null
          if (!this._destroyed) back()
        }, 1200)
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
      this._destroyed = true
      if (this._returnTimer !== null) {
        clearTimeout(this._returnTimer)
        this._returnTimer = null
      }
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
      this._daysBtns = []
      this._colorBtns = []
      this._ratedBtns = []
    },
  })
)
