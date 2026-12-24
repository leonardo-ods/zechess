/**
 * Compact, zero-allocation-friendly offline chess bot engine
 * (QuickJS & Node compatible, zero external deps, zero BigInt).
 *
 * Features:
 * - 3 calibrated levels: easy (~600), medium (~1000), hard (~1400-1500)
 * - PeSTO tapered evaluation (MG + EG piece-square tables)
 * - Deterministic 2x32-bit Zobrist hashing + lazy 4,096-entry Transposition Table (~64 KB)
 * - Negamax Alpha-Beta, MVV-LVA + Killer Moves + PV ordering, Quiescence Search
 * - Iterative deepening with time budget and time-sliced async execution for QuickJS
 */

import {
  EMPTY,
  PAWN,
  KNIGHT,
  BISHOP,
  ROOK,
  QUEEN,
  KING,
  WHITE,
  FLAG_CAPTURE,
  FLAG_EP,
  moveFrom,
  moveTo,
  movePromo,
  moveFlags,
  moveToUci,
} from './chess-engine.js'
import { hashPositionKey } from './game-session.js'
import { lookupBookMove } from './opening-book.js'

export const BOT_LEVEL_CONFIG = {
  easy: { maxDepth: 1, timeBudgetMs: 400, qDepth: 1, noiseCp: 140, bookChance: 0.4 },
  medium: { maxDepth: 3, timeBudgetMs: 1200, qDepth: 4, noiseCp: 20, bookChance: 0.85 },
  hard: { maxDepth: 6, timeBudgetMs: 3000, qDepth: 6, noiseCp: 0, bookChance: 1.0 },
}

const MAX_CHECK_EXTENSIONS = 2
const DEPTH1_SAFETY_MAX_NODES = 4000
const DELTA_MARGIN_CP = 200
const HISTORY_CAP = 100000

const MATE_SCORE = 30000
const MATE_THRESHOLD = 28000
const INF_SCORE = 32000

const MAX_SEARCH_PLY = 24
const BUF_STRIDE = 256

const TT_SIZE = 4096
const TT_MASK = TT_SIZE - 1
const TT_FLAG_NONE = 0
const TT_FLAG_EXACT = 1
const TT_FLAG_LOWER = 2
const TT_FLAG_UPPER = 3

// PeSTO material values (indexed by piece type 0..6: EMPTY, P, N, B, R, Q, K)
const MG_VALUE = new Int16Array([0, 82, 337, 365, 477, 1025, 0])
const EG_VALUE = new Int16Array([0, 94, 281, 297, 512, 936, 0])
const PHASE_INC = new Uint8Array([0, 0, 1, 1, 2, 4, 0])
const MVV_VAL = new Int16Array([0, 100, 320, 330, 500, 900, 20000])

// Standard PeSTO piece-square tables (row-major: a8=0 .. h1=63, White perspective).
// Black mirrors vertically using (sq ^ 56).
const MG_PAWN = new Int16Array([
    0,   0,   0,   0,   0,   0,   0,   0,
   98, 134,  61,  95,  68, 126,  34, -11,
   -6,   7,  26,  31,  65,  56,  25, -20,
  -14,  13,   6,  21,  23,  12,  17, -23,
  -27,  -2,  -5,  12,  17,   6,  10, -25,
  -26,  -4,  -4, -10,   3,   3,  33, -12,
  -35,  -1, -20, -23, -15,  24,  38, -22,
    0,   0,   0,   0,   0,   0,   0,   0,
])
const EG_PAWN = new Int16Array([
    0,   0,   0,   0,   0,   0,   0,   0,
  178, 173, 158, 134, 147, 132, 165, 187,
   94, 100,  85,  67,  56,  53,  82,  84,
   32,  24,  13,   5,  -2,   4,  17,  17,
   13,   9,  -3,  -7,  -7,  -8,   3,  -1,
    4,   7,  -6,   1,   0,  -5,  -1,  -8,
   13,   8,   8,  10,  13,   0,   2,  -7,
    0,   0,   0,   0,   0,   0,   0,   0,
])
const MG_KNIGHT = new Int16Array([
 -167, -89, -34, -49,  61, -97, -15,-107,
  -73, -41,  72,  36,  23,  62,   7, -17,
  -47,  60,  37,  65,  84, 129,  73,  44,
   -9,  17,  19,  53,  37,  69,  18,  22,
  -13,   4,  16,  13,  28,  19,  21,  -8,
  -23,  -9,  12,  10,  19,  17,  25, -16,
  -29, -53, -12,  -3,  -1,  18, -14, -19,
 -105, -21, -58, -33, -17, -28, -19, -23,
])
const EG_KNIGHT = new Int16Array([
  -58, -38, -13, -28, -31, -27, -63, -99,
  -25,  -8, -25,  -2,  -9, -25, -24, -52,
  -24, -20,  10,   9,  -1,  -9, -19, -41,
  -17,   3,  22,  22,  22,  11,   8, -18,
  -18,  -6,  16,  25,  16,  17,   4, -18,
  -23,  -3,  -1,  15,  10,  -3, -20, -22,
  -42, -20, -10,  -5,  -2, -20, -23, -44,
  -29, -51, -23, -15, -22, -18, -50, -64,
])
const MG_BISHOP = new Int16Array([
  -29,   4, -82, -37, -25, -42,   7,  -8,
  -26,  16, -18, -13,  30,  59,  18, -47,
  -16,  37,  43,  40,  35,  50,  37,  -2,
   -4,   5,  19,  50,  37,  37,   7,  -2,
   -6,  13,  13,  26,  34,  12,  10,   4,
    0,  15,  15,  15,  14,  27,  18,  10,
    4,  15,  16,   0,   7,  21,  33,   1,
  -33,  -3, -14, -21, -13, -12, -39, -21,
])
const EG_BISHOP = new Int16Array([
  -14, -21, -11,  -8,  -7,  -9, -17, -24,
   -8,  -4,   7, -12,  -3, -13,  -4, -14,
    2,  -8,   0,  -1,  -2,   6,   0,   4,
   -3,   9,  12,   9,  14,  10,   3,   2,
   -6,   3,  13,  19,   7,  10,  -3,  -9,
  -12,  -3,   8,  10,  13,   3,  -7, -15,
  -14, -18,  -7,  -1,   4,  -9, -15, -27,
  -23,  -9, -23,  -5,  -9, -16,  -5, -17,
])
const MG_ROOK = new Int16Array([
   32,  42,  32,  51,  63,   9,  31,  43,
   27,  32,  58,  62,  80,  67,  26,  44,
   -5,  19,  26,  36,  17,  45,  61,  16,
  -24, -11,   7,  26,  24,  35,  -8, -20,
  -36, -26, -12,  -1,   9,  -7,   6, -23,
  -45, -25, -16, -17,   3,   0,  -5, -33,
  -44, -16, -20,  -9,  -1,  11,  -6, -71,
  -19, -13,   1,  17,  16,   7, -37, -26,
])
const EG_ROOK = new Int16Array([
   13,  10,  18,  15,  12,  12,   8,   5,
   11,  13,  13,  11,  -3,   3,   8,   3,
    7,   7,   7,   5,   4,  -3,  -5,  -3,
    4,   3,  13,   1,   2,   1,  -1,   2,
    3,   5,   8,   4,  -5,  -6,  -8, -11,
   -4,   0,  -5,  -1,  -7, -12,  -8, -16,
   -6,  -6,   0,   2,  -9,  -9, -11,  -3,
   -9,   2,   3,  -1,  -5, -13,   4, -20,
])
const MG_QUEEN = new Int16Array([
  -28,   0,  29,  12,  59,  44,  43,  45,
  -24, -39,  -5,   1, -16,  57,  28,  54,
  -13, -17,   7,   8,  29,  56,  47,  57,
  -27, -27, -16, -16,  -1,  17,  -2,   1,
   -9, -26,  -9, -10,  -2,  -4,   3,  -3,
  -14,   2, -11,  -2,  -5,   2,  14,   5,
  -35,  -8,  11,   2,   8,  15,  -3,   1,
   -1, -18,  -9,  10, -15, -25, -31, -50,
])
const EG_QUEEN = new Int16Array([
   -9,  22,  22,  27,  27,  19,  10,  20,
  -17,  20,  32,  41,  58,  25,  30,   0,
  -20,   6,   9,  49,  47,  35,  19,   9,
    3,  22,  24,  45,  57,  40,  57,  36,
  -18,  28,  19,  47,  31,  34,  39,  23,
  -16, -27,  15,   6,   9,  17,  10,   5,
  -22, -23, -30, -16, -16, -23, -36, -32,
  -33, -28, -22, -43,  -5, -32, -20, -41,
])
const MG_KING = new Int16Array([
  -65,  23,  16, -15, -56, -34,   2,  13,
   29,  -1, -20,  -7,  -8,  -4, -38, -29,
   -9,  24,   2, -16, -20,   6,  22, -22,
  -17, -20, -12, -27, -30, -25, -14, -36,
  -49,  -1, -27, -39, -46, -44, -33, -51,
  -14, -14, -22, -46, -44, -30, -15, -27,
    1,   7,  -8, -64, -43, -16,   9,   8,
  -15,  36,  12, -54,   8, -28,  24,  14,
])
const EG_KING = new Int16Array([
  -74, -35, -18, -18, -11,  15,   4, -17,
  -12,  17,  14,  17,  17,  38,  23,  11,
   10,  17,  23,  15,  20,  45,  44,  13,
   -8,  22,  24,  27,  26,  33,  26,   3,
  -18,  -4,  21,  24,  27,  23,   9, -11,
  -19,  -3,  11,  21,  23,  16,   7,  -9,
  -27, -11,   4,  13,  14,   4,  -5, -17,
  -53, -34, -21, -11, -28, -14, -24, -43,
])

const MG_PST = [null, MG_PAWN, MG_KNIGHT, MG_BISHOP, MG_ROOK, MG_QUEEN, MG_KING]
const EG_PST = [null, EG_PAWN, EG_KNIGHT, EG_BISHOP, EG_ROOK, EG_QUEEN, EG_KING]

// Deterministic 2x32-bit Zobrist tables (xorshift32, zero BigInt)
const Z_PIECE_HI = new Uint32Array(12 * 64)
const Z_PIECE_LO = new Uint32Array(12 * 64)
const Z_CASTLE_HI = new Uint32Array(16)
const Z_CASTLE_LO = new Uint32Array(16)
const Z_EP_HI = new Uint32Array(8)
const Z_EP_LO = new Uint32Array(8)
let Z_SIDE_HI = 0
let Z_SIDE_LO = 0

;(function initZobrist() {
  let seed = 0x9e3779b9
  function nextU32() {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return seed >>> 0
  }
  for (let i = 0; i < 12 * 64; i++) {
    Z_PIECE_HI[i] = nextU32()
    Z_PIECE_LO[i] = nextU32()
  }
  for (let i = 0; i < 16; i++) {
    Z_CASTLE_HI[i] = nextU32()
    Z_CASTLE_LO[i] = nextU32()
  }
  for (let i = 0; i < 8; i++) {
    Z_EP_HI[i] = nextU32()
    Z_EP_LO[i] = nextU32()
  }
  Z_SIDE_HI = nextU32()
  Z_SIDE_LO = nextU32()
})()

function pieceZobristIndex(p) {
  // White +1..+6 -> 0..5, Black -1..-6 -> 6..11
  return p > 0 ? p - 1 : 5 - p
}

export function evaluatePosition(engine) {
  const board = engine.board
  let mg = 0
  let eg = 0
  let phase = 0

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq]
    if (p === EMPTY) continue
    if (p > 0) {
      mg += MG_VALUE[p] + MG_PST[p][sq]
      eg += EG_VALUE[p] + EG_PST[p][sq]
      phase += PHASE_INC[p]
    } else {
      const t = -p
      const msq = sq ^ 56
      mg -= MG_VALUE[t] + MG_PST[t][msq]
      eg -= EG_VALUE[t] + EG_PST[t][msq]
      phase += PHASE_INC[t]
    }
  }

  if (phase > 24) phase = 24
  const score = ((mg * phase + eg * (24 - phase)) / 24) | 0
  return engine.turn === WHITE ? score : -score
}

export function computeZobristHash(engine) {
  const board = engine.board
  let hi = 0
  let lo = 0

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq]
    if (p === EMPTY) continue
    const idx = (pieceZobristIndex(p) << 6) | sq
    hi ^= Z_PIECE_HI[idx]
    lo ^= Z_PIECE_LO[idx]
  }

  hi ^= Z_CASTLE_HI[engine.castling & 15]
  lo ^= Z_CASTLE_LO[engine.castling & 15]

  if (engine.epSquare >= 0) {
    const file = engine.epSquare & 7
    hi ^= Z_EP_HI[file]
    lo ^= Z_EP_LO[file]
  }

  if (engine.turn !== WHITE) {
    hi ^= Z_SIDE_HI
    lo ^= Z_SIDE_LO
  }

  return [hi >>> 0, lo >>> 0]
}

function resolveLevelConfig(level) {
  if (level === 'easy') return BOT_LEVEL_CONFIG.easy
  if (level === 'hard') return BOT_LEVEL_CONFIG.hard
  return BOT_LEVEL_CONFIG.medium
}

export class BotEngine {
  constructor() {
    // Pre-allocated flat scratch buffers sliced by ply (zero allocs during search)
    const total = MAX_SEARCH_PLY * BUF_STRIDE
    this._moveFlat = new Int32Array(total)
    this._pseudoFlat = new Int32Array(total)
    this._scoreFlat = new Int32Array(total)
    this._moveBufs = new Array(MAX_SEARCH_PLY)
    this._pseudoBufs = new Array(MAX_SEARCH_PLY)
    this._scoreBufs = new Array(MAX_SEARCH_PLY)
    for (let i = 0; i < MAX_SEARCH_PLY; i++) {
      const start = i * BUF_STRIDE
      this._moveBufs[i] = this._moveFlat.subarray(start, start + BUF_STRIDE)
      this._pseudoBufs[i] = this._pseudoFlat.subarray(start, start + BUF_STRIDE)
      this._scoreBufs[i] = this._scoreFlat.subarray(start, start + BUF_STRIDE)
    }

    this._killers = new Int32Array(MAX_SEARCH_PLY * 2)
    this._history = new Int32Array(12 * 64)
    this._pathHi = new Uint32Array(MAX_SEARCH_PLY + 4)
    this._pathLo = new Uint32Array(MAX_SEARCH_PLY + 4)
    this._lastInsufficient = false

    // Lazy Transposition Table (~64 KB total), freed on destroy()
    this._ttKeyHi = null
    this._ttKeyLo = null
    this._ttVal = null
    this._ttMeta = null
    this._ttMove = null

    // Active search state
    this._nodes = 0
    this._completedDepth = 0
    this._deadline = 0
    this._maxNodes = 0x7fffffff
    this._aborted = false
    this._cancelled = false
    this._qDepth = 4
    this._repHashes = null
    this._asyncTimer = null
    this._searchToken = 0
  }

  _ensureTT() {
    if (this._ttKeyHi) return
    this._ttKeyHi = new Uint32Array(TT_SIZE)
    this._ttKeyLo = new Uint32Array(TT_SIZE)
    this._ttVal = new Int16Array(TT_SIZE)
    this._ttMeta = new Uint16Array(TT_SIZE)
    this._ttMove = new Int32Array(TT_SIZE)
  }

  _clearTT() {
    if (!this._ttMeta) return
    this._ttMeta.fill(0)
  }

  _probeTT(hi, lo, depth, alpha, beta, ply) {
    const idx = lo & TT_MASK
    const meta = this._ttMeta[idx]
    const flag = meta & 3
    if (flag === TT_FLAG_NONE) return { hit: false, score: 0, move: 0 }
    if (this._ttKeyHi[idx] !== hi || this._ttKeyLo[idx] !== lo) {
      return { hit: false, score: 0, move: 0 }
    }

    const move = this._ttMove[idx]
    const ttDepth = meta >> 2
    if (ttDepth >= depth) {
      let score = this._ttVal[idx]
      if (score > MATE_THRESHOLD) score -= ply
      else if (score < -MATE_THRESHOLD) score += ply

      if (flag === TT_FLAG_EXACT) return { hit: true, score, move }
      if (flag === TT_FLAG_LOWER && score >= beta) return { hit: true, score, move }
      if (flag === TT_FLAG_UPPER && score <= alpha) return { hit: true, score, move }
    }
    return { hit: false, score: 0, move }
  }

  _storeTT(hi, lo, depth, flag, score, move, ply) {
    const idx = lo & TT_MASK
    let stored = score
    if (stored > MATE_THRESHOLD) stored += ply
    else if (stored < -MATE_THRESHOLD) stored -= ply

    this._ttKeyHi[idx] = hi
    this._ttKeyLo[idx] = lo
    this._ttVal[idx] = stored
    this._ttMeta[idx] = (depth << 2) | flag
    if (move) this._ttMove[idx] = move
  }

  /**
   * Single-pass PeSTO evaluation + insufficient-material check.
   * Sets `this._lastInsufficient` without a separate 64-square scan.
   */
  _evalAndCheck(engine) {
    const board = engine.board
    let mg = 0
    let eg = 0
    let phase = 0
    let knights = 0
    let bishops = 0
    let bishopColorMask = 0
    let hasHeavyOrPawn = false

    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq]
      if (p === EMPTY) continue
      if (p > 0) {
        mg += MG_VALUE[p] + MG_PST[p][sq]
        eg += EG_VALUE[p] + EG_PST[p][sq]
        phase += PHASE_INC[p]
        if (p === PAWN || p === ROOK || p === QUEEN) {
          hasHeavyOrPawn = true
        } else if (p === KNIGHT) {
          knights++
        } else if (p === BISHOP) {
          bishops++
          bishopColorMask |= 1 << (((sq >> 3) + (sq & 7)) & 1)
        }
      } else {
        const t = -p
        const msq = sq ^ 56
        mg -= MG_VALUE[t] + MG_PST[t][msq]
        eg -= EG_VALUE[t] + EG_PST[t][msq]
        phase += PHASE_INC[t]
        if (t === PAWN || t === ROOK || t === QUEEN) {
          hasHeavyOrPawn = true
        } else if (t === KNIGHT) {
          knights++
        } else if (t === BISHOP) {
          bishops++
          bishopColorMask |= 1 << (((sq >> 3) + (sq & 7)) & 1)
        }
      }
    }

    if (hasHeavyOrPawn || knights + bishops > 1 && (knights > 0 || bishopColorMask === 3)) {
      this._lastInsufficient = false
    } else {
      this._lastInsufficient = true
    }

    if (phase > 24) phase = 24
    const score = ((mg * phase + eg * (24 - phase)) / 24) | 0
    return engine.turn === WHITE ? score : -score
  }

  _scoreMoves(engine, moves, count, scores, ttMove, ply) {
    const board = engine.board
    const kBase = ply * 2
    const k0 = ply < MAX_SEARCH_PLY ? this._killers[kBase] : 0
    const k1 = ply < MAX_SEARCH_PLY ? this._killers[kBase + 1] : 0
    const history = this._history

    for (let i = 0; i < count; i++) {
      const m = moves[i]
      if (m === ttMove && ttMove !== 0) {
        scores[i] = 1000000
        continue
      }
      const promo = movePromo(m)
      if (promo !== 0) {
        scores[i] = 800000 + promo * 1000
        continue
      }
      const flags = moveFlags(m)
      if ((flags & FLAG_CAPTURE) !== 0) {
        const attacker = board[moveFrom(m)]
        const victim = (flags & FLAG_EP) !== 0 ? PAWN : Math.abs(board[moveTo(m)])
        scores[i] = 500000 + MVV_VAL[victim] * 16 - MVV_VAL[Math.abs(attacker)]
        continue
      }
      if (m === k0 && k0 !== 0) scores[i] = 400000
      else if (m === k1 && k1 !== 0) scores[i] = 390000
      else {
        const moving = board[moveFrom(m)]
        scores[i] = moving !== EMPTY ? history[(pieceZobristIndex(moving) << 6) | moveTo(m)] : 0
      }
    }
  }

  _pickNextMove(moves, scores, count, startIdx) {
    let bestIdx = startIdx
    let bestScore = scores[startIdx]
    for (let i = startIdx + 1; i < count; i++) {
      if (scores[i] > bestScore) {
        bestScore = scores[i]
        bestIdx = i
      }
    }
    if (bestIdx !== startIdx) {
      const tm = moves[startIdx]
      moves[startIdx] = moves[bestIdx]
      moves[bestIdx] = tm
      const ts = scores[startIdx]
      scores[startIdx] = scores[bestIdx]
      scores[bestIdx] = ts
    }
    return moves[startIdx]
  }

  _checkAbort() {
    if (this._cancelled) {
      this._aborted = true
      return true
    }
    if ((this._nodes & 255) === 0) {
      if (this._nodes >= this._maxNodes) {
        this._aborted = true
        return true
      }
      if (
        (this._completedDepth >= 1 || this._nodes >= DEPTH1_SAFETY_MAX_NODES) &&
        Date.now() >= this._deadline
      ) {
        this._aborted = true
        return true
      }
    }
    return false
  }

  _isInTreeRepetition(hi, lo, ply) {
    for (let i = ply - 2; i >= 0; i -= 2) {
      if (this._pathHi[i] === hi && this._pathLo[i] === lo) return true
    }
    return false
  }

  _qsearch(engine, alpha, beta, ply, qLeft) {
    this._nodes++
    if (this._checkAbort()) return 0

    if (engine.isFiftyMoveDraw()) return 0

    const inCheck = engine.isInCheck()
    let standPat = -INF_SCORE
    if (!inCheck) {
      standPat = this._evalAndCheck(engine)
      if (this._lastInsufficient) return 0
      if (standPat >= beta) return beta
      if (standPat > alpha) alpha = standPat
      if (qLeft <= 0 || ply >= MAX_SEARCH_PLY - 1) return standPat
    } else if (ply >= MAX_SEARCH_PLY - 1) {
      const sc = this._evalAndCheck(engine)
      return this._lastInsufficient ? 0 : sc
    }

    const moves = this._moveBufs[ply]
    const scores = this._scoreBufs[ply]
    // Capture-only pseudo-legal generation avoids validating 30+ quiet moves
    const count = inCheck
      ? engine.generatePseudoMoves(moves)
      : engine.generatePseudoCaptures(moves)

    if (count === 0) {
      return inCheck ? -MATE_SCORE + ply : alpha
    }

    this._scoreMoves(engine, moves, count, scores, 0, ply)
    const mover = engine.turn
    const board = engine.board
    let legalCount = 0

    for (let i = 0; i < count; i++) {
      const m = this._pickNextMove(moves, scores, count, i)

      // Delta pruning for non-promotion captures when not in check
      if (!inCheck && movePromo(m) === 0) {
        const flags = moveFlags(m)
        const victim = (flags & FLAG_EP) !== 0 ? PAWN : Math.abs(board[moveTo(m)])
        if (standPat + MVV_VAL[victim] + DELTA_MARGIN_CP < alpha) {
          continue
        }
      }

      engine.makeMove(m)
      if (engine.isKingInCheck(mover)) {
        engine.unmakeMove()
        continue
      }
      legalCount++

      const score = -this._qsearch(engine, -beta, -alpha, ply + 1, qLeft - 1)
      engine.unmakeMove()

      if (this._aborted) return 0
      if (score >= beta) return beta
      if (score > alpha) alpha = score
    }

    if (inCheck && legalCount === 0) {
      return -MATE_SCORE + ply
    }

    return alpha
  }

  _search(engine, depth, alpha, beta, ply, extLeft) {
    this._nodes++
    if (this._checkAbort()) return 0

    if (engine.isFiftyMoveDraw()) {
      return 0
    }

    const [hi, lo] = computeZobristHash(engine)
    this._pathHi[ply] = hi
    this._pathLo[ply] = lo

    if (ply > 0) {
      if (engine.halfmove >= 2 && this._isInTreeRepetition(hi, lo, ply)) {
        return 0
      }
      // Check game repetition history only near the root to avoid per-node toFen() allocs
      if (this._repHashes && ply <= 2 && engine.halfmove >= 2) {
        if (this._repHashes.has(hashPositionKey(engine.getPositionKey()))) {
          return 0
        }
      }
    }

    const inCheck = engine.isInCheck()
    let effectiveDepth = depth
    if (inCheck && depth === 0 && extLeft > 0) {
      effectiveDepth = 1
      extLeft--
    }

    const origAlpha = alpha
    const tt = this._probeTT(hi, lo, effectiveDepth, alpha, beta, ply)
    if (ply > 0 && tt.hit) {
      return tt.score
    }

    if (effectiveDepth <= 0 || ply >= MAX_SEARCH_PLY - 1) {
      return this._qsearch(engine, alpha, beta, ply, this._qDepth)
    }

    const moves = this._moveBufs[ply]
    const scores = this._scoreBufs[ply]
    const count = engine.generatePseudoMoves(moves)

    this._scoreMoves(engine, moves, count, scores, tt.move, ply)

    const mover = engine.turn
    const board = engine.board
    let bestMove = 0
    let bestScore = -INF_SCORE
    let legalCount = 0

    for (let i = 0; i < count; i++) {
      const m = this._pickNextMove(moves, scores, count, i)
      const movingPiece = board[moveFrom(m)]
      engine.makeMove(m)
      if (engine.isKingInCheck(mover)) {
        engine.unmakeMove()
        continue
      }
      legalCount++

      const score = -this._search(engine, effectiveDepth - 1, -beta, -alpha, ply + 1, extLeft)
      engine.unmakeMove()

      if (this._aborted) return 0

      if (score > bestScore) {
        bestScore = score
        bestMove = m
      }
      if (score > alpha) {
        alpha = score
      }
      if (alpha >= beta) {
        const isQuiet = (moveFlags(m) & FLAG_CAPTURE) === 0 && movePromo(m) === 0
        if (isQuiet && ply < MAX_SEARCH_PLY) {
          const kb = ply * 2
          if (this._killers[kb] !== m) {
            this._killers[kb + 1] = this._killers[kb]
            this._killers[kb] = m
          }
          if (movingPiece !== EMPTY) {
            const hIdx = (pieceZobristIndex(movingPiece) << 6) | moveTo(m)
            const nextH = this._history[hIdx] + effectiveDepth * effectiveDepth
            this._history[hIdx] = nextH > HISTORY_CAP ? HISTORY_CAP : nextH
          }
        }
        break
      }
    }

    if (legalCount === 0) {
      return inCheck ? -MATE_SCORE + ply : 0
    }

    let flag = TT_FLAG_EXACT
    if (bestScore <= origAlpha) flag = TT_FLAG_UPPER
    else if (bestScore >= beta) flag = TT_FLAG_LOWER
    this._storeTT(hi, lo, effectiveDepth, flag, bestScore, bestMove, ply)

    return bestScore
  }

  _selectWithNoise(rootMoves, rootScores, count, noiseCp, rng) {
    if (count <= 0) return 0
    let bestIdx = 0
    let bestScore = rootScores[0]
    for (let i = 1; i < count; i++) {
      if (rootScores[i] > bestScore) {
        bestScore = rootScores[i]
        bestIdx = i
      }
    }

    if (noiseCp <= 0 || bestScore >= MATE_THRESHOLD) {
      return rootMoves[bestIdx]
    }

    const candidates = []
    for (let i = 0; i < count; i++) {
      if (rootScores[i] >= bestScore - noiseCp) {
        candidates.push(rootMoves[i])
      }
    }
    if (candidates.length === 0) return rootMoves[bestIdx]
    const pick = Math.floor(rng() * candidates.length)
    return candidates[Math.min(pick, candidates.length - 1)]
  }

  _prepareSearch(engine, cfg, opts) {
    this._ensureTT()
    this._clearTT()
    this._killers.fill(0)
    this._history.fill(0)

    this._nodes = 0
    this._completedDepth = 0
    this._aborted = false
    this._cancelled = false
    this._qDepth = cfg.qDepth
    this._repHashes = opts.repHashes || null
    const budget = typeof opts.timeBudgetMs === 'number' ? opts.timeBudgetMs : cfg.timeBudgetMs
    this._deadline = Date.now() + budget
    this._maxNodes = typeof opts.maxNodes === 'number' ? opts.maxNodes : 0x7fffffff

    const [hi, lo] = computeZobristHash(engine)
    this._pathHi[0] = hi
    this._pathLo[0] = lo
  }

  _sortRootMoves(rootMoves, rootScores, count, preferredMove) {
    // Simple insertion sort descending by score, pinning preferredMove first
    for (let i = 0; i < count; i++) {
      if (rootMoves[i] === preferredMove) rootScores[i] = INF_SCORE
    }
    for (let i = 1; i < count; i++) {
      const m = rootMoves[i]
      const s = rootScores[i]
      let j = i - 1
      while (j >= 0 && rootScores[j] < s) {
        rootMoves[j + 1] = rootMoves[j]
        rootScores[j + 1] = rootScores[j]
        j--
      }
      rootMoves[j + 1] = m
      rootScores[j + 1] = s
    }
  }

  chooseMoveSync(engine, level = 'medium', opts = {}) {
    const cfg = resolveLevelConfig(level)
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random
    const startMs = Date.now()

    if (!opts.skipBook && cfg.bookChance > 0 && rng() < cfg.bookChance) {
      const bookMove = lookupBookMove(engine, rng)
      if (bookMove) {
        return {
          move: bookMove,
          uci: moveToUci(bookMove),
          depth: 0,
          nodes: 0,
          elapsedMs: Date.now() - startMs,
          fromBook: true,
        }
      }
    }

    const rootMoves = this._moveBufs[0]
    const rootPseudo = this._pseudoBufs[0]
    const rootScores = this._scoreBufs[0]
    const count = engine.generateLegalMoves(rootMoves, rootPseudo)
    if (count === 0) {
      return { move: 0, uci: '', depth: 0, nodes: 0, elapsedMs: Date.now() - startMs, fromBook: false }
    }
    if (count === 1) {
      return {
        move: rootMoves[0],
        uci: moveToUci(rootMoves[0]),
        depth: 0,
        nodes: 1,
        elapsedMs: Date.now() - startMs,
        fromBook: false,
      }
    }

    this._prepareSearch(engine, cfg, opts)
    const maxDepth = typeof opts.maxDepth === 'number' ? opts.maxDepth : cfg.maxDepth
    const noiseCp = typeof opts.noiseCp === 'number' ? opts.noiseCp : cfg.noiseCp

    // Seed initial ordering with basic heuristic (captures/promotions first)
    this._scoreMoves(engine, rootMoves, count, rootScores, 0, 0)
    this._sortRootMoves(rootMoves, rootScores, count, 0)

    let completedMove = rootMoves[0]
    let completedDepth = 0
    const completedMoves = new Int32Array(count)
    const completedScores = new Int32Array(count)
    const iterScores = new Int32Array(count)
    const useFullWindow = noiseCp > 0

    for (let depth = 1; depth <= maxDepth; depth++) {
      let alpha = -INF_SCORE
      let bestMove = rootMoves[0]
      let bestScore = -INF_SCORE
      let hasIterBest = false
      let completed = true

      for (let i = 0; i < count; i++) {
        const m = rootMoves[i]
        engine.makeMove(m)
        const beta = useFullWindow ? INF_SCORE : -alpha
        const score = -this._search(engine, depth - 1, -INF_SCORE, beta, 1, MAX_CHECK_EXTENSIONS)
        engine.unmakeMove()

        if (this._aborted) {
          completed = false
          break
        }
        iterScores[i] = score
        if (!hasIterBest || score > bestScore) {
          bestScore = score
          bestMove = m
          hasIterBest = true
        }
        if (!useFullWindow && score > alpha) alpha = score
      }

      if (!completed) {
        // Never discard evaluated moves at depth 1 in favor of blind rootMoves[0]
        if (completedDepth === 0 && hasIterBest) {
          completedMove = bestMove
          completedDepth = 1
        }
        break
      }

      completedMove = bestMove
      completedDepth = depth
      this._completedDepth = depth
      for (let i = 0; i < count; i++) {
        completedMoves[i] = rootMoves[i]
        completedScores[i] = iterScores[i]
      }

      if (bestScore >= MATE_THRESHOLD) break
      if (Date.now() >= this._deadline) break

      // Re-order root moves for the next iteration
      for (let i = 0; i < count; i++) rootScores[i] = iterScores[i]
      this._sortRootMoves(rootMoves, rootScores, count, bestMove)
    }

    const chosenMove =
      completedDepth > 0 && noiseCp > 0
        ? this._selectWithNoise(completedMoves, completedScores, count, noiseCp, rng)
        : completedMove

    return {
      move: chosenMove,
      uci: moveToUci(chosenMove),
      depth: completedDepth,
      nodes: this._nodes,
      elapsedMs: Date.now() - startMs,
      fromBook: false,
    }
  }

  thinkAsync(engine, level = 'medium', opts = {}) {
    this.cancel()
    this._cancelled = false
    this._aborted = false
    const cfg = resolveLevelConfig(level)
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random
    const sliceMs = typeof opts.sliceMs === 'number' && opts.sliceMs > 0 ? opts.sliceMs : 25
    const onDone = opts.onDone
    const myToken = ++this._searchToken
    const startMs = Date.now()

    const finish = (result) => {
      if (this._cancelled || myToken !== this._searchToken) return
      const nps = result.elapsedMs > 0 ? Math.round((result.nodes * 1000) / result.elapsedMs) : result.nodes
      console.log(
        '[chess-bot] level=' +
          level +
          ' depth=' +
          result.depth +
          ' nodes=' +
          result.nodes +
          ' ms=' +
          result.elapsedMs +
          ' nps=' +
          nps +
          ' move=' +
          result.uci +
          (result.fromBook ? ' (book)' : '')
      )
      if (typeof onDone === 'function') onDone(result)
    }

    if (!opts.skipBook && cfg.bookChance > 0 && rng() < cfg.bookChance) {
      const bookMove = lookupBookMove(engine, rng)
      if (bookMove) {
        this._asyncTimer = setTimeout(() => {
          this._asyncTimer = null
          finish({
            move: bookMove,
            uci: moveToUci(bookMove),
            depth: 0,
            nodes: 0,
            elapsedMs: Date.now() - startMs,
            fromBook: true,
          })
        }, 0)
        return
      }
    }

    const rootMoves = this._moveBufs[0]
    const rootPseudo = this._pseudoBufs[0]
    const rootScores = this._scoreBufs[0]
    const count = engine.generateLegalMoves(rootMoves, rootPseudo)
    if (count <= 1) {
      const m = count === 1 ? rootMoves[0] : 0
      this._asyncTimer = setTimeout(() => {
        this._asyncTimer = null
        finish({
          move: m,
          uci: m ? moveToUci(m) : '',
          depth: 0,
          nodes: count,
          elapsedMs: Date.now() - startMs,
          fromBook: false,
        })
      }, 0)
      return
    }

    this._prepareSearch(engine, cfg, opts)
    const maxDepth = typeof opts.maxDepth === 'number' ? opts.maxDepth : cfg.maxDepth
    const noiseCp = typeof opts.noiseCp === 'number' ? opts.noiseCp : cfg.noiseCp

    this._scoreMoves(engine, rootMoves, count, rootScores, 0, 0)
    this._sortRootMoves(rootMoves, rootScores, count, 0)

    let depth = 1
    let moveIdx = 0
    let alpha = -INF_SCORE
    let iterBestMove = rootMoves[0]
    let iterBestScore = -INF_SCORE
    let hasIterBest = false
    let completedMove = rootMoves[0]
    let completedDepth = 0
    const completedMoves = new Int32Array(count)
    const completedScores = new Int32Array(count)
    const iterScores = new Int32Array(count)
    const useFullWindow = noiseCp > 0

    const step = () => {
      this._asyncTimer = null
      if (this._cancelled || myToken !== this._searchToken) return

      const sliceStart = Date.now()

      while (depth <= maxDepth && !this._aborted) {
        if (moveIdx < count) {
          const m = rootMoves[moveIdx]
          engine.makeMove(m)
          const beta = useFullWindow ? INF_SCORE : -alpha
          const score = -this._search(engine, depth - 1, -INF_SCORE, beta, 1, MAX_CHECK_EXTENSIONS)
          engine.unmakeMove()

          if (this._aborted) break

          iterScores[moveIdx] = score
          if (!hasIterBest || score > iterBestScore) {
            iterBestScore = score
            iterBestMove = m
            hasIterBest = true
          }
          if (!useFullWindow && score > alpha) alpha = score
          moveIdx++

          if (Date.now() - sliceStart >= sliceMs && moveIdx < count) {
            this._asyncTimer = setTimeout(step, 0)
            return
          }
        } else {
          // Completed full root iteration at `depth`
          completedMove = iterBestMove
          completedDepth = depth
          this._completedDepth = depth
          for (let i = 0; i < count; i++) {
            completedMoves[i] = rootMoves[i]
            completedScores[i] = iterScores[i]
          }

          if (iterBestScore >= MATE_THRESHOLD || Date.now() >= this._deadline || depth >= maxDepth) {
            break
          }

          for (let i = 0; i < count; i++) rootScores[i] = iterScores[i]
          this._sortRootMoves(rootMoves, rootScores, count, iterBestMove)

          depth++
          moveIdx = 0
          alpha = -INF_SCORE
          iterBestMove = rootMoves[0]
          iterBestScore = -INF_SCORE
          hasIterBest = false

          if (Date.now() - sliceStart >= sliceMs) {
            this._asyncTimer = setTimeout(step, 0)
            return
          }
        }
      }

      if (completedDepth === 0 && hasIterBest) {
        completedMove = iterBestMove
        completedDepth = 1
      }

      const chosenMove =
        completedDepth > 0 && noiseCp > 0
          ? this._selectWithNoise(completedMoves, completedScores, count, noiseCp, rng)
          : completedMove

      finish({
        move: chosenMove,
        uci: moveToUci(chosenMove),
        depth: completedDepth,
        nodes: this._nodes,
        elapsedMs: Date.now() - startMs,
        fromBook: false,
      })
    }

    this._asyncTimer = setTimeout(step, 0)
  }

  cancel() {
    this._cancelled = true
    this._aborted = true
    this._searchToken++
    if (this._asyncTimer !== null) {
      clearTimeout(this._asyncTimer)
      this._asyncTimer = null
    }
  }

  destroy() {
    this.cancel()
    this._ttKeyHi = null
    this._ttKeyLo = null
    this._ttVal = null
    this._ttMeta = null
    this._ttMove = null
    this._repHashes = null
  }
}
