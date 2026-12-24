import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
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
