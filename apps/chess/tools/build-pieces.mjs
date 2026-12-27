#!/usr/bin/env node
/**
 * Procedurally generates 12 original geometric chess piece SVGs (MIT License,
 * designed for high legibility on Zepp OS AMOLED displays), renders them to
 * RGBA PNGs sized natively to each target's SQUARE_SIZE into:
 *   - assets/pieces/           (canonical 38x38 baseline)
 *   - assets/square-390/pieces/ (38x38 for 390x450 square watches)
 *   - assets/square-432/pieces/ (45x45 for 432x514 square watches)
 * and generates the circular ZeChess icons:
 *   - assets/square-{390,432}/icon.png (248x248: 240x240 inner circle + 4px transparent safe area)
 *   - assets/store-icon-240.png        (240x240: circular, transparent outside, no extra margin)
 *
 * Zero external downloads, zero third-party asset dependencies.
 *
 * Usage:
 *   node tools/build-pieces.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'
import { computeLayout } from '../lib/layout.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.resolve(__dirname, '..')

const OUT_CANONICAL = path.join(APP_ROOT, 'assets', 'pieces')

const TARGET_SPECS = [
  {
    name: 'square-390',
    squareSize: computeLayout({
      width: 390,
      height: 450,
      screenShape: 0,
      rAngle: 86,
      statusBarHeight: 64,
    }).squareSize, // 38
  },
  {
    name: 'square-432',
    squareSize: computeLayout({
      width: 432,
      height: 514,
      screenShape: 0,
      rAngle: 106,
      statusBarHeight: 64,
    }).squareSize, // 45
  },
]

const PIECE_CODES = [
  'wP', 'wN', 'wB', 'wR', 'wQ', 'wK',
  'bP', 'bN', 'bB', 'bR', 'bQ', 'bK',
]

const CANONICAL_PIECE_SIZE = TARGET_SPECS[0].squareSize
const ICON_SIZE = 248
const ICON_SAFE_MARGIN = 4
const STORE_ICON_SIZE = 240

const PALETTES = {
  w: {
    fill: '#ffffff',
    stroke: '#1a1917',
    detail: '#1a1917',
    accent: '#e6e2da',
    eye: '#1a1917',
  },
  b: {
    fill: '#22201e',
    stroke: '#11100f',
    detail: '#ece8e0',
    accent: '#34312e',
    eye: '#ece8e0',
  },
}

/**
 * Returns inner SVG markup (48x48 viewBox) for each original geometric piece.
 */
function buildPieceInner(type, p) {
  const baseStroke = `fill="${p.fill}" stroke="${p.stroke}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"`
  const detailLine = `fill="none" stroke="${p.detail}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"`

  switch (type) {
    case 'P':
      return `
  <g ${baseStroke}>
    <path d="M12 41 H36 C36 36.5 32.5 34 29.5 33 L27.5 23.5 H20.5 L18.5 33 C15.5 34 12 36.5 12 41 Z"/>
    <rect x="17.5" y="21" width="13" height="3.2" rx="1.6"/>
    <circle cx="24" cy="14.5" r="6.2"/>
  </g>
  <line x1="15.5" y1="37.5" x2="32.5" y2="37.5" ${detailLine}/>`

    case 'R':
      return `
  <g ${baseStroke}>
    <path d="M11 41 H37 V36.5 H33.5 L32 21 H16 L14.5 36.5 H11 Z"/>
    <path d="M13 10 H18.5 V14 H21.5 V10 H26.5 V14 H29.5 V10 H35 V18.5 L32 21 H16 L13 18.5 Z"/>
  </g>
  <line x1="15.5" y1="36.5" x2="32.5" y2="36.5" ${detailLine}/>
  <line x1="16.5" y1="21.5" x2="31.5" y2="21.5" ${detailLine}/>`

    case 'N':
      return `
  <g ${baseStroke}>
    <path d="M11 41 H37 C37 37 35 34 34 29 C33 22 34.5 14.5 28.5 10.5 C26.5 9.2 24.5 8.5 23 8.5 L21 6 L19.5 9.5 C16.5 11.5 13.5 15.5 11 20.5 C10 22.5 11.2 24.8 13.4 24.8 C15.4 24.8 18 23.2 20.5 22 C20.5 25.5 17 29.5 14 33 C12 35.2 11 37.8 11 41 Z"/>
  </g>
  <circle cx="19" cy="15.2" r="1.5" fill="${p.eye}"/>
  <path d="M27.5 13 C30.5 16.5 30.5 23.5 29.5 31" ${detailLine}/>
  <line x1="14" y1="37.5" x2="34" y2="37.5" ${detailLine}/>`

    case 'B':
      return `
  <g ${baseStroke}>
    <path d="M11 41 H37 C36 37 33 35.5 29 35.5 H19 C15 35.5 12 37 11 41 Z"/>
    <path d="M18 35.5 C17.5 31.5 15.5 28 15.5 23.5 C15.5 17.5 19.5 13 24 10.5 C28.5 13 32.5 17.5 32.5 23.5 C32.5 28 30.5 31.5 30 35.5 Z"/>
    <circle cx="24" cy="7.5" r="2.6"/>
  </g>
  <line x1="20.5" y1="22.5" x2="27.5" y2="16.5" ${detailLine}/>
  <line x1="18.5" y1="31.5" x2="29.5" y2="31.5" ${detailLine}/>`

    case 'Q':
      return `
  <g ${baseStroke}>
    <path d="M11 41 H37 L35.5 35.5 H12.5 Z"/>
    <path d="M13 35.5 L9.5 15.5 L17.5 24 L24 12 L30.5 24 L38.5 15.5 L35 35.5 Z"/>
    <circle cx="9.5" cy="13" r="2.2"/>
    <circle cx="16.5" cy="10.5" r="2.2"/>
    <circle cx="24" cy="9" r="2.4"/>
    <circle cx="31.5" cy="10.5" r="2.2"/>
    <circle cx="38.5" cy="13" r="2.2"/>
  </g>
  <line x1="14.5" y1="35.5" x2="33.5" y2="35.5" ${detailLine}/>
  <line x1="15.5" y1="31.5" x2="32.5" y2="31.5" ${detailLine}/>`

    case 'K':
      return `
  <g ${baseStroke}>
    <path d="M22.2 6 H25.8 V9.5 H29.2 V13 H25.8 V16.5 H22.2 V13 H18.8 V9.5 H22.2 Z"/>
    <path d="M11 41 H37 L35.5 35.5 H12.5 Z"/>
    <path d="M13.5 35.5 C10.5 29.5 9.5 22.5 13 18.5 C15.8 15.5 20.5 16.5 24 20.5 C27.5 16.5 32.2 15.5 35 18.5 C38.5 22.5 37.5 29.5 34.5 35.5 Z"/>
  </g>
  <line x1="24" y1="20.5" x2="24" y2="31.5" ${detailLine}/>
  <line x1="15" y1="35.5" x2="33" y2="35.5" ${detailLine}/>
  <line x1="16" y1="31.5" x2="32" y2="31.5" ${detailLine}/>`

    default:
      throw new Error(`Unknown piece type: ${type}`)
  }
}

function buildPieceSvg(code) {
  const color = code[0]
  const type = code[1]
  const palette = PALETTES[color]
  const inner = buildPieceInner(type, palette)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">${inner}
</svg>`
}

const ICON_FONT_FILES = [
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
  '/Library/Fonts/Arial Bold.ttf',
  'C:/Windows/Fonts/arialbd.ttf',
].filter((file) => fs.existsSync(file))

function renderSvgToPng(svgContent, width, useFont = false) {
  const options = {
    fitTo: {
      mode: 'width',
      value: width,
    },
    background: 'rgba(0, 0, 0, 0)',
  }
  if (useFont) {
    options.font = { fontFiles: ICON_FONT_FILES, loadSystemFonts: false }
  }
  const resvg = new Resvg(svgContent, options)
  const rendered = resvg.render()
  return rendered.asPng()
}

function buildAppIconSvg(size, margin = 0) {
  const innerSize = size - margin * 2
  const scale = innerSize / 100
  const center = size / 2
  const radius = innerSize / 2

  const squares = []
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const fill = (row + col) % 2 === 0 ? '#f0d9b5' : '#b58863'
      squares.push(`<rect x="${col * 12.5}" y="${row * 12.5}" width="12.5" height="12.5" fill="${fill}"/>`)
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <defs>
    <clipPath id="r"><circle cx="${center}" cy="${center}" r="${radius}"/></clipPath>
  </defs>
  <g clip-path="url(#r)">
    <g transform="translate(${margin}, ${margin}) scale(${scale})">
      ${squares.join('\n      ')}
      <rect x="5" y="37" width="90" height="26" rx="13" fill="#161512"/>
      <text x="50" y="55.5" font-family="DejaVu Sans, Arial, sans-serif" font-weight="bold" font-size="15.5" fill="#f0ece4" text-anchor="middle">ZeChess</text>
    </g>
  </g>
</svg>`
}

async function main() {
  fs.mkdirSync(OUT_CANONICAL, { recursive: true })

  const svgsByCode = {}
  for (const code of PIECE_CODES) {
    svgsByCode[code] = buildPieceSvg(code)
  }

  const iconSvg = buildAppIconSvg(ICON_SIZE, ICON_SAFE_MARGIN)
  const storeIconSvg = buildAppIconSvg(STORE_ICON_SIZE, 0)
  const iconPng = renderSvgToPng(iconSvg, ICON_SIZE, true)
  const storeIconPng = renderSvgToPng(storeIconSvg, STORE_ICON_SIZE, true)
  const storeIconPath = path.join(APP_ROOT, 'assets', 'store-icon-240.png')
  fs.writeFileSync(storeIconPath, storeIconPng)
  console.log(
    `Store icon assets/store-icon-240.png: ${STORE_ICON_SIZE}x${STORE_ICON_SIZE} (${storeIconPng.length} B)`
  )

  // Write canonical 38x38 PNGs
  let canonicalBytes = 0
  for (const code of PIECE_CODES) {
    const png = renderSvgToPng(svgsByCode[code], CANONICAL_PIECE_SIZE)
    fs.writeFileSync(path.join(OUT_CANONICAL, `${code}.png`), png)
    canonicalBytes += png.length
  }
  console.log(
    `Canonical assets/pieces/: ${PIECE_CODES.length} PNGs @ ${CANONICAL_PIECE_SIZE}x${CANONICAL_PIECE_SIZE} (${(canonicalBytes / 1024).toFixed(1)} KB)`
  )

  // Write per-target native-size PNGs + icon.png
  for (const spec of TARGET_SPECS) {
    const outPieces = path.join(APP_ROOT, 'assets', spec.name, 'pieces')
    const outIcon = path.join(APP_ROOT, 'assets', spec.name, 'icon.png')
    fs.mkdirSync(outPieces, { recursive: true })

    let targetBytes = 0
    for (const code of PIECE_CODES) {
      const png = renderSvgToPng(svgsByCode[code], spec.squareSize)
      fs.writeFileSync(path.join(outPieces, `${code}.png`), png)
      targetBytes += png.length
    }
    fs.writeFileSync(outIcon, iconPng)
    console.log(
      `Target assets/${spec.name}/: ${PIECE_CODES.length} PNGs @ ${spec.squareSize}x${spec.squareSize} (${(targetBytes / 1024).toFixed(1)} KB) + icon.png ${ICON_SIZE}x${ICON_SIZE} (${iconPng.length} B)`
    )
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
