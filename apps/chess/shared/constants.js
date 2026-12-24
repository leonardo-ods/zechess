/**
 * Shared layout defaults (Amazfit Bip 6 reference), palette, rating bands and
 * asset path constants.
 *
 * Runtime screen dimensions are computed dynamically via `lib/layout.js` +
 * `utils/device-layout.js` (`@zos/device` `getDeviceInfo()`). The constants
 * below remain exported as the canonical 390x450 Bip 6 baseline.
 */

import {
  computeLayout,
  getCornerHorizontalInsetForScreen,
  isRectInSafeArea,
  isRectInContentArea,
} from '../lib/layout.js'

export const APP_VERSION = '1.6.0'
export const APP_VERSION_SHORT = 'v1.6'

export const BIP6_LAYOUT = computeLayout({
  width: 390,
  height: 450,
  screenShape: 0,
  rAngle: 86,
  statusBarHeight: 64,
})

export const SCREEN_W = BIP6_LAYOUT.width
export const SCREEN_H = BIP6_LAYOUT.height
export const CORNER_RADIUS = BIP6_LAYOUT.cornerRadius
export const STATUS_BAR_H = BIP6_LAYOUT.statusBarH
export const SAFE_TOP_Y = BIP6_LAYOUT.safeTopY

export const SQUARE_SIZE = BIP6_LAYOUT.squareSize
export const BOARD_SIZE = BIP6_LAYOUT.boardSize
export const BOARD_X = BIP6_LAYOUT.boardX
export const BOARD_Y = BIP6_LAYOUT.boardY

export const TOP_HUD_Y = BIP6_LAYOUT.topHudY
export const TOP_HUD_H = BIP6_LAYOUT.topHudH
export const TOP_HUD_SAFE_X = BIP6_LAYOUT.topHudSafeX
export const TOP_HUD_SAFE_W = BIP6_LAYOUT.topHudSafeW

export const BOTTOM_HUD_Y = BIP6_LAYOUT.bottomHudY
export const BOTTOM_HUD_H = BIP6_LAYOUT.bottomHudH

export const HUD_SAFE_X = BIP6_LAYOUT.hudSafeX
export const HUD_SAFE_W = BIP6_LAYOUT.hudSafeW
export const TOP_HUD_CONTENT_Y = BIP6_LAYOUT.topHudY
export const TOP_HUD_CONTENT_H = BIP6_LAYOUT.topHudH

export const BOTTOM_HUD_SAFE_X = BIP6_LAYOUT.bottomHudSafeX
export const BOTTOM_HUD_SAFE_W = BIP6_LAYOUT.bottomHudSafeW
export const BOTTOM_HUD_CONTENT_Y = BIP6_LAYOUT.bottomHudContentY
export const BOTTOM_HUD_CONTENT_H = BIP6_LAYOUT.bottomHudContentH

export const ACTION_BTN_X = BIP6_LAYOUT.actionBtnX
export const ACTION_BTN_Y = BIP6_LAYOUT.actionBtnY
export const ACTION_BTN_W = BIP6_LAYOUT.actionBtnW
export const ACTION_BTN_H = BIP6_LAYOUT.actionBtnH
export const ACTION_BTN_RADIUS = BIP6_LAYOUT.actionBtnRadius

/**
 * Returns the minimum visible X coordinate (left bezel inset) at screen row `y`
 * for the Bip 6 390x450 display with rounded corner radius `rAngle = 86`.
 */
export function getCornerHorizontalInset(y) {
  return getCornerHorizontalInsetForScreen(y, SCREEN_H, CORNER_RADIUS)
}

/**
 * Checks whether an axis-aligned rectangle `(x, y, w, h)` fits strictly inside
 * the visible Bip 6 rounded screen (`390x450, R=86`) with at least `margin` px
 * of radial clearance from every corner arc.
 */
export function isRectInBip6SafeArea(x, y, w, h, margin = 0) {
  return isRectInSafeArea(x, y, w, h, SCREEN_W, SCREEN_H, CORNER_RADIUS, margin)
}

/**
 * Checks whether an axis-aligned rectangle `(x, y, w, h)` fits strictly below
 * the Zepp OS square-screen system status bar (`y >= STATUS_BAR_H`) AND inside
 * the visible Bip 6 rounded screen (`390x450, R=86`) with at least `margin` px
 * of radial clearance from every corner arc.
 */
export function isRectInBip6ContentArea(x, y, w, h, margin = 0) {
  return isRectInContentArea(x, y, w, h, SCREEN_W, SCREEN_H, CORNER_RADIUS, STATUS_BAR_H, margin)
}

// DEFAULT assumption for widget.CANVAS CLICK_UP coordinates (screen-absolute,
// 0..390 x 0..450). Not confirmed in official docs: lib/touch-mapper.js latches
// the real space (absolute vs canvas-local) on the first unambiguous tap (top or
// bottom board row) and logs "[chess-touch] coord mode latched: ...".
export const TOUCH_COORDS_SCREEN_ABSOLUTE = true

// Classic Brown board palette (opaque hex colors to avoid costly alpha blending)
export const COLORS = {
  HUD_BG: 0x161512,
  HUD_CARD: 0x262421,
  HUD_CARD_PRESS: 0x35322e,
  HUD_BORDER: 0x3d3a35,
  TEXT_PRIMARY: 0xf0ece4,
  TEXT_MUTED: 0xa8a298,
  ACCENT_GREEN: 0x629924,
  ACCENT_GREEN_PRESS: 0x76b82d,
  ACCENT_AMBER: 0xd99b26,
  ACCENT_RED: 0xe64040,
  ACCENT_BLUE: 0x4b83b0,

  SQ_LIGHT: 0xf0d9b5,
  SQ_DARK: 0xb58863,
  LAST_LIGHT: 0xcdd26a,
  LAST_DARK: 0xaaa23a,
  SEL_LIGHT: 0x829769,
  SEL_DARK: 0x646f40,
  HINT_LIGHT: 0x7cb5d9,
  HINT_DARK: 0x568fb5,
  CHECK_BG: 0xe64040,
  WRONG_BG: 0xd94848,

  MOVE_DOT_LIGHT: 0x646f40,
  MOVE_DOT_DARK: 0x4e5832,
  CAPTURE_RING: 0x646f40,
}

// 7 curated offline rating bands (150 puzzles per band = 1050 puzzles)
export const PUZZLE_BANDS = [
  { key: 'r800', label: '800', range: '725–875', assetPath: 'raw/puzzles/r800.json', count: 150 },
  { key: 'r1000', label: '1000', range: '925–1075', assetPath: 'raw/puzzles/r1000.json', count: 150 },
  { key: 'r1200', label: '1200', range: '1125–1275', assetPath: 'raw/puzzles/r1200.json', count: 150 },
  { key: 'r1400', label: '1400', range: '1325–1475', assetPath: 'raw/puzzles/r1400.json', count: 150 },
  { key: 'r1600', label: '1600', range: '1525–1675', assetPath: 'raw/puzzles/r1600.json', count: 150 },
  { key: 'r1800', label: '1800', range: '1725–1875', assetPath: 'raw/puzzles/r1800.json', count: 150 },
  { key: 'r2000', label: '2000+', range: '1925+', assetPath: 'raw/puzzles/r2000.json', count: 150 },
]

// Static piece image lookup table indexed by (piece + 6) where piece is -6..+6.
// Eliminates string concatenation in the draw hot path.
export const PIECE_IMAGE_BY_OFFSET = [
  'pieces/bK.png', // -6 + 6 = 0
  'pieces/bQ.png', // -5 + 6 = 1
  'pieces/bR.png', // -4 + 6 = 2
  'pieces/bB.png', // -3 + 6 = 3
  'pieces/bN.png', // -2 + 6 = 4
  'pieces/bP.png', // -1 + 6 = 5
  '',              //  0 + 6 = 6 (EMPTY)
  'pieces/wP.png', // +1 + 6 = 7
  'pieces/wN.png', // +2 + 6 = 8
  'pieces/wB.png', // +3 + 6 = 9
  'pieces/wR.png', // +4 + 6 = 10
  'pieces/wQ.png', // +5 + 6 = 11
  'pieces/wK.png', // +6 + 6 = 12
]

export function getBandMeta(bandKey) {
  for (let i = 0; i < PUZZLE_BANDS.length; i++) {
    if (PUZZLE_BANDS[i].key === bandKey) return PUZZLE_BANDS[i]
  }
  return PUZZLE_BANDS[0]
}
