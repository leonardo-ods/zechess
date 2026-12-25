#!/usr/bin/env node
/**
 * Converts square-watch screenshots in docs/screenshots/ (390x450) into
 * Zepp App Store screenshots (360x360 PNG with transparent background) in
 * docs/store-screenshots/ — kept outside apps/chess/dist/ so `zeus build`
 * never deletes them and never bundles them into .zpk packages.
 *
 * Usage:
 *   node apps/chess/tools/build-store-screenshots.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..')

const SRC_DIR = path.join(REPO_ROOT, 'docs', 'screenshots')
const OUT_DIR = path.join(REPO_ROOT, 'docs', 'store-screenshots')

const CANVAS_SIZE = 360
const IMG_WIDTH = 312
const IMG_HEIGHT = 360
const OFFSET_X = (CANVAS_SIZE - IMG_WIDTH) / 2 // 24

function renderCenteredScreenshot(inputPath) {
  const base64 = fs.readFileSync(inputPath).toString('base64')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" viewBox="0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}">
  <image href="data:image/png;base64,${base64}" x="${OFFSET_X}" y="0" width="${IMG_WIDTH}" height="${IMG_HEIGHT}" preserveAspectRatio="xMidYMid meet"/>
</svg>`

  const resvg = new Resvg(svg, {
    fitTo: {
      mode: 'width',
      value: CANVAS_SIZE,
    },
    background: 'rgba(0, 0, 0, 0)',
  })

  return resvg.render().asPng()
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true })

  const files = fs
    .readdirSync(SRC_DIR)
    .filter((f) => f.toLowerCase().endsWith('.png'))
    .sort()

  if (files.length === 0) {
    console.error(`No PNG files found in ${SRC_DIR}`)
    process.exit(1)
  }

  for (const file of files) {
    const srcPath = path.join(SRC_DIR, file)
    const outPath = path.join(OUT_DIR, file)
    const png = renderCenteredScreenshot(srcPath)
    fs.writeFileSync(outPath, png)
    console.log(`Generated docs/store-screenshots/${file}: ${CANVAS_SIZE}x${CANVAS_SIZE} (${png.length} B)`)
  }
}

main()
