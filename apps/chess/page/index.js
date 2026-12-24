/**
 * Home Screen — Amazfit Bip 6 (390x450, rAngle = 86).
 *
 * Displays:
 * - Safe-area header + total progress counter
 * - "Continue" CTA resuming the last played rating band
 * - "Settings" button (vibration & language)
 * - Scrollable list of the 7 offline rating bands with solved/total counts
 */

import { createWidget, widget, align, text_style } from '@zos/ui'
import { push } from '@zos/router'
import {
  APP_VERSION_SHORT,
  COLORS,
  PUZZLE_BANDS,
  getBandMeta,
} from '../shared/constants.js'
import { t } from '../lib/i18n.js'
import { getRuntimeLayout } from '../utils/device-layout.js'
import { loadSettings } from '../utils/settings.js'
import {
  loadProgress,
  getBandSolvedCount,
  getTotalProgress,
} from '../utils/storage.js'
import { sampleMemoryStats, formatMemorySummary } from '../utils/perf-monitor.js'

Page({
  onInit() {
    this._progress = loadProgress()
    this._settings = loadSettings()
  },

  build() {
    const L = getRuntimeLayout()
    const progress = this._progress || loadProgress()
    const settings = this._settings || loadSettings()
    const lang = settings.language
    const totals = getTotalProgress(progress)
    const lastBandMeta = getBandMeta(progress.lastBand)
    const lastSolved = getBandSolvedCount(progress, lastBandMeta.key)

    // Scrollable vertical layout below the Zepp OS status bar with safe corner insets
    const CARD_X = L.cardX
    const CARD_W = L.cardW
    const ROW_H = L.home.rowH
    const ROW_GAP = L.home.rowGap
    const LIST_START_Y = L.home.listStartY
    const LIST_END_Y = LIST_START_Y + PUZZLE_BANDS.length * (ROW_H + ROW_GAP) - ROW_GAP
    const FOOTER_Y = LIST_END_Y + 18
    const TOTAL_H = FOOTER_Y + 22 + L.home.footerBottomPad

    // Dark HUD background (AMOLED-friendly)
    createWidget(widget.FILL_RECT, {
      x: 0,
      y: 0,
      w: L.width,
      h: TOTAL_H,
      color: COLORS.HUD_BG,
    })

    // Header title (strictly below status bar)
    createWidget(widget.TEXT, {
      x: L.hudSafeX,
      y: L.home.titleY,
      w: L.hudSafeW,
      h: 30,
      text: t(lang, 'home.title'),
      text_size: 23,
      color: COLORS.TEXT_PRIMARY,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    // Offline subtitle + total progress
    createWidget(widget.TEXT, {
      x: L.hudSafeX,
      y: L.home.subtitleY,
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

    // Primary "Continue" CTA button
    createWidget(widget.BUTTON, {
      x: CARD_X,
      y: L.home.continueY,
      w: CARD_W,
      h: 56,
      radius: 14,
      normal_color: COLORS.ACCENT_GREEN,
      press_color: COLORS.ACCENT_GREEN_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 19,
      text: t(lang, 'home.continueBtn', {
        band: lastBandMeta.label,
        solved: lastSolved,
        count: lastBandMeta.count,
      }),
      click_func: () => {
        this._openBand(lastBandMeta.key)
      },
    })

    // Settings button (immediately reachable on Home without scrolling)
    createWidget(widget.BUTTON, {
      x: CARD_X,
      y: L.home.settingsY,
      w: CARD_W,
      h: 48,
      radius: 12,
      normal_color: COLORS.HUD_CARD,
      press_color: COLORS.HUD_CARD_PRESS,
      color: COLORS.TEXT_PRIMARY,
      text_size: 19,
      text: t(lang, 'home.settingsBtn'),
      click_func: () => {
        this._openSettings()
      },
    })

    // Section heading
    createWidget(widget.TEXT, {
      x: CARD_X + 4,
      y: L.home.bandsHeadingY,
      w: CARD_W - 8,
      h: 22,
      text: t(lang, 'home.bandsHeading'),
      text_size: 15,
      color: COLORS.TEXT_MUTED,
      align_h: align.LEFT,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    // 7 rating bands list
    for (let i = 0; i < PUZZLE_BANDS.length; i++) {
      const band = PUZZLE_BANDS[i]
      const solved = getBandSolvedCount(progress, band.key)
      const isDone = solved >= band.count
      const y = LIST_START_Y + i * (ROW_H + ROW_GAP)

      const labelText = t(
        lang,
        isDone ? 'home.bandRowDone' : 'home.bandRow',
        {
          band: band.label,
          solved,
          count: band.count,
        }
      )

      createWidget(widget.BUTTON, {
        x: CARD_X,
        y,
        w: CARD_W,
        h: ROW_H,
        radius: 12,
        normal_color: COLORS.HUD_CARD,
        press_color: COLORS.HUD_CARD_PRESS,
        color: isDone ? COLORS.ACCENT_GREEN_PRESS : COLORS.TEXT_PRIMARY,
        text_size: 19,
        text: labelText,
        click_func: () => {
          this._openBand(band.key)
        },
      })

      // Subtle bottom progress bar inside each band card
      if (solved > 0) {
        const barMaxW = CARD_W - 24
        const barW = Math.max(
          8,
          Math.round((barMaxW * Math.min(solved, band.count)) / band.count)
        )
        createWidget(widget.FILL_RECT, {
          x: CARD_X + 12,
          y: y + ROW_H - 6,
          w: barW,
          h: 3,
          radius: 2,
          color: COLORS.ACCENT_GREEN,
        })
      }
    }

    // Compact footer note (centered in safe horizontal band with bottom padding)
    const mem = sampleMemoryStats()
    console.log('[chess-home] memory:', formatMemorySummary(mem, lang))
    createWidget(widget.TEXT, {
      x: L.hudSafeX,
      y: FOOTER_Y,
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

  _openBand(bandKey) {
    push({
      url: 'page/puzzle',
      params: JSON.stringify({ band: bandKey }),
    })
  },

  _openSettings() {
    push({
      url: 'page/settings',
    })
  },

  onDestroy() {
    this._progress = null
    this._settings = null
  },
})
