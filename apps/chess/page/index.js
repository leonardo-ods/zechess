/**
 * Home Hub Screen — Amazfit Bip 6 / square Zepp OS watches.
 *
 * Clean, non-scrolling entry point:
 * - Puzzles (shows total solved count)
 * - Play vs Bot (shows resume indicator when an unfinished game is saved)
 * - Lichess (optional Stockfish & Correspondence via Zepp phone app)
 * - Settings
 */

import { createWidget, widget, align, text_style } from '@zos/ui'
import { push } from '@zos/router'
import { APP_VERSION_SHORT, COLORS } from '../shared/constants.js'
import { t } from '../lib/i18n.js'
import { getRuntimeLayout } from '../utils/device-layout.js'
import { loadSettings } from '../utils/settings.js'
import { loadProgress, getTotalProgress } from '../utils/storage.js'
import { loadBotGame } from '../utils/game-storage.js'
import { sampleMemoryStats, formatMemorySummary } from '../utils/perf-monitor.js'

Page({
  onInit() {
    this._progress = loadProgress()
    this._settings = loadSettings()
    this._savedBotGame = loadBotGame()
  },

  build() {
    const L = getRuntimeLayout()
    const H = L.hub
    const progress = this._progress || loadProgress()
    const settings = this._settings || loadSettings()
    const lang = settings.language
    const totals = getTotalProgress(progress)
    const savedBot = this._savedBotGame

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
      y: H.titleY,
      w: L.hudSafeW,
      h: 30,
      text: t(lang, 'home.title'),
      text_size: 24,
      color: COLORS.TEXT_PRIMARY,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    // Subtitle with total puzzle progress
    createWidget(widget.TEXT, {
      x: L.hudSafeX,
      y: H.subtitleY,
      w: L.hudSafeW,
      h: 22,
      text: t(lang, 'home.subtitle', {
        solved: totals.solved,
        total: totals.total,
      }),
      text_size: 15,
      color: COLORS.TEXT_MUTED,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    // 1. Puzzles submenu CTA
    createWidget(widget.BUTTON, {
      x: H.puzzlesBtn.x,
      y: H.puzzlesBtn.y,
      w: H.puzzlesBtn.w,
      h: H.puzzlesBtn.h,
      radius: H.puzzlesBtn.radius,
      normal_color: COLORS.ACCENT_GREEN,
      press_color: COLORS.ACCENT_GREEN_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 20,
      text: t(lang, 'hub.puzzlesBtn', {
        solved: totals.solved,
        total: totals.total,
      }),
      click_func: () => {
        push({ url: 'page/puzzles-menu' })
      },
    })

    // 2. Offline Bot CTA (highlighted with resume move number if a game is saved)
    createWidget(widget.BUTTON, {
      x: H.botBtn.x,
      y: H.botBtn.y,
      w: H.botBtn.w,
      h: H.botBtn.h,
      radius: H.botBtn.radius,
      normal_color: savedBot ? COLORS.ACCENT_BLUE : COLORS.HUD_CARD,
      press_color: COLORS.HUD_CARD_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 20,
      text: savedBot
        ? t(lang, 'hub.botResumeBtn', { move: savedBot.fullMove })
        : t(lang, 'hub.botBtn'),
      click_func: () => {
        push({ url: 'page/bot-setup' })
      },
    })

    // 3. Lichess CTA (optional online Stockfish & Correspondence)
    createWidget(widget.BUTTON, {
      x: H.lichessBtn.x,
      y: H.lichessBtn.y,
      w: H.lichessBtn.w,
      h: H.lichessBtn.h,
      radius: H.lichessBtn.radius,
      normal_color: COLORS.HUD_CARD,
      press_color: COLORS.HUD_CARD_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 20,
      text: t(lang, 'hub.lichessBtn'),
      click_func: () => {
        push({ url: 'page/lichess' })
      },
    })

    // 4. Settings CTA
    createWidget(widget.BUTTON, {
      x: H.settingsBtn.x,
      y: H.settingsBtn.y,
      w: H.settingsBtn.w,
      h: H.settingsBtn.h,
      radius: H.settingsBtn.radius,
      normal_color: COLORS.HUD_CARD,
      press_color: COLORS.HUD_CARD_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 20,
      text: t(lang, 'hub.settingsBtn'),
      click_func: () => {
        push({ url: 'page/settings' })
      },
    })

    const mem = sampleMemoryStats()
    console.log('[chess-home] memory:', formatMemorySummary(mem, lang))

    // Footer version note
    createWidget(widget.TEXT, {
      x: L.hudSafeX,
      y: H.footerY,
      w: L.hudSafeW,
      h: 22,
      text: t(lang, 'home.footer', { version: APP_VERSION_SHORT }),
      text_size: 14,
      color: COLORS.TEXT_MUTED,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })
  },

  onDestroy() {
    this._progress = null
    this._settings = null
    this._savedBotGame = null
  },
})
