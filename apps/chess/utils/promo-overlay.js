/**
 * Reusable pawn promotion picker overlay (Q / R / B / N) for any chess board
 * screen (Puzzles, Offline Bot, Lichess Online).
 *
 * Widgets are created on demand and deleted immediately on close so idle board
 * screens keep a minimal widget tree in RAM. Callbacks are deferred via
 * `setTimeout(..., 0)` so a button never deletes itself inside its own click handler.
 */

import { createWidget, deleteWidget, widget, align, text_style, event } from '@zos/ui'
import { QUEEN, ROOK, BISHOP, KNIGHT } from '../lib/chess-engine.js'
import { COLORS, PIECE_IMAGE_BY_OFFSET } from '../shared/constants.js'

const PROMO_PIECES = [QUEEN, ROOK, BISHOP, KNIGHT]

export class PromoOverlay {
  constructor(layout) {
    this._layout = layout
    this._pending = null
    this._widgets = []
    this._deferTimer = null
    this._destroyed = false
  }

  isOpen() {
    return this._pending !== null
  }

  open({ fromSq, toSq, side, title, onPick }) {
    this.close()
    this._pending = { fromSq, toSq }

    const L = this._layout
    const P = L.promo

    const bg = createWidget(widget.FILL_RECT, {
      x: P.x,
      y: P.y,
      w: P.w,
      h: P.h,
      radius: 16,
      color: COLORS.HUD_BG,
    })
    const border = createWidget(widget.STROKE_RECT, {
      x: P.x,
      y: P.y,
      w: P.w,
      h: P.h,
      radius: 16,
      line_width: 2,
      color: COLORS.ACCENT_AMBER,
    })
    const titleWidget = createWidget(widget.TEXT, {
      x: P.titleX,
      y: P.titleY,
      w: P.titleW,
      h: 26,
      text: title,
      text_size: 18,
      color: COLORS.TEXT_PRIMARY,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.NONE,
    })

    this._widgets.push(bg, border, titleWidget)

    const imgSize = Math.min(L.squareSize, P.btnSize - 12)
    const imgInset = Math.floor((P.btnSize - imgSize) / 2)

    for (let i = 0; i < PROMO_PIECES.length; i++) {
      const promoType = PROMO_PIECES[i]
      const x = P.btnStartX + i * P.btnStep
      const y = P.btnY
      const imgPath = PIECE_IMAGE_BY_OFFSET[promoType * side + 6]

      const handlePick = () => {
        const pending = this._pending
        if (!pending) return
        this._pending = null // guard against double fire (BUTTON + IMG)
        if (this._deferTimer !== null) clearTimeout(this._deferTimer)
        this._deferTimer = setTimeout(() => {
          this._deferTimer = null
          if (this._destroyed) return
          this.close()
          if (onPick) onPick(pending.fromSq, pending.toSq, promoType)
        }, 0)
      }

      const card = createWidget(widget.BUTTON, {
        x,
        y,
        w: P.btnSize,
        h: P.btnSize,
        radius: 12,
        normal_color: COLORS.SQ_LIGHT,
        press_color: COLORS.LAST_LIGHT,
        text: '',
        click_func: handlePick,
      })
      const img = createWidget(widget.IMG, {
        x: x + imgInset,
        y: y + imgInset,
        w: imgSize,
        h: imgSize,
        auto_scale: true,
        src: imgPath,
      })
      img.addEventListener(event.CLICK_UP, handlePick)
      this._widgets.push(card, img)
    }
  }

  close() {
    this._pending = null
    for (let i = 0; i < this._widgets.length; i++) {
      try {
        deleteWidget(this._widgets[i])
      } catch (e) {
        // Ignore
      }
    }
    this._widgets = []
  }

  destroy() {
    this._destroyed = true
    if (this._deferTimer !== null) {
      clearTimeout(this._deferTimer)
      this._deferTimer = null
    }
    this.close()
  }
}
