import test from 'node:test'
import assert from 'node:assert/strict'

import {
  SETTINGS_STORAGE_KEY,
  DEFAULT_SETTINGS,
  normalizeSettings,
  serializeSettings,
  createSettingsStore,
} from '../lib/settings-utils.js'
import {
  SCREEN_W,
  SCREEN_H,
  CORNER_RADIUS,
  STATUS_BAR_H,
  SAFE_TOP_Y,
  SQUARE_SIZE,
  BOARD_X,
  BOARD_Y,
  BOARD_SIZE,
  HUD_SAFE_X,
  HUD_SAFE_W,
  TOP_HUD_SAFE_X,
  TOP_HUD_CONTENT_Y,
  TOP_HUD_CONTENT_H,
  BOTTOM_HUD_SAFE_X,
  BOTTOM_HUD_CONTENT_Y,
  BOTTOM_HUD_CONTENT_H,
  ACTION_BTN_X,
  ACTION_BTN_Y,
  ACTION_BTN_W,
  ACTION_BTN_H,
  getCornerHorizontalInset,
  isRectInBip6SafeArea,
  isRectInBip6ContentArea,
} from '../shared/constants.js'
import {
  computeLayout,
  SCREEN_SHAPE_SQUARE,
  SCREEN_SHAPE_ROUND,
  isRectInContentArea,
} from '../lib/layout.js'
import { algToSquare } from '../lib/chess-engine.js'
import {
  TouchMapper,
  COORD_MODE_ABSOLUTE,
  COORD_MODE_RELATIVE,
} from '../lib/touch-mapper.js'

function createMockStorage(initial = {}) {
  const data = { ...initial }
  let reads = 0
  let writes = 0
  return {
    data,
    get reads() {
      return reads
    },
    get writes() {
      return writes
    },
    getItem(k) {
      reads++
      return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : undefined
    },
    setItem(k, v) {
      writes++
      data[k] = v
    },
  }
}

test('normalizeSettings returns English + vibration ON defaults for empty or invalid input', () => {
  assert.deepEqual(normalizeSettings(undefined), DEFAULT_SETTINGS)
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS)
  assert.deepEqual(normalizeSettings(''), DEFAULT_SETTINGS)
  assert.deepEqual(normalizeSettings('{broken json'), DEFAULT_SETTINGS)
  assert.deepEqual(normalizeSettings('[]'), DEFAULT_SETTINGS)
  assert.deepEqual(normalizeSettings({ language: 'zz', vibration: 'weird' }), {
    version: 1,
    language: 'en',
    vibration: true,
    confirmCorrMove: true,
  })
})

test('normalizeSettings parses valid JSON strings and objects cleanly', () => {
  assert.deepEqual(
    normalizeSettings(JSON.stringify({ version: 1, language: 'pt-BR', vibration: false })),
    { version: 1, language: 'pt', vibration: false, confirmCorrMove: true }
  )
  assert.deepEqual(
    normalizeSettings({ language: 'pt', vibration: 0, confirmCorrMove: false }),
    { version: 1, language: 'pt', vibration: false, confirmCorrMove: false }
  )
  assert.equal(
    serializeSettings({ language: 'pt', vibration: false, confirmCorrMove: false }),
    '{"version":1,"language":"pt","vibration":false,"confirmCorrMove":false}'
  )
})

test('createSettingsStore persists language and vibration changes through mock storage', () => {
  const mock = createMockStorage()
  const store = createSettingsStore(mock)

  // Initial load on clean storage returns defaults (en, vibration ON, confirmCorrMove ON)
  assert.deepEqual(store.load(), {
    version: 1,
    language: 'en',
    vibration: true,
    confirmCorrMove: true,
  })
  assert.equal(mock.writes, 0)

  // Switch language to pt -> persists in storage
  const afterLang = store.setLanguage('pt')
  assert.deepEqual(afterLang, {
    version: 1,
    language: 'pt',
    vibration: true,
    confirmCorrMove: true,
  })
  assert.equal(mock.writes, 1)
  assert.equal(
    mock.data[SETTINGS_STORAGE_KEY],
    '{"version":1,"language":"pt","vibration":true,"confirmCorrMove":true}'
  )

  // Toggle vibration -> turns OFF while preserving pt language
  const afterToggle1 = store.toggleVibration()
  assert.deepEqual(afterToggle1, {
    version: 1,
    language: 'pt',
    vibration: false,
    confirmCorrMove: true,
  })

  // Toggle Correspondence move confirmation -> turns OFF
  const afterCorr = store.toggleConfirmCorrMove()
  assert.deepEqual(afterCorr, {
    version: 1,
    language: 'pt',
    vibration: false,
    confirmCorrMove: false,
  })

  // A fresh store instance reading the same storage restores persisted values
  const reloaded = createSettingsStore(mock).load()
  assert.deepEqual(reloaded, {
    version: 1,
    language: 'pt',
    vibration: false,
    confirmCorrMove: false,
  })

  // Toggle vibration again -> back ON; unknown language falls back to en
  const afterToggle2 = store.toggleVibration()
  assert.equal(afterToggle2.vibration, true)
  const afterInvalidLang = store.setLanguage('jp')
  assert.equal(afterInvalidLang.language, 'en')
  assert.equal(afterInvalidLang.vibration, true)
  assert.equal(afterInvalidLang.confirmCorrMove, false)
})

test('createSettingsStore degrades silently when storage throws or contains corrupt data', () => {
  const corrupt = createMockStorage({ [SETTINGS_STORAGE_KEY]: 'not-valid-json{{' })
  const storeCorrupt = createSettingsStore(corrupt)
  assert.deepEqual(storeCorrupt.load(), DEFAULT_SETTINGS)

  const throwingStorage = {
    getItem() {
      throw new Error('disk read failure')
    },
    setItem() {
      throw new Error('disk write failure')
    },
  }
  const storeThrowing = createSettingsStore(throwingStorage)
  assert.deepEqual(storeThrowing.load(), DEFAULT_SETTINGS)
  assert.deepEqual(storeThrowing.setVibration(false), {
    version: 1,
    language: 'en',
    vibration: false,
    confirmCorrMove: true,
  })
})

test('Bip 6 safe-area geometry (390x450, rAngle=86, statusBar=64) validates all screens', () => {
  assert.equal(SCREEN_W, 390)
  assert.equal(SCREEN_H, 450)
  assert.equal(CORNER_RADIUS, 86)
  assert.equal(STATUS_BAR_H, 64)
  assert.ok(SAFE_TOP_Y >= STATUS_BAR_H)

  // Board must stay integer-square, centered, and strictly below the status bar
  assert.equal(Number.isInteger(SQUARE_SIZE), true)
  assert.equal(BOARD_SIZE, SQUARE_SIZE * 8)
  assert.equal(BOARD_X * 2 + BOARD_SIZE, SCREEN_W)
  assert.ok(BOARD_Y >= STATUS_BAR_H + TOP_HUD_CONTENT_H)

  // Symmetry & edge checks for rAngle=86
  assert.equal(getCornerHorizontalInset(0), 86)
  assert.equal(getCornerHorizontalInset(450), 86)
  assert.equal(getCornerHorizontalInset(86), 0)
  assert.equal(getCornerHorizontalInset(364), 0)
  assert.ok(
    Math.abs(getCornerHorizontalInset(14) - getCornerHorizontalInset(436)) < 1e-9
  )

  // Non-overlapping vertical stack on Puzzle screen
  assert.ok(TOP_HUD_CONTENT_Y >= STATUS_BAR_H)
  assert.ok(TOP_HUD_CONTENT_Y + TOP_HUD_CONTENT_H < BOARD_Y)
  assert.ok(BOARD_Y + BOARD_SIZE < ACTION_BTN_Y)
  assert.ok(BOARD_Y + BOARD_SIZE < BOTTOM_HUD_CONTENT_Y)
  assert.ok(BOTTOM_HUD_SAFE_X + 158 < ACTION_BTN_X)
  assert.ok(SCREEN_H - (ACTION_BTN_Y + ACTION_BTN_H) >= 18)

  // Puzzle screen widgets (all strictly below statusBar=64 AND >= 14px radial clearance from rAngle=86)
  const puzzleWidgets = [
    ['Board 304x304', BOARD_X, BOARD_Y, BOARD_SIZE, BOARD_SIZE],
    ['Top HUD turn dot', TOP_HUD_SAFE_X + 1, TOP_HUD_CONTENT_Y + 5, 14, 14],
    ['Top HUD title', TOP_HUD_SAFE_X + 20, TOP_HUD_CONTENT_Y, 246, TOP_HUD_CONTENT_H],
    ['Top HUD counter', 292, TOP_HUD_CONTENT_Y, 74, TOP_HUD_CONTENT_H],
    ['Bottom HUD status', BOTTOM_HUD_SAFE_X, BOTTOM_HUD_CONTENT_Y, 158, BOTTOM_HUD_CONTENT_H],
    ['Bottom HUD action button', ACTION_BTN_X, ACTION_BTN_Y, ACTION_BTN_W, ACTION_BTN_H],
    ['Promo overlay', 25, 183, 340, 126],
    ['Quick menu overlay', 35, 68, 320, 340],
  ]

  for (const [name, x, y, w, h] of puzzleWidgets) {
    assert.equal(
      isRectInBip6ContentArea(x, y, w, h, 14),
      true,
      `Puzzle widget "${name}" (${x},${y},${w}x${h}) violates Bip 6 statusBar=64 / rAngle=86 safe area`
    )
  }

  // Settings screen widgets (all strictly below statusBar=64 AND >= 14px radial clearance)
  const bip6Layout = computeLayout({
    width: 390,
    height: 450,
    screenShape: SCREEN_SHAPE_SQUARE,
    deviceSource: 9765120,
  })
  const S = bip6Layout.settings
  const settingsWidgets = [
    ['Settings title', HUD_SAFE_X, S.titleY, HUD_SAFE_W, 28],
    ['Vibration label', HUD_SAFE_X, S.vibLabelY, HUD_SAFE_W, 18],
    ['Vibration button', S.vibBtn.x, S.vibBtn.y, S.vibBtn.w, S.vibBtn.h],
    ['Corr label', HUD_SAFE_X, S.corrLabelY, HUD_SAFE_W, 18],
    ['Corr button', S.corrBtn.x, S.corrBtn.y, S.corrBtn.w, S.corrBtn.h],
    ['Language label', HUD_SAFE_X, S.langLabelY, HUD_SAFE_W, 18],
    ['English button', S.enBtn.x, S.enBtn.y, S.enBtn.w, S.enBtn.h],
    ['Portuguese button', S.ptBtn.x, S.ptBtn.y, S.ptBtn.w, S.ptBtn.h],
    ['Back button', S.backBtn.x, S.backBtn.y, S.backBtn.w, S.backBtn.h],
  ]

  for (const [name, x, y, w, h] of settingsWidgets) {
    assert.equal(
      isRectInBip6ContentArea(x, y, w, h, 14),
      true,
      `Settings widget "${name}" (${x},${y},${w}x${h}) violates Bip 6 statusBar=64 / rAngle=86 safe area`
    )
  }

  // Home screen top-of-scroll and max-scroll footer elements
  const homeWidgets = [
    ['Home title', HUD_SAFE_X, 68, HUD_SAFE_W, 30],
    ['Home subtitle', HUD_SAFE_X, 100, HUD_SAFE_W, 22],
    ['Home Continue button', 24, 130, 342, 56],
    ['Home Settings button', 24, 196, 342, 48],
    ['Home Bands heading', 28, 256, 334, 22],
    ['Home footer at max scroll', HUD_SAFE_X, SCREEN_H - 66, HUD_SAFE_W, 22],
  ]

  for (const [name, x, y, w, h] of homeWidgets) {
    assert.equal(
      isRectInBip6ContentArea(x, y, w, h, 14),
      true,
      `Home widget "${name}" (${x},${y},${w}x${h}) violates Bip 6 statusBar=64 / rAngle=86 safe area`
    )
  }

  // Regression checks: old V1 / V1.1 coordinates MUST fail status-bar or safe-area checks
  assert.equal(isRectInBip6ContentArea(15, 45, 360, 360, 0), false, 'old y=45 board overlaps 64px status bar')
  assert.equal(isRectInBip6ContentArea(48, 14, 294, 28, 0), false, 'old y=14 top HUD overlaps 64px status bar')
  assert.equal(isRectInBip6ContentArea(48, 22, 294, 32, 0), false, 'old y=22 Home title overlaps 64px status bar')
  assert.equal(isRectInBip6ContentArea(56, 26, 278, 34, 0), false, 'old y=26 Settings title overlaps 64px status bar')
  assert.equal(isRectInBip6ContentArea(35, 52, 320, 346, 0), false, 'old y=52 Quick Menu overlaps 64px status bar')
  assert.equal(isRectInBip6ContentArea(254, 407, 88, 30, 10), false, 'old V1.1 bottom button was too close to corner')
  assert.equal(isRectInBip6SafeArea(15, 411, 256, 34, 0), false, 'old V1 bottom status clipped bezel')
  assert.equal(isRectInBip6SafeArea(277, 410, 98, 35, 0), false, 'old V1 bottom button clipped bezel')
})

test('TouchMapper works with the current 304x304 board geometry (origin 43,93, square 38)', () => {
  const abs = new TouchMapper(BOARD_X, BOARD_Y, BOARD_SIZE, SQUARE_SIZE, true)
  assert.equal(abs.toSquare(BOARD_X, BOARD_Y, false), algToSquare('a8'))
  assert.equal(
    abs.toSquare(BOARD_X + BOARD_SIZE - 1, BOARD_Y + BOARD_SIZE - 1, false),
    algToSquare('h1')
  )
  assert.equal(abs.mode, COORD_MODE_ABSOLUTE)
  assert.equal(abs.toSquare(BOARD_X, BOARD_Y, true), algToSquare('h1'))

  const rel = new TouchMapper(BOARD_X, BOARD_Y, BOARD_SIZE, SQUARE_SIZE, true)
  assert.equal(rel.toSquare(10, 10, false), algToSquare('a8'))
  assert.equal(rel.mode, COORD_MODE_RELATIVE)
  assert.equal(rel.toSquare(BOARD_SIZE - 1, BOARD_SIZE - 1, false), algToSquare('h1'))
})

test('computeLayout preserves exact Bip 6 geometry (390x450 -> board 304@43,93, sq=38)', () => {
  const L = computeLayout({
    width: 390,
    height: 450,
    screenShape: SCREEN_SHAPE_SQUARE,
    deviceSource: 9765120,
  })
  assert.equal(L.supported, true)
  assert.equal(L.unsupportedReason, null)
  assert.equal(L.cornerRadius, 86)
  assert.equal(L.statusBarH, 64)
  assert.equal(L.safeTopY, 67)
  assert.equal(L.squareSize, 38)
  assert.equal(L.boardSize, 304)
  assert.equal(L.boardX, 43)
  assert.equal(L.boardY, 93)
  assert.equal(L.topHudSafeX, 24)
  assert.equal(L.topHudSafeW, 342)
  assert.equal(L.bottomHudSafeX, 62)
  assert.equal(L.bottomHudSafeW, 264)
  assert.equal(L.actionBtnX, 224)
  assert.equal(L.actionBtnY, 400)
  assert.equal(L.actionBtnW, 102)
  assert.equal(L.actionBtnH, 32)
  assert.equal(L.statusX, 62)
  assert.equal(L.statusW, 158)
  assert.deepEqual(L.settings.backBtn, { x: 85, y: 348, w: 220, h: 50, radius: 14 })
})

test('computeLayout adapts cleanly to multiple square/rectangular screens and excludes round', () => {
  const profiles = [
    {
      name: '368x448 rectangular (compact)',
      input: { width: 368, height: 448, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 78 },
      expectedSq: 37,
    },
    {
      name: '432x514 Amazfit Bip Max',
      input: { width: 432, height: 514, screenShape: SCREEN_SHAPE_SQUARE, deviceSource: 11206915 },
      expectedSq: 45,
    },
    {
      name: '454x454 square',
      input: { width: 454, height: 454, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 64 },
      expectedSq: 38,
    },
    {
      name: '480x480 square',
      input: { width: 480, height: 480, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 64 },
      expectedSq: 41,
    },
  ]

  for (const p of profiles) {
    const L = computeLayout(p.input)
    assert.equal(L.supported, true, `${p.name} should be supported`)
    assert.equal(L.squareSize, p.expectedSq, `${p.name} squareSize`)
    assert.equal(L.boardSize, L.squareSize * 8)
    assert.ok(L.squareSize >= 24, `${p.name} squareSize readable`)
    assert.ok(L.boardY >= L.statusBarH + L.topHudH, `${p.name} board below statusBar + topHud`)
    assert.ok(L.boardY + L.boardSize < L.actionBtnY, `${p.name} board above action button`)
    assert.ok(L.statusX + L.statusW < L.actionBtnX, `${p.name} status does not overlap action button`)

    // Board and HUD widgets stay inside the screen's content area (>= 10px clearance)
    const rects = [
      ['board', L.boardX, L.boardY, L.boardSize, L.boardSize],
      ['topTitle', L.topTitleX, L.topHudY, L.topTitleW, L.topHudH],
      ['topCounter', L.topCounterX, L.topHudY, L.topCounterW, L.topHudH],
      ['status', L.statusX, L.bottomHudContentY, L.statusW, L.bottomHudContentH],
      ['actionBtn', L.actionBtnX, L.actionBtnY, L.actionBtnW, L.actionBtnH],
    ]
    for (const [label, x, y, w, h] of rects) {
      assert.equal(
        isRectInContentArea(x, y, w, h, L.width, L.height, L.cornerRadius, L.statusBarH, 10),
        true,
        `${p.name} widget "${label}" (${x},${y},${w}x${h}) violates content area`
      )
    }
  }

  // Round screens (e.g. GTR 4 466x466 / Balance 480x480) are explicitly excluded
  const round = computeLayout({
    width: 466,
    height: 466,
    screenShape: SCREEN_SHAPE_ROUND,
  })
  assert.equal(round.supported, false)
  assert.equal(round.unsupportedReason, 'round_screen')
  assert.equal(round.statusBarH, 0)
  // Fallback geometry still stays valid & finite (never crashes)
  assert.ok(round.squareSize >= 24)
  assert.equal(round.boardSize, round.squareSize * 8)
})

test('botSetup safe-area geometry validates Bip 6 (>= 14px) and multi-screen profiles (>= 10px)', () => {
  const bip6 = computeLayout({
    width: 390,
    height: 450,
    screenShape: SCREEN_SHAPE_SQUARE,
    deviceSource: 9765120,
  })
  const B = bip6.botSetup
  const checkBotRects = (L, margin, labelPrefix) => {
    const bs = L.botSetup
    const rects = [
      ['title', L.hudSafeX, bs.titleY, L.hudSafeW, 28],
      ['continueBtn', bs.continueBtn.x, bs.continueBtn.y, bs.continueBtn.w, bs.continueBtn.h],
      ['levelLabel', bs.continueBtn.x + 2, bs.levelLabelY, bs.continueBtn.w - 4, 18],
      ['levelRow0', bs.rowStartX, bs.levelRowY, bs.rowBtnW, bs.rowBtnH],
      ['levelRow2', bs.rowStartX + 2 * bs.rowStep, bs.levelRowY, bs.rowBtnW, bs.rowBtnH],
      ['colorLabel', bs.continueBtn.x + 2, bs.colorLabelY, bs.continueBtn.w - 4, 18],
      ['colorRow0', bs.rowStartX, bs.colorRowY, bs.rowBtnW, bs.rowBtnH],
      ['colorRow2', bs.rowStartX + 2 * bs.rowStep, bs.colorRowY, bs.rowBtnW, bs.rowBtnH],
      ['startBtn', bs.startBtn.x, bs.startBtn.y, bs.startBtn.w, bs.startBtn.h],
      ['backBtn', bs.backBtn.x, bs.backBtn.y, bs.backBtn.w, bs.backBtn.h],
    ]
    for (const [name, x, y, w, h] of rects) {
      assert.equal(
        isRectInContentArea(x, y, w, h, L.width, L.height, L.cornerRadius, L.statusBarH, margin),
        true,
        `${labelPrefix} botSetup "${name}" (${x},${y},${w}x${h}) violates safe area (margin=${margin})`
      )
    }
  }

  checkBotRects(bip6, 14, 'Bip 6')
  assert.ok(B.titleY + 28 < B.continueBtn.y)
  assert.ok(B.continueBtn.y + B.continueBtn.h < B.levelLabelY)
  assert.ok(B.levelRowY + B.rowBtnH < B.colorLabelY)
  assert.ok(B.colorRowY + B.rowBtnH < B.startBtn.y)
  assert.ok(B.startBtn.y + B.startBtn.h < B.backBtn.y)

  const profiles = [
    { name: '368x448', input: { width: 368, height: 448, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 78 } },
    { name: '432x514 Bip Max', input: { width: 432, height: 514, screenShape: SCREEN_SHAPE_SQUARE, deviceSource: 11206915 } },
    { name: '454x454', input: { width: 454, height: 454, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 64 } },
    { name: '480x480', input: { width: 480, height: 480, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 64 } },
  ]
  for (const p of profiles) {
    checkBotRects(computeLayout(p.input), 10, p.name)
  }
})

test('hub safe-area geometry validates Bip 6 (>= 14px) and multi-screen profiles (>= 10px)', () => {
  const bip6 = computeLayout({
    width: 390,
    height: 450,
    screenShape: SCREEN_SHAPE_SQUARE,
    deviceSource: 9765120,
  })
  const checkHubRects = (L, margin, labelPrefix) => {
    const H = L.hub
    const rects = [
      ['title', L.hudSafeX, H.titleY, L.hudSafeW, 28],
      ['subtitle', L.hudSafeX, H.subtitleY, L.hudSafeW, 20],
      ['puzzlesBtn', H.puzzlesBtn.x, H.puzzlesBtn.y, H.puzzlesBtn.w, H.puzzlesBtn.h],
      ['botBtn', H.botBtn.x, H.botBtn.y, H.botBtn.w, H.botBtn.h],
      ['lichessBtn', H.lichessBtn.x, H.lichessBtn.y, H.lichessBtn.w, H.lichessBtn.h],
      ['settingsBtn', H.settingsBtn.x, H.settingsBtn.y, H.settingsBtn.w, H.settingsBtn.h],
      ['footer', L.hudSafeX, H.footerY, L.hudSafeW, 22],
    ]
    for (const [name, x, y, w, h] of rects) {
      assert.equal(
        isRectInContentArea(x, y, w, h, L.width, L.height, L.cornerRadius, L.statusBarH, margin),
        true,
        `${labelPrefix} hub "${name}" (${x},${y},${w}x${h}) violates safe area (margin=${margin})`
      )
    }
    assert.ok(H.titleY + 28 < H.subtitleY)
    assert.ok(H.subtitleY + 20 < H.puzzlesBtn.y)
    assert.ok(H.puzzlesBtn.y + H.puzzlesBtn.h < H.botBtn.y)
    assert.ok(H.botBtn.y + H.botBtn.h < H.lichessBtn.y)
    assert.ok(H.lichessBtn.y + H.lichessBtn.h < H.settingsBtn.y)
    assert.ok(H.settingsBtn.y + H.settingsBtn.h < H.footerY)
  }

  checkHubRects(bip6, 14, 'Bip 6')

  const profiles = [
    { name: '368x448', input: { width: 368, height: 448, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 78 } },
    { name: '432x514 Bip Max', input: { width: 432, height: 514, screenShape: SCREEN_SHAPE_SQUARE, deviceSource: 11206915 } },
    { name: '454x454', input: { width: 454, height: 454, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 64 } },
    { name: '480x480', input: { width: 480, height: 480, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 64 } },
  ]
  for (const p of profiles) {
    checkHubRects(computeLayout(p.input), 10, p.name)
  }
})

test('Phase 2 safe-area geometry (settings, confirmBar, lichessMenu, lichessNew) passes all profiles', () => {
  const checkLichessRects = (L, margin, labelPrefix) => {
    const check = (name, x, y, w, h) => {
      assert.equal(
        isRectInContentArea(x, y, w, h, L.width, L.height, L.cornerRadius, L.statusBarH, margin),
        true,
        `${labelPrefix} "${name}" (${x},${y},${w}x${h}) violates safe area (margin=${margin})`
      )
    }
    const S = L.settings
    check('settings.vib', S.vibBtn.x, S.vibBtn.y, S.vibBtn.w, S.vibBtn.h)
    check('settings.corr', S.corrBtn.x, S.corrBtn.y, S.corrBtn.w, S.corrBtn.h)
    check('settings.en', S.enBtn.x, S.enBtn.y, S.enBtn.w, S.enBtn.h)
    check('settings.pt', S.ptBtn.x, S.ptBtn.y, S.ptBtn.w, S.ptBtn.h)
    check('settings.back', S.backBtn.x, S.backBtn.y, S.backBtn.w, S.backBtn.h)

    const CB = L.confirmBar
    check('confirm.cancel', CB.cancelBtn.x, CB.cancelBtn.y, CB.cancelBtn.w, CB.cancelBtn.h)
    check('confirm.send', CB.confirmBtn.x, CB.confirmBtn.y, CB.confirmBtn.w, CB.confirmBtn.h)
    assert.ok(CB.cancelBtn.x + CB.cancelBtn.w < CB.confirmBtn.x)

    const M = L.lichessMenu
    check('li.newAi', M.newAiBtn.x, M.newAiBtn.y, M.newAiBtn.w, M.newAiBtn.h)
    check('li.newCorr', M.newCorrBtn.x, M.newCorrBtn.y, M.newCorrBtn.w, M.newCorrBtn.h)
    check('li.refresh', M.refreshBtn.x, M.refreshBtn.y, M.refreshBtn.w, M.refreshBtn.h)
    check('li.msg', M.msgBox.x, M.msgBox.y, M.msgBox.w, M.msgBox.h)
    check('li.retry', M.retryBtn.x, M.retryBtn.y, M.retryBtn.w, M.retryBtn.h)
    check('li.back', M.backBtn.x, M.backBtn.y, M.backBtn.w, M.backBtn.h)

    const A = L.lichessNew.ai
    check('ai.l1', A.levelStartX, A.levelRow1Y, A.levelBtnW, A.levelBtnH)
    check('ai.l4', A.levelStartX + 3 * A.levelStep, A.levelRow1Y, A.levelBtnW, A.levelBtnH)
    check('ai.l8', A.levelStartX + 3 * A.levelStep, A.levelRow2Y, A.levelBtnW, A.levelBtnH)
    check('ai.c2', A.colorStartX + 2 * A.colorStep, A.colorRowY, A.colorBtnW, A.colorBtnH)
    check('ai.start', A.startBtn.x, A.startBtn.y, A.startBtn.w, A.startBtn.h)
    check('ai.back', A.backBtn.x, A.backBtn.y, A.backBtn.w, A.backBtn.h)

    const C = L.lichessNew.corr
    check('corr.d1', C.daysStartX, C.daysRowY, C.daysBtnW, C.daysBtnH)
    check('corr.d5', C.daysStartX + 4 * C.daysStep, C.daysRowY, C.daysBtnW, C.daysBtnH)
    check('corr.c2', C.colorStartX + 2 * C.colorStep, C.colorRowY, C.colorBtnW, C.colorBtnH)
    check('corr.r1', C.ratedStartX + C.ratedStep, C.ratedRowY, C.ratedBtnW, C.ratedBtnH)
    check('corr.start', C.startBtn.x, C.startBtn.y, C.startBtn.w, C.startBtn.h)
    check('corr.back', C.backBtn.x, C.backBtn.y, C.backBtn.w, C.backBtn.h)
  }

  checkLichessRects(
    computeLayout({ width: 390, height: 450, screenShape: SCREEN_SHAPE_SQUARE, deviceSource: 9765120 }),
    14,
    'Bip 6'
  )
  const profiles = [
    { name: '368x448', input: { width: 368, height: 448, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 78 } },
    { name: '432x514 Bip Max', input: { width: 432, height: 514, screenShape: SCREEN_SHAPE_SQUARE, deviceSource: 11206915 } },
    { name: '454x454', input: { width: 454, height: 454, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 64 } },
    { name: '480x480', input: { width: 480, height: 480, screenShape: SCREEN_SHAPE_SQUARE, rAngle: 64 } },
  ]
  for (const p of profiles) {
    checkLichessRects(computeLayout(p.input), 10, p.name)
  }
})
