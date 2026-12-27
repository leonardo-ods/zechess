import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import {
  ChessEngine,
  START_FEN,
  WHITE,
  BLACK,
  QUEEN,
  ROOK,
  BISHOP,
  KNIGHT,
  algToSquare,
  squareToAlg,
  moveToUci,
} from '../lib/chess-engine.js'
import { PIECE_IMAGE_BY_OFFSET, SQUARE_SIZE } from '../shared/constants.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.resolve(__dirname, '..')

function perft(engine, depth) {
  if (depth === 0) return 1
  const buf = new Int32Array(256)
  const count = engine.generateLegalMoves(buf)
  if (depth === 1) return count
  let nodes = 0
  for (let i = 0; i < count; i++) {
    engine.makeMove(buf[i])
    nodes += perft(engine, depth - 1)
    engine.unmakeMove()
  }
  return nodes
}

test('FEN parsing and round-trip serialization', () => {
  const engine = new ChessEngine()
  assert.equal(engine.toFen(), START_FEN)
  assert.equal(engine.turn, WHITE)
  assert.equal(engine.isInCheck(), false)
  assert.equal(engine.isCheckmate(), false)
  assert.equal(engine.isStalemate(), false)

  const customFen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
  engine.loadFen(customFen)
  assert.equal(engine.toFen(), customFen)
})

test('Initial position has 20 legal moves and matches standard Perft(1..3)', () => {
  const engine = new ChessEngine()
  assert.equal(perft(engine, 1), 20)
  assert.equal(perft(engine, 2), 400)
  assert.equal(perft(engine, 3), 8902)
  assert.equal(engine.toFen(), START_FEN)
})

test('Kiwipete position matches standard Perft(1..2) (castling, pins, captures, promos)', () => {
  const kiwipete = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
  const engine = new ChessEngine(kiwipete)
  assert.equal(perft(engine, 1), 48)
  assert.equal(perft(engine, 2), 2039)
  assert.equal(engine.toFen(), kiwipete)
})

test('Check, checkmate (Fools mate), and stalemate detection', () => {
  const engine = new ChessEngine()
  assert.ok(engine.makeUciMove('f2f3'))
  assert.ok(engine.makeUciMove('e7e5'))
  assert.ok(engine.makeUciMove('g2g4'))
  assert.ok(engine.makeUciMove('d8h4'))

  assert.equal(engine.turn, WHITE)
  assert.equal(engine.isInCheck(), true)
  assert.equal(engine.isCheckmate(), true)
  assert.equal(engine.isStalemate(), false)
  assert.equal(engine.getLegalUciMoves().length, 0)

  // Stalemate: Black king on h8, White Q on f7, White K on g6
  engine.loadFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')
  assert.equal(engine.isInCheck(), false)
  assert.equal(engine.isCheckmate(), false)
  assert.equal(engine.isStalemate(), true)
  assert.equal(engine.getLegalUciMoves().length, 0)
})

test('Castling: legal execution, attack checks, rights revocation, and unmakeMove', () => {
  // Both castles legal for White
  const engine = new ChessEngine('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
  const moves = engine.getLegalUciMoves()
  assert.ok(moves.includes('e1g1'), 'White kingside castle should be legal')
  assert.ok(moves.includes('e1c1'), 'White queenside castle should be legal')

  // Execute white kingside castle and check rook moved h1 -> f1
  const beforeFen = engine.toFen()
  assert.ok(engine.makeUciMove('e1g1'))
  assert.equal(engine.board[algToSquare('g1')], 6)
  assert.equal(engine.board[algToSquare('f1')], 4)
  assert.equal(engine.board[algToSquare('h1')], 0)
  assert.equal(engine.castling & 3, 0, 'White castling rights cleared')

  // Unmake restores exact FEN
  engine.unmakeMove()
  assert.equal(engine.toFen(), beforeFen)

  // Castling blocked when passing through attacked square (black rook on f8 attacks f1)
  engine.loadFen('5r1k/8/8/8/8/8/8/R3K2R w KQ - 0 1')
  const blockedPass = engine.getLegalUciMoves()
  assert.equal(blockedPass.includes('e1g1'), false, 'Cannot castle through check on f1')
  assert.equal(blockedPass.includes('e1c1'), true, 'Queenside castle remains legal')

  // Castling blocked when currently in check (black rook on e8)
  engine.loadFen('4r2k/8/8/8/8/8/8/R3K2R w KQ - 0 1')
  const blockedInCheck = engine.getLegalUciMoves()
  assert.equal(blockedInCheck.includes('e1g1'), false)
  assert.equal(blockedInCheck.includes('e1c1'), false)

  // Capturing an unmoved rook clears that side's castling right
  engine.loadFen('r3k2r/8/8/8/8/8/6B1/4K3 w kq - 0 1')
  assert.ok(engine.makeUciMove('g2a8'))
  assert.equal(engine.toFen().split(' ')[2], 'k', 'Black queenside right revoked on a8 capture')
})

test('En passant: normal capture, unmake, and horizontal pin illegality', () => {
  // Normal white en passant capture
  const engine = new ChessEngine('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1')
  assert.ok(engine.getLegalUciMoves().includes('e5d6'))
  const beforeFen = engine.toFen()
  assert.ok(engine.makeUciMove('e5d6'))
  assert.equal(engine.board[algToSquare('d6')], 1, 'White pawn lands on d6')
  assert.equal(engine.board[algToSquare('d5')], 0, 'Captured black pawn removed from d5')
  engine.unmakeMove()
  assert.equal(engine.toFen(), beforeFen)

  // Classic horizontal discovered check: removing e5 & d5 exposes white K on a5 to black R on h5
  engine.loadFen('7k/8/8/K2pP2r/8/8/8/8 w - d6 0 1')
  assert.equal(
    engine.getLegalUciMoves().includes('e5d6'),
    false,
    'Horizontal-pinned en passant must be illegal'
  )
})

test('Promotion: all 4 piece types, capture promotion, needsPromotion, and unmake', () => {
  const engine = new ChessEngine('3rk3/4P3/8/8/8/8/8/4K3 w - - 0 1')
  const e7 = algToSquare('e7')
  const e8 = algToSquare('e8')
  const d8 = algToSquare('d8')

  assert.equal(engine.needsPromotion(e7, e8), false, 'e8 is occupied by black king')
  assert.equal(engine.needsPromotion(e7, d8), true, 'e7xd8 is a legal capture promotion')

  const moves = engine.getLegalUciMoves().filter((u) => u.startsWith('e7d8'))
  assert.deepEqual(moves.sort(), ['e7d8b', 'e7d8n', 'e7d8q', 'e7d8r'])

  const beforeFen = engine.toFen()
  const m = engine.makeUciMove('e7d8n')
  assert.ok(m)
  assert.equal(moveToUci(m), 'e7d8n')
  assert.equal(engine.board[d8], KNIGHT)
  assert.equal(engine.turn, BLACK)
  engine.unmakeMove()
  assert.equal(engine.toFen(), beforeFen)

  // Verify quiet promotion with queen/rook/bishop/knight
  engine.loadFen('7k/P7/8/8/8/8/8/4K3 w - - 0 1')
  assert.equal(engine.needsPromotion(algToSquare('a7'), algToSquare('a8')), true)
  assert.ok(engine.makeUciMove('a7a8q'))
  assert.equal(engine.board[algToSquare('a8')], QUEEN)
  assert.equal(engine.isInCheck(), true)
  engine.unmakeMove()
  assert.ok(engine.makeUciMove('a7a8r'))
  assert.equal(engine.board[algToSquare('a8')], ROOK)
  engine.unmakeMove()
  assert.ok(engine.makeUciMove('a7a8b'))
  assert.equal(engine.board[algToSquare('a8')], BISHOP)
})

test('Coordinate conversions squareToAlg / algToSquare round-trip all 64 squares', () => {
  for (let sq = 0; sq < 64; sq++) {
    const alg = squareToAlg(sq)
    assert.equal(algToSquare(alg), sq)
  }
  assert.equal(algToSquare('a8'), 0)
  assert.equal(algToSquare('h8'), 7)
  assert.equal(algToSquare('a1'), 56)
  assert.equal(algToSquare('h1'), 63)
})

test(`Static PIECE_IMAGE_BY_OFFSET table maps all 12 pieces to existing native per-target PNGs`, () => {
  assert.equal(PIECE_IMAGE_BY_OFFSET.length, 13)
  assert.equal(PIECE_IMAGE_BY_OFFSET[6], '')
  const targetExpectations = [
    { dir: 'square-390', size: SQUARE_SIZE },
    { dir: 'square-432', size: 45 },
  ]
  for (let p = -6; p <= 6; p++) {
    if (p === 0) continue
    const rel = PIECE_IMAGE_BY_OFFSET[p + 6]
    assert.ok(rel.startsWith('pieces/') && rel.endsWith('.png'))
    const canonicalPath = path.join(APP_ROOT, 'assets', rel)
    assert.ok(fs.existsSync(canonicalPath), `Missing assets/${rel}`)
    for (const target of targetExpectations) {
      const targetPath = path.join(APP_ROOT, 'assets', target.dir, rel)
      assert.ok(fs.existsSync(targetPath), `Missing assets/${target.dir}/${rel}`)
      const hdr = fs.readFileSync(targetPath).subarray(0, 24)
      assert.equal(
        hdr.readUInt32BE(16),
        target.size,
        `assets/${target.dir}/${rel} PNG width must match ${target.size}`
      )
      assert.equal(
        hdr.readUInt32BE(20),
        target.size,
        `assets/${target.dir}/${rel} PNG height must match ${target.size}`
      )
    }
  }
  for (const target of targetExpectations) {
    assert.ok(fs.existsSync(path.join(APP_ROOT, 'assets', target.dir, 'icon.png')))
  }
})

function paethPredictor(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  if (pb <= pc) return b
  return c
}

function decodeRgbaPng(buf) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  assert.ok(buf.subarray(0, 8).equals(sig), 'Invalid PNG signature')

  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  const idatChunks = []

  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset)
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii')
    const data = buf.subarray(offset + 8, offset + 8 + length)
    offset += 12 + length

    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idatChunks.push(data)
    } else if (type === 'IEND') {
      break
    }
  }

  assert.equal(bitDepth, 8, 'Expected 8-bit PNG')
  assert.equal(colorType, 6, 'Expected RGBA PNG (colorType=6)')

  const bpp = 4
  const stride = width * bpp
  const raw = zlib.inflateSync(Buffer.concat(idatChunks))
  assert.equal(raw.length, height * (1 + stride), 'Unexpected inflated PNG size')

  const pixels = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (1 + stride)]
    const srcStart = y * (1 + stride) + 1
    const dstStart = y * stride
    for (let x = 0; x < stride; x++) {
      const val = raw[srcStart + x]
      const a = x >= bpp ? pixels[dstStart + x - bpp] : 0
      const b = y > 0 ? pixels[dstStart - stride + x] : 0
      const c = x >= bpp && y > 0 ? pixels[dstStart - stride + x - bpp] : 0
      let recon = val
      if (filter === 1) recon = (val + a) & 0xff
      else if (filter === 2) recon = (val + b) & 0xff
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff
      else if (filter !== 0) throw new Error(`Unsupported PNG filter: ${filter}`)
      pixels[dstStart + x] = recon
    }
  }

  return { width, height, bitDepth, colorType, pixels }
}

test('App icons match Zepp circular specs (248px w/ 4px safe area, 240px store icon)', () => {
  const icon390Buf = fs.readFileSync(path.join(APP_ROOT, 'assets', 'square-390', 'icon.png'))
  const icon432Buf = fs.readFileSync(path.join(APP_ROOT, 'assets', 'square-432', 'icon.png'))
  const storeBuf = fs.readFileSync(path.join(APP_ROOT, 'assets', 'store-icon-240.png'))

  assert.ok(icon390Buf.equals(icon432Buf), 'square-390 and square-432 icon.png must be identical')

  const icon = decodeRgbaPng(icon390Buf)
  const store = decodeRgbaPng(storeBuf)

  assert.equal(icon.width, 248)
  assert.equal(icon.height, 248)
  assert.equal(store.width, 240)
  assert.equal(store.height, 240)

  const alphaAt = (img, x, y) => img.pixels[(y * img.width + x) * 4 + 3]

  // Outer 4px safe area on packaged icon.png must be completely transparent
  for (let y = 0; y < 248; y++) {
    for (let x = 0; x < 248; x++) {
      if (x < 4 || x >= 244 || y < 4 || y >= 244) {
        assert.equal(alphaAt(icon, x, y), 0, `Safe area pixel (${x},${y}) must be transparent`)
      }
    }
  }

  // Corners inside the 240x240 bounding box but outside the circle must be transparent
  for (const [x, y] of [[10, 10], [237, 10], [10, 237], [237, 237]]) {
    assert.equal(alphaAt(icon, x, y), 0, `icon.png outer corner (${x},${y}) must be transparent`)
  }
  for (const [x, y] of [[124, 124], [124, 5], [124, 242], [5, 124], [242, 124]]) {
    assert.equal(alphaAt(icon, x, y), 255, `icon.png interior (${x},${y}) must be opaque`)
  }

  // Store icon must be circular 240x240 with transparent corners and opaque interior
  for (const [x, y] of [[0, 0], [239, 0], [0, 239], [239, 239]]) {
    assert.equal(alphaAt(store, x, y), 0, `store-icon corner (${x},${y}) must be transparent`)
  }
  for (const [x, y] of [[120, 120], [120, 1], [120, 238], [1, 120], [238, 120]]) {
    assert.equal(alphaAt(store, x, y), 255, `store-icon interior (${x},${y}) must be opaque`)
  }

  // Inner 240x240 region of icon.png must match store-icon-240.png pixel-for-pixel
  for (let y = 0; y < 240; y++) {
    const iconRowStart = ((y + 4) * 248 + 4) * 4
    const storeRowStart = y * 240 * 4
    const iconRow = icon.pixels.subarray(iconRowStart, iconRowStart + 240 * 4)
    const storeRow = store.pixels.subarray(storeRowStart, storeRowStart + 240 * 4)
    assert.ok(iconRow.equals(storeRow), `Row ${y} mismatch between icon.png inner 240x240 and store-icon-240.png`)
  }
})

test('generatePseudoCaptures matches captures, en passant, and Q/N promotions from generatePseudoMoves', () => {
  const fens = [
    'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
    '7k/8/8/K2pP2r/8/8/8/8 w - d6 0 1',
    '3rk3/4P3/8/8/8/8/8/4K3 w - - 0 1',
  ]
  const full = new Int32Array(256)
  const caps = new Int32Array(256)
  for (const fen of fens) {
    const e = new ChessEngine(fen)
    const fc = e.generatePseudoMoves(full)
    const cc = e.generatePseudoCaptures(caps)
    const expected = new Set()
    for (let i = 0; i < fc; i++) {
      const m = full[i]
      const flags = (m >> 15) & 7
      const promo = (m >> 12) & 7
      if (((flags & 1) !== 0 && (promo === 0 || promo === 5 || promo === 2)) || promo === 5 || promo === 2) {
        expected.add(moveToUci(m))
      }
    }
    const actual = new Set()
    for (let i = 0; i < cc; i++) actual.add(moveToUci(caps[i]))
    assert.deepEqual([...actual].sort(), [...expected].sort(), `capture gen mismatch for ${fen}`)
  }
})
