/**
 * Pure touch -> board square mapper (QuickJS & Node compatible, zero deps).
 *
 * Zepp OS docs do not state whether `widget.CANVAS` CLICK_UP reports
 * screen-absolute or widget-local coordinates. Instead of trusting a single
 * compile-time flag, the mapper starts with a default and LATCHES the real
 * coordinate space on the first unambiguous tap:
 *
 *   - widget-local coords are 0..BOARD_SIZE-1; screen-absolute coords are
 *     ORIGIN..ORIGIN+BOARD_SIZE-1 (board at x=43, y=93, 304x304 on the Bip 6).
 *   - rawX < originX or rawY < originY  -> can only be widget-local.
 *   - rawX >= boardSize or rawY >= boardSize -> can only be screen-absolute.
 *
 * With originX = 43, originY = 93, any tap on the top ~2.5 rows or leftmost
 * column (local) or bottom ~2.5 rows or rightmost column (absolute) latches
 * the mode immediately.
 */

export const COORD_MODE_UNKNOWN = 0
export const COORD_MODE_ABSOLUTE = 1
export const COORD_MODE_RELATIVE = 2

export class TouchMapper {
  constructor(originX, originY, boardSize, squareSize, defaultAbsolute) {
    this.originX = originX
    this.originY = originY
    this.boardSize = boardSize
    this.squareSize = squareSize
    this.defaultAbsolute = !!defaultAbsolute
    this.mode = COORD_MODE_UNKNOWN
  }

  _detect(rawX, rawY) {
    if (this.mode !== COORD_MODE_UNKNOWN) return
    const inLocal =
      rawX >= 0 && rawX < this.boardSize && rawY >= 0 && rawY < this.boardSize
    const inAbs =
      rawX >= this.originX &&
      rawX < this.originX + this.boardSize &&
      rawY >= this.originY &&
      rawY < this.originY + this.boardSize

    if (inLocal && !inAbs) {
      this.mode = COORD_MODE_RELATIVE
    } else if (inAbs && !inLocal) {
      this.mode = COORD_MODE_ABSOLUTE
    }
  }

  isAbsolute() {
    if (this.mode === COORD_MODE_UNKNOWN) return this.defaultAbsolute
    return this.mode === COORD_MODE_ABSOLUTE
  }

  /**
   * Maps raw touch (x, y) to logical square 0..63 (a8 = 0, h1 = 63), honoring
   * board orientation. Returns -1 when outside the board.
   */
  toSquare(rawX, rawY, flipped) {
    if (typeof rawX !== 'number' || typeof rawY !== 'number') return -1
    this._detect(rawX, rawY)
    const abs = this.isAbsolute()
    const lx = abs ? rawX - this.originX : rawX
    const ly = abs ? rawY - this.originY : rawY
    if (lx < 0 || lx >= this.boardSize || ly < 0 || ly >= this.boardSize) return -1

    const sCol = (lx / this.squareSize) | 0
    const sRow = (ly / this.squareSize) | 0
    if (sCol < 0 || sCol > 7 || sRow < 0 || sRow > 7) return -1

    const row = flipped ? 7 - sRow : sRow
    const col = flipped ? 7 - sCol : sCol
    return (row << 3) | col
  }
}
