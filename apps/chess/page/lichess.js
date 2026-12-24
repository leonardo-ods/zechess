/**
 * Lichess Menu Screen — square Zepp OS watches.
 *
 * Shows:
 * - Connecting state while fetching active games via phone Side Service
 * - Setup/error state with clear guidance if unlinked, offline, or rate-limited
 * - Connected view with @username, Stockfish / Correspondence shortcuts,
 *   Refresh button, and scrollable Active Games list (your turn first).
 */

import { createWidget, deleteWidget, widget, align, text_style } from '@zos/ui'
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
import { formatGameRowLabel } from '../lib/lichess-watch.js'
import { getRuntimeLayout } from '../utils/device-layout.js'
import { loadSettings } from '../utils/settings.js'
import { fetchPlaying } from '../utils/lichess-bridge.js'

Page(
  BasePage({
    onInit() {
      this._settings = loadSettings()
      this._lang = this._settings.language
      this._viewWidgets = []
      this._bgWidget = null
      this._loading = false
      this._destroyed = false
      this._games = []
      this._username = ''
    },

    build() {
      this._layout = getRuntimeLayout()
      this._bindKeys()
      this._renderStatusScreen(
        t(this._lang, 'lichess.title'),
        t(this._lang, 'lichess.loading'),
        false
      )
      this._loadGames()
    },

    _clearView() {
      for (let i = 0; i < this._viewWidgets.length; i++) {
        try {
          deleteWidget(this._viewWidgets[i])
        } catch (e) {
          // Ignore
        }
      }
      this._viewWidgets = []
    },

    _ensureBg(totalH) {
      const L = this._layout
      const h = Math.max(L.height, totalH)
      if (this._bgWidget) {
        try {
          deleteWidget(this._bgWidget)
        } catch (e) {
          // Ignore
        }
      }
      this._bgWidget = createWidget(widget.FILL_RECT, {
        x: 0,
        y: 0,
        w: L.width,
        h,
        color: COLORS.HUD_BG,
      })
    },

    _loadGames() {
      if (this._loading || this._destroyed) return
      this._loading = true
      fetchPlaying(this, 12).then((res) => {
        this._loading = false
        if (this._destroyed) return
        if (!res.ok) {
          this._renderError(res.code)
          return
        }
        this._username = res.username || ''
        this._games = Array.isArray(res.games) ? res.games : []
        this._renderConnected()
      })
    },

    _renderStatusScreen(titleText, bodyText, showActions) {
      const L = this._layout
      const M = L.lichessMenu
      const lang = this._lang

      this._clearView()
      this._ensureBg(L.height)

      const title = createWidget(widget.TEXT, {
        x: L.hudSafeX,
        y: M.titleY,
        w: L.hudSafeW,
        h: 28,
        text: titleText,
        text_size: 22,
        color: COLORS.TEXT_PRIMARY,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })
      const msg = createWidget(widget.TEXT, {
        x: M.msgBox.x,
        y: M.msgBox.y,
        w: M.msgBox.w,
        h: M.msgBox.h,
        text: bodyText,
        text_size: 17,
        color: COLORS.TEXT_MUTED,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.WRAP,
      })
      this._viewWidgets.push(title, msg)

      if (showActions) {
        const retryBtn = createWidget(widget.BUTTON, {
          x: M.retryBtn.x,
          y: M.retryBtn.y,
          w: M.retryBtn.w,
          h: M.retryBtn.h,
          radius: M.retryBtn.radius,
          normal_color: COLORS.ACCENT_GREEN,
          press_color: COLORS.ACCENT_GREEN_PRESS,
          color: COLORS.TEXT_PRIMARY,
          text_size: 18,
          text: t(lang, 'lichess.retryBtn'),
          click_func: () => {
            this._renderStatusScreen(
              t(lang, 'lichess.title'),
              t(lang, 'lichess.loading'),
              false
            )
            this._loadGames()
          },
        })
        const backBtn = createWidget(widget.BUTTON, {
          x: M.backBtn.x,
          y: M.backBtn.y,
          w: M.backBtn.w,
          h: M.backBtn.h,
          radius: M.backBtn.radius,
          normal_color: COLORS.HUD_CARD,
          press_color: COLORS.HUD_CARD_PRESS,
          color: COLORS.TEXT_PRIMARY,
          text_size: 18,
          text: t(lang, 'lichess.backBtn'),
          click_func: () => {
            back()
          },
        })
        this._viewWidgets.push(retryBtn, backBtn)
      }
    },

    _renderError(code) {
      const lang = this._lang
      let title = t(lang, 'lichess.title')
      let msgKey = 'lichess.errorMsg'
      if (code === 'NO_TOKEN') {
        title = t(lang, 'lichess.unlinkedTitle')
        msgKey = 'lichess.unlinkedMsg'
      } else if (code === 'BLE_OFFLINE') {
        msgKey = 'lichess.offlineMsg'
      } else if (code === 'UNAUTHORIZED') {
        msgKey = 'lichess.unauthorizedMsg'
      } else if (code === 'RATE_LIMITED') {
        msgKey = 'lichess.rateLimitMsg'
      }
      this._renderStatusScreen(title, t(lang, msgKey), true)
    },

    _renderConnected() {
      const L = this._layout
      const M = L.lichessMenu
      const lang = this._lang
      const games = this._games
      const rows = Math.max(1, games.length)
      const listEndY = M.listStartY + rows * (M.rowH + M.rowGap) - M.rowGap
      const totalH = Math.max(L.height, listEndY + 24 + L.home.footerBottomPad)

      this._clearView()
      this._ensureBg(totalH)

      const title = createWidget(widget.TEXT, {
        x: L.hudSafeX,
        y: M.titleY,
        w: L.hudSafeW,
        h: 28,
        text: t(lang, 'lichess.title'),
        text_size: 22,
        color: COLORS.TEXT_PRIMARY,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })

      const subtitle = createWidget(widget.TEXT, {
        x: L.hudSafeX,
        y: M.subtitleY,
        w: L.hudSafeW,
        h: 20,
        text: this._username ? '@' + this._username : 'Lichess',
        text_size: 14,
        color: COLORS.TEXT_MUTED,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.ELLIPSIS,
      })

      const newAiBtn = createWidget(widget.BUTTON, {
        x: M.newAiBtn.x,
        y: M.newAiBtn.y,
        w: M.newAiBtn.w,
        h: M.newAiBtn.h,
        radius: M.newAiBtn.radius,
        normal_color: COLORS.ACCENT_BLUE,
        press_color: COLORS.HUD_CARD_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 17,
        text: t(lang, 'lichess.newAiBtn'),
        click_func: () => {
          push({ url: 'page/lichess-new', params: JSON.stringify({ kind: 'ai' }) })
        },
      })

      const newCorrBtn = createWidget(widget.BUTTON, {
        x: M.newCorrBtn.x,
        y: M.newCorrBtn.y,
        w: M.newCorrBtn.w,
        h: M.newCorrBtn.h,
        radius: M.newCorrBtn.radius,
        normal_color: COLORS.ACCENT_GREEN,
        press_color: COLORS.ACCENT_GREEN_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 17,
        text: t(lang, 'lichess.newCorrBtn'),
        click_func: () => {
          push({ url: 'page/lichess-new', params: JSON.stringify({ kind: 'corr' }) })
        },
      })

      const heading = createWidget(widget.TEXT, {
        x: M.headingX,
        y: M.headingY,
        w: M.headingW,
        h: 32,
        text: t(lang, 'lichess.activeHeading', { count: games.length }),
        text_size: 14,
        color: COLORS.TEXT_MUTED,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })

      const refreshBtn = createWidget(widget.BUTTON, {
        x: M.refreshBtn.x,
        y: M.refreshBtn.y,
        w: M.refreshBtn.w,
        h: M.refreshBtn.h,
        radius: M.refreshBtn.radius,
        normal_color: COLORS.HUD_CARD,
        press_color: COLORS.HUD_CARD_PRESS,
        color: COLORS.TEXT_PRIMARY,
        text_size: 14,
        text: t(lang, 'lichess.refreshBtn'),
        click_func: () => {
          this._renderStatusScreen(
            t(lang, 'lichess.title'),
            t(lang, 'lichess.loading'),
            false
          )
          this._loadGames()
        },
      })

      this._viewWidgets.push(title, subtitle, newAiBtn, newCorrBtn, heading, refreshBtn)

      if (games.length === 0) {
        const empty = createWidget(widget.TEXT, {
          x: L.cardX,
          y: M.listStartY,
          w: L.cardW,
          h: M.rowH,
          text: t(lang, 'lichess.noGames'),
          text_size: 16,
          color: COLORS.TEXT_MUTED,
          align_h: align.CENTER_H,
          align_v: align.CENTER_V,
          text_style: text_style.WRAP,
        })
        this._viewWidgets.push(empty)
        return
      }

      for (let i = 0; i < games.length; i++) {
        const g = games[i]
        const myTurn = g.t === 1
        const y = M.listStartY + i * (M.rowH + M.rowGap)
        const btn = createWidget(widget.BUTTON, {
          x: L.cardX,
          y,
          w: L.cardW,
          h: M.rowH,
          radius: 12,
          normal_color: myTurn ? COLORS.ACCENT_GREEN : COLORS.HUD_CARD,
          press_color: myTurn ? COLORS.ACCENT_GREEN_PRESS : COLORS.HUD_CARD_PRESS,
          color: COLORS.TEXT_PRIMARY,
          text_size: 17,
          text: formatGameRowLabel(g, lang),
          click_func: () => {
            push({
              url: 'page/game',
              params: JSON.stringify({ mode: 'lichess', game: g }),
            })
          },
        })
        this._viewWidgets.push(btn)
      }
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
      this._clearView()
      this._bgWidget = null
      try {
        offKey()
      } catch (e) {
        // Ignore
      }
    },
  })
)
