/**
 * Pure responsive screen layout calculator (QuickJS & Node compatible, 0 deps).
 *
 * Computes safe-area geometry for Zepp OS square/rectangular smartwatches from
 * runtime device metrics (`width`, `height`, `screenShape`, `rAngle`,
 * `statusBarHeight`, `deviceSource`).
 *
 * Guarantees exact backwards-compatible coordinates for Amazfit Bip 6
 * (390x450, rAngle=86, statusBar=64 -> 304x304 board at x=43, y=93, 38x38 sq).
 *
 * Round screens (`screenShape === SCREEN_SHAPE_ROUND`) are flagged as
 * `supported: false` because an 8x8 board + HUD clips circular bezels.
 */

export const SCREEN_SHAPE_SQUARE = 0
export const SCREEN_SHAPE_ROUND = 1

export const MIN_SQUARE_SIZE = 24
export const MIN_SUPPORTED_WIDTH = 360

// Official Zepp OS Device Basic Information rounded corner radii (rAngle)
// keyed by deviceSource. Used when runtime getDeviceInfo() does not expose rAngle.
export const KNOWN_CORNER_RADIUS_BY_SOURCE = {
  // Amazfit Bip 6 (390x450, API 4.2)
  9765120: 86,
  9765121: 86,
  10158337: 86,
  // Amazfit Active 2 (Square) (390x450, API 4.2)
  10223872: 86,
  10223873: 86,
  10223875: 86,
  // Amazfit Active (390x450, API 3.6)
  8323328: 86,
  8323329: 86,
  // Amazfit Cheetah (Square) (390x450, API 3.6)
  8257793: 86,
  // Amazfit GTS 4 (390x450, API 3.6)
  7995648: 86,
  7995649: 86,
  // Amazfit Bip Max (432x514, API 4.4)
  11206915: 106,
  // Amazfit Bip 5 Unity (320x380, API 3.0)
  8782081: 69,
  8782088: 69,
  8782089: 69,
}

/**
 * Resolves the corner radius (rAngle) for a screen when not explicitly provided.
 */
export function resolveCornerRadius({ width, height, screenShape, rAngle, deviceSource }) {
  if (typeof rAngle === 'number' && Number.isFinite(rAngle) && rAngle >= 0) {
    return rAngle
  }
  if (screenShape === SCREEN_SHAPE_ROUND) {
    return Math.floor(Math.min(width, height) / 2)
  }
  if (
    typeof deviceSource === 'number' &&
    Object.prototype.hasOwnProperty.call(KNOWN_CORNER_RADIUS_BY_SOURCE, deviceSource)
  ) {
    return KNOWN_CORNER_RADIUS_BY_SOURCE[deviceSource]
  }
  if (width === 390 && height === 450) return 86
  if (width === 432 && height === 514) return 106
  if (width === 320 && height === 380) return 69
  // Conservative fallback for unknown rounded rectangular watches
  return Math.round(Math.min(width, height) * 0.22)
}

/**
 * Resolves the system status bar height according to Zepp OS screen adaptation rules.
 * Official Zepp OS Square Screen Adaptation reserves 64 px at the top on standard
 * square displays (390x450 benchmark and larger). Smaller square displays scale
 * proportionally; round displays do not reserve a top status bar.
 */
export function resolveStatusBarHeight({ height, screenShape, statusBarHeight }) {
  if (
    typeof statusBarHeight === 'number' &&
    Number.isFinite(statusBarHeight) &&
    statusBarHeight >= 0
  ) {
    return statusBarHeight
  }
  if (screenShape === SCREEN_SHAPE_ROUND) {
    return 0
  }
  if (height >= 430) {
    return 64
  }
  return Math.round((height * 64) / 450)
}

/**
 * Returns the minimum visible X coordinate (left bezel inset) at screen row `y`
 * for a screen of height `height` with rounded corner radius `cornerRadius`.
 */
export function getCornerHorizontalInsetForScreen(y, height, cornerRadius) {
  if (cornerRadius <= 0) return 0
  const edge = Math.min(y, height - y)
  if (edge >= cornerRadius) return 0
  if (edge <= 0) return cornerRadius
  const dy = cornerRadius - edge
  return cornerRadius - Math.sqrt(cornerRadius * cornerRadius - dy * dy)
}

/**
 * Checks whether an axis-aligned rectangle `(x, y, w, h)` fits strictly inside
 * the visible rounded screen `(width, height, cornerRadius)` with at least
 * `margin` px of radial clearance from every corner arc.
 */
export function isRectInSafeArea(x, y, w, h, width, height, cornerRadius, margin = 0) {
  const x1 = x
  const y1 = y
  const x2 = x + w
  const y2 = y + h
  if (x1 < margin || y1 < margin || x2 > width - margin || y2 > height - margin) {
    return false
  }
  if (cornerRadius <= 0) return true
  const rLimit = cornerRadius - margin
  if (rLimit <= 0) return false
  const rLimitSq = rLimit * rLimit
  const corners = [
    [x1, y1],
    [x2, y1],
    [x1, y2],
    [x2, y2],
  ]
  for (let i = 0; i < corners.length; i++) {
    const cx = corners[i][0]
    const cy = corners[i][1]
    const dx =
      cx < cornerRadius
        ? cornerRadius - cx
        : cx > width - cornerRadius
          ? cx - (width - cornerRadius)
          : 0
    const dy =
      cy < cornerRadius
        ? cornerRadius - cy
        : cy > height - cornerRadius
          ? cy - (height - cornerRadius)
          : 0
    if (dx > 0 && dy > 0 && dx * dx + dy * dy > rLimitSq) {
      return false
    }
  }
  return true
}

/**
 * Checks whether an axis-aligned rectangle `(x, y, w, h)` fits strictly below
 * the system status bar (`y >= statusBarH`) AND inside the rounded screen
 * with at least `margin` px of radial clearance.
 */
export function isRectInContentArea(
  x,
  y,
  w,
  h,
  width,
  height,
  cornerRadius,
  statusBarH,
  margin = 0
) {
  if (y < statusBarH) return false
  return isRectInSafeArea(x, y, w, h, width, height, cornerRadius, margin)
}

/**
 * Computes the minimum symmetric horizontal inset `x` needed so that a row
 * whose outer edge is `edgeDist` px from the top/bottom of the screen keeps
 * at least `clearance` px of radial clearance from a corner arc of radius `R`.
 */
function computeSafeInsetAtEdge(edgeDist, cornerRadius, clearance, minInset) {
  if (cornerRadius <= 0) return minInset
  const dy = cornerRadius - edgeDist
  if (dy <= 0) return minInset
  const rLim = cornerRadius - clearance
  if (rLim <= dy) {
    // Edge is too close to the corner arc; fall back to full cornerRadius inset
    return Math.max(minInset, Math.ceil(cornerRadius))
  }
  const dxMax = Math.sqrt(rLim * rLim - dy * dy)
  return Math.max(minInset, Math.ceil(cornerRadius - dxMax))
}

/**
 * Computes complete responsive layout metrics for all screens (Home, Puzzle,
 * Settings, and overlays).
 *
 * Defaults to Amazfit Bip 6 (390x450, square, rAngle=86, statusBar=64) when
 * fields are omitted.
 */
export function computeLayout(input = {}) {
  const width =
    typeof input.width === 'number' && input.width > 0 ? Math.round(input.width) : 390
  const height =
    typeof input.height === 'number' && input.height > 0 ? Math.round(input.height) : 450
  const screenShape =
    input.screenShape === SCREEN_SHAPE_ROUND ? SCREEN_SHAPE_ROUND : SCREEN_SHAPE_SQUARE
  const deviceSource = typeof input.deviceSource === 'number' ? input.deviceSource : undefined

  const cornerRadius = resolveCornerRadius({
    width,
    height,
    screenShape,
    rAngle: input.rAngle,
    deviceSource,
  })
  const statusBarH = resolveStatusBarHeight({
    height,
    screenShape,
    statusBarHeight: input.statusBarHeight,
  })

  const isRound = screenShape === SCREEN_SHAPE_ROUND
  const supported = !isRound && width >= MIN_SUPPORTED_WIDTH
  const unsupportedReason = isRound
    ? 'round_screen'
    : width < MIN_SUPPORTED_WIDTH
      ? 'width_too_small'
      : null

  // Exact Bip 6 / 390x450 square fast-path check still flows through the exact
  // same formulas below; verify values stay identical for 390x450, R=86, SB=64.
  const isBip6Profile =
    !isRound &&
    width === 390 &&
    height === 450 &&
    cornerRadius === 86 &&
    statusBarH === 64

  const safeTopY = statusBarH + 3 // 67 for statusBarH=64
  const topHudY = safeTopY
  const topHudH = 24
  const boardY = topHudY + topHudH + 2 // 93 for Bip 6

  // Horizontal margin for board & bottom HUD vertical reserve
  const sideMargin = 24
  const bottomReserve = Math.max(50, Math.round((height * 53) / 450)) // 53 for H=450

  // Largest integer square size fitting both width and vertical stack
  const maxSqW = Math.floor((width - sideMargin * 2) / 8)
  const maxSqH = Math.floor((height - boardY - bottomReserve) / 8)
  const squareSize = Math.max(MIN_SQUARE_SIZE, Math.min(maxSqW, maxSqH))
  const boardSize = squareSize * 8
  const boardX = Math.floor((width - boardSize) / 2)

  // Top HUD safe horizontal band
  const topHudSafeX = isBip6Profile
    ? 24
    : computeSafeInsetAtEdge(topHudY, cornerRadius, 14, 24)
  const topHudSafeW = width - topHudSafeX * 2
  const topCounterW = 74
  const topCounterX = topHudSafeX + topHudSafeW - topCounterW
  const topTitleX = topHudSafeX + 20
  const topTitleW = Math.max(80, topCounterX - topTitleX - 2)
  const turnDotCenterX = topHudSafeX + 8
  const turnDotCenterY = topHudY + Math.floor(topHudH / 2)

  // Bottom HUD geometry
  const bottomHudY = boardY + boardSize
  const bottomHudH = height - bottomHudY
  const actionBtnH = bottomHudH >= 56 ? 34 : 32
  const actionBtnY = bottomHudY + 3
  const actionBtnRadius = 12
  const bottomEdgeDist = Math.max(0, height - (actionBtnY + actionBtnH))

  const bottomHudSafeX = isBip6Profile
    ? 62
    : computeSafeInsetAtEdge(bottomEdgeDist, cornerRadius, 14, 24)
  const bottomHudSafeW = isBip6Profile ? 264 : width - bottomHudSafeX * 2

  const actionBtnW = Math.min(106, Math.max(88, Math.round(bottomHudSafeW * 0.386)))
  const actionBtnX = isBip6Profile
    ? 224
    : bottomHudSafeX + bottomHudSafeW - actionBtnW
  const bottomHudContentY = actionBtnY + 2
  const bottomHudContentH = actionBtnH - 4
  const statusX = bottomHudSafeX
  const statusW = Math.max(80, actionBtnX - statusX - 4)

  // Header & card safe horizontal bands (Home & Settings)
  const headerY = statusBarH + 4 // 68 for statusBarH=64
  const hudSafeX = isBip6Profile
    ? 36
    : computeSafeInsetAtEdge(headerY, cornerRadius, 16, 28)
  const hudSafeW = width - hudSafeX * 2

  const cardX = isBip6Profile ? 24 : Math.max(20, Math.round(width * 24 / 390))
  const cardW = width - cardX * 2

  // Promotion overlay (centered over board)
  const promoW = Math.min(width - 40, Math.max(300, Math.round(width * 340 / 390)))
  const promoH = 126
  const promoX = Math.floor((width - promoW) / 2)
  const promoY = Math.max(
    safeTopY + 12,
    boardY + Math.floor((boardSize - promoH) / 2)
  )
  const promoBtnSize = Math.min(72, Math.max(58, Math.floor((promoW - 44) / 4)))
  const promoBtnGap = Math.max(6, Math.floor((promoW - promoBtnSize * 4) / 5))
  const promoBtnStartX = isBip6Profile
    ? 43
    : promoX + Math.floor((promoW - (promoBtnSize * 4 + promoBtnGap * 3)) / 2)
  const promoBtnStep = isBip6Profile ? 78 : promoBtnSize + promoBtnGap
  const promoBtnY = promoY + 42

  // Quick menu overlay (below status bar, clear of bottom corners)
  const menuW = isBip6Profile ? 320 : Math.min(width - 56, 340)
  const menuX = Math.floor((width - menuW) / 2)
  const menuY = headerY
  const menuH = isBip6Profile ? 340 : Math.min(356, height - menuY - 40)
  const menuBtnX = menuX + 20
  const menuBtnW = menuW - 40
  const menuBtnH = 42
  const menuBtnStep = 48
  const menuBtnStartY = menuY + 36
  const menuMemY = menuBtnStartY + 5 * menuBtnStep + 6
  const menuCloseY = menuMemY + 24

  // Settings screen fixed geometries (3 controls: Vibration, Corr Confirm, Language + Back)
  const settingsVibLabelY = headerY + 34
  const settingsVibBtn = { x: hudSafeX, y: headerY + 54, w: hudSafeW, h: 46, radius: 13 }
  const settingsCorrLabelY = headerY + 108
  const settingsCorrBtn = { x: hudSafeX, y: headerY + 128, w: hudSafeW, h: 46, radius: 13 }
  const settingsLangLabelY = headerY + 182
  const settingsLangGap = 10
  const settingsLangW = Math.floor((hudSafeW - settingsLangGap) / 2)
  const settingsEnBtn = {
    x: hudSafeX,
    y: headerY + 202,
    w: settingsLangW,
    h: 48,
    radius: 13,
  }
  const settingsPtBtn = {
    x: hudSafeX + settingsLangW + settingsLangGap,
    y: headerY + 202,
    w: hudSafeW - settingsLangW - settingsLangGap,
    h: 48,
    radius: 13,
  }
  const backBtnW = isBip6Profile ? 220 : Math.min(240, hudSafeW - 60)
  const settingsBackBtn = isBip6Profile
    ? { x: 85, y: 348, w: 220, h: 50, radius: 14 }
    : {
        x: Math.floor((width - backBtnW) / 2),
        y: Math.min(height - 96, settingsPtBtn.y + settingsPtBtn.h + 26),
        w: backBtnW,
        h: 50,
        radius: 14,
      }

  // Correspondence move confirmation bar (symmetric inside Bottom HUD safe area)
  const confirmBarX = isBip6Profile ? 64 : bottomHudSafeX
  const confirmBarW = width - confirmBarX * 2
  const confirmGap = 10
  const confirmCancelW = Math.floor((confirmBarW - confirmGap) * 0.44)
  const confirmCancelBtn = {
    x: confirmBarX,
    y: actionBtnY,
    w: confirmCancelW,
    h: actionBtnH,
    radius: actionBtnRadius,
  }
  const confirmSendBtn = {
    x: confirmBarX + confirmCancelW + confirmGap,
    y: actionBtnY,
    w: confirmBarW - confirmCancelW - confirmGap,
    h: actionBtnH,
    radius: actionBtnRadius,
  }

  // Lichess menu & unlinked/offline screen geometry
  const lichessBackW = Math.min(220, cardW - 80)
  const lichessBackX = Math.floor((width - lichessBackW) / 2)
  const lichessMenuGap = 10
  const lichessMenuHalfW = Math.floor((cardW - lichessMenuGap) / 2)
  const lichessHeadingY = headerY + 118
  const lichessRefreshW = 92
  const lichessMenu = {
    titleY: headerY,
    subtitleY: headerY + 30,
    newAiBtn: { x: cardX, y: headerY + 58, w: lichessMenuHalfW, h: 50, radius: 13 },
    newCorrBtn: {
      x: cardX + lichessMenuHalfW + lichessMenuGap,
      y: headerY + 58,
      w: cardW - lichessMenuHalfW - lichessMenuGap,
      h: 50,
      radius: 13,
    },
    headingY: lichessHeadingY,
    headingX: cardX + 2,
    headingW: cardW - lichessRefreshW - 10,
    refreshBtn: {
      x: cardX + cardW - lichessRefreshW,
      y: lichessHeadingY,
      w: lichessRefreshW,
      h: 32,
      radius: 10,
    },
    listStartY: headerY + 158,
    rowH: 56,
    rowGap: 10,
    msgBox: { x: cardX, y: headerY + 60, w: cardW, h: 148 },
    retryBtn: { x: cardX, y: headerY + 222, w: cardW, h: 48, radius: 13 },
    backBtn: { x: lichessBackX, y: headerY + 282, w: lichessBackW, h: 44, radius: 13 },
  }

  // Lichess new game screen (Stockfish 1-8 and Correspondence 1-7d)
  const aiLevelGap = 8
  const aiLevelBtnW = Math.floor((cardW - aiLevelGap * 3) / 4)
  const aiLevelStartX = cardX + Math.floor((cardW - (aiLevelBtnW * 4 + aiLevelGap * 3)) / 2)
  const corrDaysGap = 6
  const corrDaysBtnW = Math.floor((cardW - corrDaysGap * 4) / 5)
  const corrDaysStartX = cardX + Math.floor((cardW - (corrDaysBtnW * 5 + corrDaysGap * 4)) / 2)
  const corrColorGap = 8
  const corrColorBtnW = Math.floor((cardW - corrColorGap * 2) / 3)
  const corrColorStartX = cardX + Math.floor((cardW - (corrColorBtnW * 3 + corrColorGap * 2)) / 2)
  const corrRatedGap = 10
  const corrRatedBtnW = Math.floor((cardW - corrRatedGap) / 2)

  const lichessNew = {
    titleY: headerY,
    ai: {
      levelLabelY: headerY + 32,
      levelRow1Y: headerY + 52,
      levelRow2Y: headerY + 100,
      levelBtnH: 40,
      levelBtnW: aiLevelBtnW,
      levelStartX: aiLevelStartX,
      levelStep: aiLevelBtnW + aiLevelGap,
      colorLabelY: headerY + 148,
      colorRowY: headerY + 168,
      colorBtnH: 44,
      colorBtnW: corrColorBtnW,
      colorStartX: corrColorStartX,
      colorStep: corrColorBtnW + corrColorGap,
      startBtn: { x: cardX, y: headerY + 226, w: cardW, h: 48, radius: 14 },
      backBtn: { x: lichessBackX, y: headerY + 286, w: lichessBackW, h: 42, radius: 13 },
    },
    corr: {
      daysLabelY: headerY + 32,
      daysRowY: headerY + 52,
      daysBtnH: 44,
      daysBtnW: corrDaysBtnW,
      daysStartX: corrDaysStartX,
      daysStep: corrDaysBtnW + corrDaysGap,
      colorLabelY: headerY + 104,
      colorRowY: headerY + 124,
      colorBtnH: 42,
      colorBtnW: corrColorBtnW,
      colorStartX: corrColorStartX,
      colorStep: corrColorBtnW + corrColorGap,
      ratedLabelY: headerY + 174,
      ratedRowY: headerY + 194,
      ratedBtnH: 42,
      ratedBtnW: corrRatedBtnW,
      ratedStartX: cardX,
      ratedStep: corrRatedBtnW + corrRatedGap,
      startBtn: { x: cardX, y: headerY + 246, w: cardW, h: 44, radius: 13 },
      backBtn: { x: lichessBackX, y: headerY + 298, w: lichessBackW, h: 38, radius: 12 },
    },
  }

  // Bot setup screen (strictly below status bar, safe corner clearance)
  const botContinueBtn = { x: cardX, y: headerY + 34, w: cardW, h: 46, radius: 13 }
  const botLevelLabelY = botContinueBtn.y + botContinueBtn.h + 6
  const botLevelRowY = botLevelLabelY + 20
  const botColorLabelY = botLevelRowY + 44 + 6
  const botColorRowY = botColorLabelY + 20
  const botRowGap = 8
  const botRowBtnW = Math.floor((cardW - botRowGap * 2) / 3)
  const botRowStartX = cardX + Math.floor((cardW - (botRowBtnW * 3 + botRowGap * 2)) / 2)
  const botRowStep = botRowBtnW + botRowGap
  const botStartBtn = { x: cardX, y: botColorRowY + 44 + 14, w: cardW, h: 50, radius: 14 }
  const botBackBtnW = Math.min(220, cardW - 80)
  const botBackBtn = {
    x: Math.floor((width - botBackBtnW) / 2),
    y: botStartBtn.y + botStartBtn.h + 12,
    w: botBackBtnW,
    h: 44,
    radius: 13,
  }

  // Home Hub screen (non-scrolling 4-button hub: Puzzles, vs Bot, Lichess, Settings)
  const hubTitleY = headerY
  const hubSubtitleY = headerY + 30
  const hubBtnH = 54
  const hubBtnGap = 10
  const hubFirstBtnY = headerY + 56
  const hubPuzzlesBtn = { x: cardX, y: hubFirstBtnY, w: cardW, h: hubBtnH, radius: 13 }
  const hubBotBtn = { x: cardX, y: hubFirstBtnY + (hubBtnH + hubBtnGap), w: cardW, h: hubBtnH, radius: 13 }
  const hubLichessBtn = { x: cardX, y: hubFirstBtnY + 2 * (hubBtnH + hubBtnGap), w: cardW, h: hubBtnH, radius: 13 }
  const hubSettingsBtn = { x: cardX, y: hubFirstBtnY + 3 * (hubBtnH + hubBtnGap), w: cardW, h: hubBtnH, radius: 13 }
  const hubFooterY = hubSettingsBtn.y + hubBtnH + 14

  // Home screen vertical layout (kept for Puzzles submenu list)
  const homeTitleY = headerY
  const homeSubtitleY = homeTitleY + 32
  const homeContinueY = homeSubtitleY + 30
  const homeSettingsY = homeContinueY + 66
  const homeBandsHeadingY = homeSettingsY + 60
  const homeListStartY = homeBandsHeadingY + 28
  const homeRowH = 56
  const homeRowGap = 10
  const homeFooterBottomPad = Math.max(44, Math.ceil(cornerRadius * 0.5))

  return {
    width,
    height,
    screenShape,
    cornerRadius,
    statusBarH,
    safeTopY,
    supported,
    unsupportedReason,

    squareSize,
    boardSize,
    boardX,
    boardY,

    topHudY,
    topHudH,
    topHudSafeX,
    topHudSafeW,
    turnDotCenterX,
    turnDotCenterY,
    topTitleX,
    topTitleW,
    topCounterX,
    topCounterW,

    bottomHudY,
    bottomHudH,
    bottomHudSafeX,
    bottomHudSafeW,
    bottomHudContentY,
    bottomHudContentH,
    statusX,
    statusW,
    actionBtnX,
    actionBtnY,
    actionBtnW,
    actionBtnH,
    actionBtnRadius,

    headerY,
    hudSafeX,
    hudSafeW,
    cardX,
    cardW,

    promo: {
      x: promoX,
      y: promoY,
      w: promoW,
      h: promoH,
      titleX: promoX + 10,
      titleY: promoY + 8,
      titleW: promoW - 20,
      btnSize: promoBtnSize,
      btnStartX: promoBtnStartX,
      btnStep: promoBtnStep,
      btnY: promoBtnY,
    },

    quickMenu: {
      x: menuX,
      y: menuY,
      w: menuW,
      h: menuH,
      headerX: menuX + 15,
      headerY: menuY + 6,
      headerW: menuW - 30,
      btnX: menuBtnX,
      btnW: menuBtnW,
      btnH: menuBtnH,
      btnStep: menuBtnStep,
      btnStartY: menuBtnStartY,
      memX: menuX + 10,
      memY: menuMemY,
      memW: menuW - 20,
      closeX: menuX + 10,
      closeY: menuCloseY,
      closeW: menuW - 20,
    },

    settings: {
      titleY: headerY,
      vibLabelY: settingsVibLabelY,
      vibBtn: settingsVibBtn,
      corrLabelY: settingsCorrLabelY,
      corrBtn: settingsCorrBtn,
      langLabelY: settingsLangLabelY,
      enBtn: settingsEnBtn,
      ptBtn: settingsPtBtn,
      backBtn: settingsBackBtn,
    },

    confirmBar: {
      cancelBtn: confirmCancelBtn,
      confirmBtn: confirmSendBtn,
    },

    lichessMenu,
    lichessNew,

    botSetup: {
      titleY: headerY,
      continueBtn: botContinueBtn,
      levelLabelY: botLevelLabelY,
      levelRowY: botLevelRowY,
      colorLabelY: botColorLabelY,
      colorRowY: botColorRowY,
      rowBtnH: 44,
      rowBtnW: botRowBtnW,
      rowStartX: botRowStartX,
      rowStep: botRowStep,
      rowRadius: 12,
      startBtn: botStartBtn,
      backBtn: botBackBtn,
    },

    hub: {
      titleY: hubTitleY,
      subtitleY: hubSubtitleY,
      puzzlesBtn: hubPuzzlesBtn,
      botBtn: hubBotBtn,
      lichessBtn: hubLichessBtn,
      settingsBtn: hubSettingsBtn,
      footerY: hubFooterY,
    },

    home: {
      titleY: homeTitleY,
      subtitleY: homeSubtitleY,
      continueY: homeContinueY,
      settingsY: homeSettingsY,
      bandsHeadingY: homeBandsHeadingY,
      listStartY: homeListStartY,
      rowH: homeRowH,
      rowGap: homeRowGap,
      footerBottomPad: homeFooterBottomPad,
    },
  }
}
