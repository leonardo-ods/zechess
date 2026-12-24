/**
 * High-performance single-CANVAS Chess Board Renderer with dirty-square tracking.
 *
 * Performance strategy (Amazfit Bip 6, 304x304 board, 38x38 squares):
 * - Single `widget.CANVAS` widget (no 64/96 widget tree overhead).
 * - Per-square visual signature (`Int32Array(64)`) skips unchanged squares:
 *   - Selecting a piece redraws typically 3–12 squares instead of 64.
 *   - Playing a move redraws typically 4–6 squares (old lastMove + from + to).
 * - Static `PIECE_IMAGE_BY_OFFSET` lookup table (zero string concat per draw).
 * - Opaque Classic Brown highlight palette (zero alpha-blending overhead).
 */

import { createWidget, widget, event } from '@zos/ui'
import {
  BIP6_LAYOUT,
  TOUCH_COORDS_SCREEN_ABSOLUTE,
  COLORS,
  PIECE_IMAGE_BY_OFFSET,
} from '../shared/constants.js'
import { TouchMapper } from '../lib/touch-mapper.js'

const BG_NORMAL = 0
const BG_LAST = 1
const BG_SELECTED = 2
const BG_HINT = 3
const BG_CHECK = 4
const BG_WRONG = 5

const MARKER_NONE = 0
const MARKER_QUIET = 1
const MARKER_CAPTURE = 2

const FILES = 'abcdefgh'
const RANKS = '87654321'

export class BoardRenderer {
  constructor(onSquareTap, layout = BIP6_LAYOUT) {
    this._onSquareTap = onSquareTap
    this._flipped = false
    this._prevSig = new Int32Array(64)
    this._prevSig.fill(-1)

    const L = layout || BIP6_LAYOUT
    this._boardX = L.boardX
    this._boardY = L.boardY
    this._boardSize = L.boardSize
    this._squareSize = L.squareSize
    this._halfSquare = this._squareSize >> 1
    this._captureBracketLen = Math.max(7, Math.round(this._squareSize * 0.24))
    this._quietDotRadius = Math.max(4, Math.round(this._squareSize * 0.13))

    // Pre-allocated marker lookup per logical square (0..63), avoids Set/Object allocs
    this._legalMarkers = new Uint8Array(64)

    // Touch -> square mapper that auto-detects absolute vs widget-local coords
    this._touch = new TouchMapper(
      this._boardX,
      this._boardY,
      this._boardSize,
      this._squareSize,
      TOUCH_COORDS_SCREEN_ABSOLUTE
    )

    this.canvas = createWidget(widget.CANVAS, {
      x: this._boardX,
      y: this._boardY,
      w: this._boardSize,
      h: this._boardSize,
    })

    this.canvas.addEventListener(event.CLICK_UP, (info) => {
      if (!info || !this._onSquareTap) return
      const prevMode = this._touch.mode
      const sq = this.pointToSquare(info.x, info.y)
      if (prevMode !== this._touch.mode) {
        console.log(
          '[chess-touch] coord mode latched:',
          this._touch.isAbsolute() ? 'absolute' : 'widget-local',
          'raw=' + info.x + ',' + info.y
        )
      }
      if (sq >= 0) {
        this._onSquareTap(sq)
      }
    })
  }

  /**
   * Maps touch (x, y) to logical square index 0..63, or -1 if outside.
   */
  pointToSquare(rawX, rawY) {
    return this._touch.toSquare(rawX, rawY, this._flipped)
  }

  invalidateAll() {
    this._prevSig.fill(-1)
  }

  /**
   * Populates the pre-allocated `_legalMarkers` array from a packed-move Int32Array.
   * Zero allocations.
   */
  setLegalTargets(movesBuf, count, board) {
    this._legalMarkers.fill(MARKER_NONE)
    for (let i = 0; i < count; i++) {
      const m = movesBuf[i]
      const to = (m >> 6) & 63
      const flags = (m >> 15) & 7
      const isCap = (flags & 1) !== 0 || board[to] !== 0
      this._legalMarkers[to] = isCap ? MARKER_CAPTURE : MARKER_QUIET
    }
  }

  clearLegalTargets() {
    this._legalMarkers.fill(MARKER_NONE)
  }

  /**
   * Diffs all 64 screen squares against previous signatures and redraws ONLY
   * dirty squares. Returns number of redrawn squares.
   */
  render(view, forceFull = false) {
    const board = view.board
    const flipped = !!view.flipped
    const lastFrom = view.lastFrom
    const lastTo = view.lastTo
    const selectedSq = view.selectedSq
    const checkSq = view.checkSq
    const hintFrom = view.hintFrom
    const hintTo = view.hintTo
    const wrongSq = view.wrongSq

    if (flipped !== this._flipped) {
      this._flipped = flipped
      forceFull = true
    }
    if (forceFull) {
      this._prevSig.fill(-1)
    }

    const prevSig = this._prevSig
    const markers = this._legalMarkers
    const flipBit = flipped ? 1 : 0
    const sqSize = this._squareSize
    let dirtyCount = 0

    for (let sRow = 0; sRow < 8; sRow++) {
      const row = flipped ? 7 - sRow : sRow
      const sy = sRow * sqSize

      for (let sCol = 0; sCol < 8; sCol++) {
        const col = flipped ? 7 - sCol : sCol
        const sq = (row << 3) | col
        const screenIdx = (sRow << 3) | sCol

        const piece = board[sq]
        let bgType = BG_NORMAL
        if (sq === wrongSq) {
          bgType = BG_WRONG
        } else if (sq === checkSq) {
          bgType = BG_CHECK
        } else if (sq === selectedSq) {
          bgType = BG_SELECTED
        } else if (sq === hintFrom || sq === hintTo) {
          bgType = BG_HINT
        } else if (sq === lastFrom || sq === lastTo) {
          bgType = BG_LAST
        }

        const marker = markers[sq]
        const sig =
          ((piece + 6) & 15) |
          (bgType << 4) |
          (marker << 8) |
          (flipBit << 11)

        if (prevSig[screenIdx] === sig) continue
        prevSig[screenIdx] = sig
        dirtyCount++

        const sx = sCol * sqSize
        const isLight = ((row + col) & 1) === 0
        this._drawSquare(sx, sy, sRow, sCol, row, col, isLight, bgType, piece, marker)
      }
    }

    return dirtyCount
  }

  _resolveBgColor(isLight, bgType) {
    switch (bgType) {
      case BG_WRONG:
        return COLORS.WRONG_BG
      case BG_CHECK:
        return COLORS.CHECK_BG
      case BG_SELECTED:
        return isLight ? COLORS.SEL_LIGHT : COLORS.SEL_DARK
      case BG_HINT:
        return isLight ? COLORS.HINT_LIGHT : COLORS.HINT_DARK
      case BG_LAST:
        return isLight ? COLORS.LAST_LIGHT : COLORS.LAST_DARK
      default:
        return isLight ? COLORS.SQ_LIGHT : COLORS.SQ_DARK
    }
  }

  _drawSquare(sx, sy, sRow, sCol, row, col, isLight, bgType, piece, marker) {
    const canvas = this.canvas
    const bgColor = this._resolveBgColor(isLight, bgType)
    const sqSize = this._squareSize

    // 1. Opaque square tile (replaces prior pixels cleanly without clear())
    canvas.drawRect({
      x1: sx,
      y1: sy,
      x2: sx + sqSize,
      y2: sy + sqSize,
      color: bgColor,
    })

    // 2. Capture indicator: 4 crisp corner brackets drawn BEFORE piece so piece stays sharp
    if (marker === MARKER_CAPTURE) {
      const c = COLORS.CAPTURE_RING
      const len = this._captureBracketLen
      const thick = 3
      const rx = sx + sqSize
      const by = sy + sqSize
      // Top-left
      canvas.drawRect({ x1: sx, y1: sy, x2: sx + len, y2: sy + thick, color: c })
      canvas.drawRect({ x1: sx, y1: sy, x2: sx + thick, y2: sy + len, color: c })
      // Top-right
      canvas.drawRect({ x1: rx - len, y1: sy, x2: rx, y2: sy + thick, color: c })
      canvas.drawRect({ x1: rx - thick, y1: sy, x2: rx, y2: sy + len, color: c })
      // Bottom-left
      canvas.drawRect({ x1: sx, y1: by - thick, x2: sx + len, y2: by, color: c })
      canvas.drawRect({ x1: sx, y1: by - len, x2: sx + thick, y2: by, color: c })
      // Bottom-right
      canvas.drawRect({ x1: rx - len, y1: by - thick, x2: rx, y2: by, color: c })
      canvas.drawRect({ x1: rx - thick, y1: by - len, x2: rx, y2: by, color: c })
    }

    // 3. Subtle board coordinates on left edge (ranks) and bottom edge (files)
    const coordColor = isLight ? COLORS.SQ_DARK : COLORS.SQ_LIGHT
    if (sCol === 0) {
      canvas.drawText({
        text: RANKS[row],
        x: sx + 2,
        y: sy + 1,
        color: coordColor,
        text_size: 10,
      })
    }
    if (sRow === 7) {
      canvas.drawText({
        text: FILES[col],
        x: sx + sqSize - 8,
        y: sy + sqSize - 12,
        color: coordColor,
        text_size: 10,
      })
    }

    // 4. Piece PNG (cached path table, native per-target PNG sized to sqSize)
    if (piece !== 0) {
      const img = PIECE_IMAGE_BY_OFFSET[piece + 6]
      if (img) {
        canvas.drawImage({
          x: sx,
          y: sy,
          w: sqSize,
          h: sqSize,
          image: img,
        })
      }
    }

    // 5. Quiet legal move dot (centered on empty square)
    if (marker === MARKER_QUIET) {
      canvas.drawCircle({
        center_x: sx + this._halfSquare,
        center_y: sy + this._halfSquare,
        radius: this._quietDotRadius,
        color: isLight ? COLORS.MOVE_DOT_LIGHT : COLORS.MOVE_DOT_DARK,
      })
    }
  }
}
