/**
 * Reusable interactive chess board controller combining:
 * - Single-CANVAS dirty-square BoardRenderer
 * - Tap-to-select -> legal move markers -> tap-to-move flow
 * - Zero-allocation O(1) promotion detection directly from cached `_selMovesBuf`
 * - Ephemeral PromoOverlay (Q/R/B/N)
 *
 * Shared across Puzzles (v1.5) and future Bot / Lichess game screens (v2).
 */

import { WHITE, moveTo, movePromo } from '../lib/chess-engine.js'
import { BoardRenderer } from './board-renderer.js'
import { PromoOverlay } from './promo-overlay.js'

export class BoardController {
  constructor({
    layout,
    getEngine,
    getPlayerColor,
    canInteract,
    getPromoTitle,
    onMove,
    onSelectionChanged,
  }) {
    this._getEngine = getEngine
    this._getPlayerColor = getPlayerColor
    this._canInteract = canInteract
    this._getPromoTitle = getPromoTitle
    this._onMove = onMove
    this._onSelectionChanged = onSelectionChanged

    // Pre-allocated scratch buffer for the selected piece's legal moves
    this._selMovesBuf = new Int32Array(64)
    this._selMovesCount = 0
    this._selectedSq = -1

    this._promo = new PromoOverlay(layout)
    this._renderer = new BoardRenderer((sq) => {
      this._onSquareTap(sq)
    }, layout)
  }

  get selectedSq() {
    return this._selectedSq
  }

  isPromoOpen() {
    return this._promo.isOpen()
  }

  closePromo() {
    this._promo.close()
  }

  clearSelection() {
    this._selectedSq = -1
    this._selMovesCount = 0
    this._renderer.clearLegalTargets()
  }

  render(view, forceFull = false) {
    view.selectedSq = this._selectedSq
    return this._renderer.render(view, forceFull)
  }

  _onSquareTap(sq) {
    if (this._promo.isOpen()) return
    if (this._canInteract && !this._canInteract()) return

    const engine = this._getEngine()
    if (!engine) return
    const playerColor = this._getPlayerColor()
    const tappedPiece = engine.board[sq]

    // 1. Tapping the already selected square deselects it
    if (this._selectedSq === sq) {
      this.clearSelection()
      if (this._onSelectionChanged) this._onSelectionChanged()
      return
    }

    // 2. If a piece is selected, check whether `sq` is a legal destination
    if (this._selectedSq >= 0) {
      let isTarget = false
      let isPromo = false
      for (let i = 0; i < this._selMovesCount; i++) {
        const m = this._selMovesBuf[i]
        if (moveTo(m) === sq) {
          isTarget = true
          if (movePromo(m) !== 0) {
            isPromo = true
          }
          break
        }
      }

      if (isTarget) {
        const fromSq = this._selectedSq
        if (isPromo) {
          this._promo.open({
            fromSq,
            toSq: sq,
            side: playerColor,
            title: this._getPromoTitle ? this._getPromoTitle() : '',
            onPick: (f, t, promoType) => {
              this.clearSelection()
              if (this._onMove) this._onMove(f, t, promoType)
            },
          })
          return
        }
        this.clearSelection()
        if (this._onMove) this._onMove(fromSq, sq, 0)
        return
      }
    }

    // 3. Tapping one of the player's own pieces selects it
    if (tappedPiece !== 0 && (playerColor === WHITE ? tappedPiece > 0 : tappedPiece < 0)) {
      this._selectedSq = sq
      this._selMovesCount = engine.generateLegalMovesFrom(sq, this._selMovesBuf)
      this._renderer.setLegalTargets(
        this._selMovesBuf,
        this._selMovesCount,
        engine.board
      )
      if (this._onSelectionChanged) this._onSelectionChanged()
      return
    }

    // 4. Tapping an empty/enemy non-target square clears selection
    if (this._selectedSq >= 0) {
      this.clearSelection()
      if (this._onSelectionChanged) this._onSelectionChanged()
    }
  }

  destroy() {
    this._promo.destroy()
    this.clearSelection()
  }
}
