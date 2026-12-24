/**
 * Pure-JS Chess Rules Engine (QuickJS & Node compatible, zero external deps).
 *
 * Board layout: Int8Array(64), row-major from a8 (0) to h1 (63):
 *   row = sq >> 3  (0 = rank 8 .. 7 = rank 1)
 *   col = sq & 7   (0 = file a .. 7 = file h)
 *
 * Pieces (signed Int8):
 *   0 = EMPTY
 *   +1..+6 = White P, N, B, R, Q, K
 *   -1..-6 = Black P, N, B, R, Q, K
 *
 * Packed 32-bit move format (avoids heap allocations in hot paths):
 *   bits  0..5  : from square (0..63)
 *   bits  6..11 : to square (0..63)
 *   bits 12..14 : promotion piece type (0 = none, 2=N, 3=B, 4=R, 5=Q)
 *   bits 15..17 : flags (1=CAPTURE, 2=EP, 4=CASTLE)
 */

export const WHITE = 1
export const BLACK = -1

export const EMPTY = 0
export const PAWN = 1
export const KNIGHT = 2
export const BISHOP = 3
export const ROOK = 4
export const QUEEN = 5
export const KING = 6

export const FLAG_NORMAL = 0
export const FLAG_CAPTURE = 1
export const FLAG_EP = 2
export const FLAG_CASTLE = 4

export const CASTLE_WK = 1
export const CASTLE_WQ = 2
export const CASTLE_BK = 4
export const CASTLE_BQ = 8

export const START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

const FILES = 'abcdefgh'
const RANKS = '87654321'
const PIECE_TO_CHAR = ' PNBRQK'
const PROMO_CHARS = ['', '', 'n', 'b', 'r', 'q']

// Static castling-rights mask per square (15 = keep all)
const CASTLING_MASK = new Uint8Array(64)
CASTLING_MASK.fill(15)
CASTLING_MASK[0] = 15 & ~CASTLE_BQ // a8
CASTLING_MASK[4] = 15 & ~(CASTLE_BK | CASTLE_BQ) // e8
CASTLING_MASK[7] = 15 & ~CASTLE_BK // h8
CASTLING_MASK[56] = 15 & ~CASTLE_WQ // a1
CASTLING_MASK[60] = 15 & ~(CASTLE_WK | CASTLE_WQ) // e1
CASTLING_MASK[63] = 15 & ~CASTLE_WK // h1

const KNIGHT_DR = new Int8Array([-2, -2, -1, -1, 1, 1, 2, 2])
const KNIGHT_DC = new Int8Array([-1, 1, -2, 2, -2, 2, -1, 1])

const KING_DR = new Int8Array([-1, -1, -1, 0, 0, 1, 1, 1])
const KING_DC = new Int8Array([-1, 0, 1, -1, 1, -1, 0, 1])

const BISHOP_DR = new Int8Array([-1, -1, 1, 1])
const BISHOP_DC = new Int8Array([-1, 1, -1, 1])

const ROOK_DR = new Int8Array([-1, 1, 0, 0])
const ROOK_DC = new Int8Array([0, 0, -1, 1])

const PROMO_ORDER = new Uint8Array([QUEEN, ROOK, BISHOP, KNIGHT])

export const MAX_UNDO = 512

export function packMove(from, to, promo = 0, flags = 0) {
  return (from & 63) | ((to & 63) << 6) | ((promo & 7) << 12) | ((flags & 7) << 15)
}

export function moveFrom(m) {
  return m & 63
}

export function moveTo(m) {
  return (m >> 6) & 63
}

export function movePromo(m) {
  return (m >> 12) & 7
}

export function moveFlags(m) {
  return (m >> 15) & 7
}

export function squareToAlg(sq) {
  if (sq < 0 || sq > 63) return '-'
  return FILES[sq & 7] + RANKS[sq >> 3]
}

export function algToSquare(str) {
  if (!str || str.length < 2) return -1
  const col = str.charCodeAt(0) - 97 // 'a'
  const rankChar = str.charCodeAt(1) - 48 // '1'..'8'
  if (col < 0 || col > 7 || rankChar < 1 || rankChar > 8) return -1
  const row = 8 - rankChar
  return (row << 3) | col
}

export function promoCharToType(ch) {
  if (!ch) return 0
  switch (ch.toLowerCase()) {
    case 'q':
      return QUEEN
    case 'r':
      return ROOK
    case 'b':
      return BISHOP
    case 'n':
      return KNIGHT
    default:
      return 0
  }
}

export function moveToUci(m) {
  if (!m) return ''
  const promo = movePromo(m)
  return (
    FILES[moveFrom(m) & 7] +
    RANKS[moveFrom(m) >> 3] +
    FILES[moveTo(m) & 7] +
    RANKS[moveTo(m) >> 3] +
    (promo ? PROMO_CHARS[promo] : '')
  )
}

export function pieceToCode(piece) {
  if (piece === 0) return ''
  const side = piece > 0 ? 'w' : 'b'
  const type = piece > 0 ? piece : -piece
  return side + PIECE_TO_CHAR[type]
}

function charToPiece(ch) {
  switch (ch) {
    case 'P':
      return PAWN
    case 'N':
      return KNIGHT
    case 'B':
      return BISHOP
    case 'R':
      return ROOK
    case 'Q':
      return QUEEN
    case 'K':
      return KING
    case 'p':
      return -PAWN
    case 'n':
      return -KNIGHT
    case 'b':
      return -BISHOP
    case 'r':
      return -ROOK
    case 'q':
      return -QUEEN
    case 'k':
      return -KING
    default:
      return 0
  }
}

export class ChessEngine {
  constructor(fen) {
    this.board = new Int8Array(64)
    this.turn = WHITE
    this.castling = 0
    this.epSquare = -1
    this.halfmove = 0
    this.fullmove = 1
    this.kingSqW = -1
    this.kingSqB = -1

    // Pre-allocated scratch buffers (zero allocation during move gen & undo)
    this._pseudoBuf = new Int32Array(256)
    this._legalBuf = new Int32Array(256)

    this._undoPly = 0
    this._undoMove = new Int32Array(MAX_UNDO)
    this._undoCaptured = new Int8Array(MAX_UNDO)
    this._undoCastling = new Uint8Array(MAX_UNDO)
    this._undoEp = new Int8Array(MAX_UNDO)
    this._undoHalfmove = new Int16Array(MAX_UNDO)
    this._undoKingW = new Int8Array(MAX_UNDO)
    this._undoKingB = new Int8Array(MAX_UNDO)

    this.loadFen(fen || START_FEN)
  }

  reset() {
    this.loadFen(START_FEN)
  }

  loadFen(fen) {
    if (typeof fen !== 'string') {
      throw new Error('Invalid FEN: expected string')
    }
    const parts = fen.trim().split(/\s+/)
    if (parts.length < 4) {
      throw new Error('Invalid FEN: expected at least 4 fields')
    }

    const ranks = parts[0].split('/')
    if (ranks.length !== 8) {
      throw new Error('Invalid FEN: expected 8 ranks')
    }

    this.board.fill(EMPTY)
    this.kingSqW = -1
    this.kingSqB = -1

    for (let row = 0; row < 8; row++) {
      const rankStr = ranks[row]
      let col = 0
      for (let i = 0; i < rankStr.length; i++) {
        const ch = rankStr[i]
        const code = ch.charCodeAt(0)
        if (code >= 49 && code <= 56) {
          col += code - 48
        } else {
          const piece = charToPiece(ch)
          if (piece === 0 || col > 7) {
            throw new Error('Invalid FEN piece placement at rank ' + (8 - row))
          }
          const sq = (row << 3) | col
          this.board[sq] = piece
          if (piece === KING) this.kingSqW = sq
          else if (piece === -KING) this.kingSqB = sq
          col++
        }
      }
      if (col !== 8) {
        throw new Error('Invalid FEN: rank width mismatch at rank ' + (8 - row))
      }
    }

    if (parts[1] === 'w') this.turn = WHITE
    else if (parts[1] === 'b') this.turn = BLACK
    else throw new Error('Invalid FEN turn: ' + parts[1])

    let castling = 0
    if (parts[2] !== '-') {
      for (let i = 0; i < parts[2].length; i++) {
        const c = parts[2][i]
        if (c === 'K') castling |= CASTLE_WK
        else if (c === 'Q') castling |= CASTLE_WQ
        else if (c === 'k') castling |= CASTLE_BK
        else if (c === 'q') castling |= CASTLE_BQ
      }
    }
    this.castling = castling

    this.epSquare = parts[3] === '-' ? -1 : algToSquare(parts[3])
    this.halfmove = parts.length > 4 ? parseInt(parts[4], 10) || 0 : 0
    this.fullmove = parts.length > 5 ? parseInt(parts[5], 10) || 1 : 1
    this._undoPly = 0
    return true
  }

  toFen() {
    let out = ''
    for (let row = 0; row < 8; row++) {
      let emptyCount = 0
      for (let col = 0; col < 8; col++) {
        const p = this.board[(row << 3) | col]
        if (p === EMPTY) {
          emptyCount++
        } else {
          if (emptyCount > 0) {
            out += emptyCount
            emptyCount = 0
          }
          const ch = PIECE_TO_CHAR[p > 0 ? p : -p]
          out += p > 0 ? ch : ch.toLowerCase()
        }
      }
      if (emptyCount > 0) out += emptyCount
      if (row < 7) out += '/'
    }

    let cStr = ''
    if (this.castling & CASTLE_WK) cStr += 'K'
    if (this.castling & CASTLE_WQ) cStr += 'Q'
    if (this.castling & CASTLE_BK) cStr += 'k'
    if (this.castling & CASTLE_BQ) cStr += 'q'
    if (!cStr) cStr = '-'

    const epStr = this.epSquare >= 0 ? squareToAlg(this.epSquare) : '-'
    return (
      out +
      ' ' +
      (this.turn === WHITE ? 'w' : 'b') +
      ' ' +
      cStr +
      ' ' +
      epStr +
      ' ' +
      this.halfmove +
      ' ' +
      this.fullmove
    )
  }

  /**
   * Returns true if `sq` is attacked by any piece belonging to `bySide` (WHITE or BLACK).
   */
  isSquareAttacked(sq, bySide) {
    const row = sq >> 3
    const col = sq & 7
    const board = this.board

    // 1. Pawn attacks
    const pawnRow = row + bySide // White (+1) pawns sit one row below; Black (-1) sit one row above
    if (pawnRow >= 0 && pawnRow <= 7) {
      const attackerPawn = PAWN * bySide
      if (col > 0 && board[(pawnRow << 3) | (col - 1)] === attackerPawn) return true
      if (col < 7 && board[(pawnRow << 3) | (col + 1)] === attackerPawn) return true
    }

    // 2. Knight attacks
    const attackerKnight = KNIGHT * bySide
    for (let i = 0; i < 8; i++) {
      const nr = row + KNIGHT_DR[i]
      const nc = col + KNIGHT_DC[i]
      if (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
        if (board[(nr << 3) | nc] === attackerKnight) return true
      }
    }

    // 3. King attacks
    const attackerKing = KING * bySide
    for (let i = 0; i < 8; i++) {
      const nr = row + KING_DR[i]
      const nc = col + KING_DC[i]
      if (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
        if (board[(nr << 3) | nc] === attackerKing) return true
      }
    }

    // 4. Diagonal rays (Bishop / Queen)
    const attackerBishop = BISHOP * bySide
    const attackerQueen = QUEEN * bySide
    for (let d = 0; d < 4; d++) {
      const dr = BISHOP_DR[d]
      const dc = BISHOP_DC[d]
      let nr = row + dr
      let nc = col + dc
      while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
        const p = board[(nr << 3) | nc]
        if (p !== EMPTY) {
          if (p === attackerBishop || p === attackerQueen) return true
          break
        }
        nr += dr
        nc += dc
      }
    }

    // 5. Orthogonal rays (Rook / Queen)
    const attackerRook = ROOK * bySide
    for (let d = 0; d < 4; d++) {
      const dr = ROOK_DR[d]
      const dc = ROOK_DC[d]
      let nr = row + dr
      let nc = col + dc
      while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
        const p = board[(nr << 3) | nc]
        if (p !== EMPTY) {
          if (p === attackerRook || p === attackerQueen) return true
          break
        }
        nr += dr
        nc += dc
      }
    }

    return false
  }

  isKingInCheck(side) {
    const kSq = side === WHITE ? this.kingSqW : this.kingSqB
    if (kSq < 0) return false
    return this.isSquareAttacked(kSq, -side)
  }

  isInCheck() {
    return this.isKingInCheck(this.turn)
  }

  /**
   * Generates pseudo-legal moves for a single square `sq` belonging to `this.turn`,
   * writing into `outBuf` starting at `count`. Returns the updated count.
   */
  _generatePseudoMovesForSquare(sq, outBuf, count) {
    const board = this.board
    const side = this.turn
    const p = board[sq]
    if (p === EMPTY || (side === WHITE ? p < 0 : p > 0)) return count

    const enemy = -side
    const type = p > 0 ? p : -p
    const row = sq >> 3
    const col = sq & 7

    if (type === PAWN) {
      const pawnDir = side === WHITE ? -1 : 1
      const startRow = side === WHITE ? 6 : 1
      const promoRow = side === WHITE ? 0 : 7
      const epRow = side === WHITE ? 2 : 5
      const epSq = this.epSquare

      const r1 = row + pawnDir
      if (r1 >= 0 && r1 <= 7) {
        const to1 = (r1 << 3) | col
        if (board[to1] === EMPTY) {
          if (r1 === promoRow) {
            for (let pi = 0; pi < 4; pi++) {
              outBuf[count++] = packMove(sq, to1, PROMO_ORDER[pi], FLAG_NORMAL)
            }
          } else {
            outBuf[count++] = packMove(sq, to1, 0, FLAG_NORMAL)
            if (row === startRow) {
              const to2 = ((row + pawnDir * 2) << 3) | col
              if (board[to2] === EMPTY) {
                outBuf[count++] = packMove(sq, to2, 0, FLAG_NORMAL)
              }
            }
          }
        }

        // Diagonal captures (left and right)
        for (let dc = -1; dc <= 1; dc += 2) {
          const nc = col + dc
          if (nc < 0 || nc > 7) continue
          const capTo = (r1 << 3) | nc
          const target = board[capTo]
          if (target !== EMPTY && (side === WHITE ? target < 0 : target > 0)) {
            if (r1 === promoRow) {
              for (let pi = 0; pi < 4; pi++) {
                outBuf[count++] = packMove(sq, capTo, PROMO_ORDER[pi], FLAG_CAPTURE)
              }
            } else {
              outBuf[count++] = packMove(sq, capTo, 0, FLAG_CAPTURE)
            }
          } else if (
            capTo === epSq &&
            r1 === epRow &&
            board[(row << 3) | nc] === -PAWN * side
          ) {
            outBuf[count++] = packMove(sq, capTo, 0, FLAG_CAPTURE | FLAG_EP)
          }
        }
      }
    } else if (type === KNIGHT) {
      for (let i = 0; i < 8; i++) {
        const nr = row + KNIGHT_DR[i]
        const nc = col + KNIGHT_DC[i]
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue
        const to = (nr << 3) | nc
        const target = board[to]
        if (target === EMPTY) {
          outBuf[count++] = packMove(sq, to, 0, FLAG_NORMAL)
        } else if (side === WHITE ? target < 0 : target > 0) {
          outBuf[count++] = packMove(sq, to, 0, FLAG_CAPTURE)
        }
      }
    } else if (type === KING) {
      for (let i = 0; i < 8; i++) {
        const nr = row + KING_DR[i]
        const nc = col + KING_DC[i]
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue
        const to = (nr << 3) | nc
        const target = board[to]
        if (target === EMPTY) {
          outBuf[count++] = packMove(sq, to, 0, FLAG_NORMAL)
        } else if (side === WHITE ? target < 0 : target > 0) {
          outBuf[count++] = packMove(sq, to, 0, FLAG_CAPTURE)
        }
      }

      // Castling
      if (side === WHITE && sq === 60) {
        if (
          (this.castling & CASTLE_WK) &&
          board[61] === EMPTY &&
          board[62] === EMPTY &&
          board[63] === ROOK &&
          !this.isSquareAttacked(60, enemy) &&
          !this.isSquareAttacked(61, enemy) &&
          !this.isSquareAttacked(62, enemy)
        ) {
          outBuf[count++] = packMove(60, 62, 0, FLAG_CASTLE)
        }
        if (
          (this.castling & CASTLE_WQ) &&
          board[59] === EMPTY &&
          board[58] === EMPTY &&
          board[57] === EMPTY &&
          board[56] === ROOK &&
          !this.isSquareAttacked(60, enemy) &&
          !this.isSquareAttacked(59, enemy) &&
          !this.isSquareAttacked(58, enemy)
        ) {
          outBuf[count++] = packMove(60, 58, 0, FLAG_CASTLE)
        }
      } else if (side === BLACK && sq === 4) {
        if (
          (this.castling & CASTLE_BK) &&
          board[5] === EMPTY &&
          board[6] === EMPTY &&
          board[7] === -ROOK &&
          !this.isSquareAttacked(4, enemy) &&
          !this.isSquareAttacked(5, enemy) &&
          !this.isSquareAttacked(6, enemy)
        ) {
          outBuf[count++] = packMove(4, 6, 0, FLAG_CASTLE)
        }
        if (
          (this.castling & CASTLE_BQ) &&
          board[3] === EMPTY &&
          board[2] === EMPTY &&
          board[1] === EMPTY &&
          board[0] === -ROOK &&
          !this.isSquareAttacked(4, enemy) &&
          !this.isSquareAttacked(3, enemy) &&
          !this.isSquareAttacked(2, enemy)
        ) {
          outBuf[count++] = packMove(4, 2, 0, FLAG_CASTLE)
        }
      }
    } else {
      // Sliding pieces: BISHOP, ROOK, QUEEN
      if (type === BISHOP || type === QUEEN) {
        for (let d = 0; d < 4; d++) {
          const dr = BISHOP_DR[d]
          const dc = BISHOP_DC[d]
          let nr = row + dr
          let nc = col + dc
          while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
            const to = (nr << 3) | nc
            const target = board[to]
            if (target === EMPTY) {
              outBuf[count++] = packMove(sq, to, 0, FLAG_NORMAL)
            } else {
              if (side === WHITE ? target < 0 : target > 0) {
                outBuf[count++] = packMove(sq, to, 0, FLAG_CAPTURE)
              }
              break
            }
            nr += dr
            nc += dc
          }
        }
      }
      if (type === ROOK || type === QUEEN) {
        for (let d = 0; d < 4; d++) {
          const dr = ROOK_DR[d]
          const dc = ROOK_DC[d]
          let nr = row + dr
          let nc = col + dc
          while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
            const to = (nr << 3) | nc
            const target = board[to]
            if (target === EMPTY) {
              outBuf[count++] = packMove(sq, to, 0, FLAG_NORMAL)
            } else {
              if (side === WHITE ? target < 0 : target > 0) {
                outBuf[count++] = packMove(sq, to, 0, FLAG_CAPTURE)
              }
              break
            }
            nr += dr
            nc += dc
          }
        }
      }
    }

    return count
  }

  /**
   * Generates pseudo-legal moves originating at `fromSq` into `outBuf`. Returns move count.
   */
  generatePseudoMovesFrom(fromSq, outBuf) {
    if (fromSq < 0 || fromSq > 63) return 0
    return this._generatePseudoMovesForSquare(fromSq, outBuf, 0)
  }

  /**
   * Generates pseudo-legal moves for all squares into `outBuf` (Int32Array). Returns move count.
   */
  generatePseudoMoves(outBuf) {
    let count = 0
    for (let sq = 0; sq < 64; sq++) {
      count = this._generatePseudoMovesForSquare(sq, outBuf, count)
    }
    return count
  }

  /**
   * Generates pseudo-legal captures (including en passant) and pawn promotions
   * into `outBuf` (Int32Array). Skips quiet moves and castling for fast quiescence
   * search. Returns move count.
   */
  generatePseudoCaptures(outBuf) {
    const board = this.board
    const side = this.turn
    const isWhite = side === WHITE
    const pawnDir = isWhite ? -1 : 1
    const promoRow = isWhite ? 0 : 7
    const epRow = isWhite ? 2 : 5
    const epSq = this.epSquare
    let count = 0

    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq]
      if (p === EMPTY || (isWhite ? p < 0 : p > 0)) continue

      const type = p > 0 ? p : -p
      const row = sq >> 3
      const col = sq & 7

      if (type === PAWN) {
        const r1 = row + pawnDir
        if (r1 < 0 || r1 > 7) continue

        // Quiet promotion push
        if (r1 === promoRow) {
          const to1 = (r1 << 3) | col
          if (board[to1] === EMPTY) {
            outBuf[count++] = packMove(sq, to1, QUEEN, FLAG_NORMAL)
            outBuf[count++] = packMove(sq, to1, KNIGHT, FLAG_NORMAL)
          }
        }

        // Diagonal captures & capture-promotions & en passant
        for (let dc = -1; dc <= 1; dc += 2) {
          const nc = col + dc
          if (nc < 0 || nc > 7) continue
          const capTo = (r1 << 3) | nc
          const target = board[capTo]
          if (target !== EMPTY && (isWhite ? target < 0 : target > 0)) {
            if (r1 === promoRow) {
              outBuf[count++] = packMove(sq, capTo, QUEEN, FLAG_CAPTURE)
              outBuf[count++] = packMove(sq, capTo, KNIGHT, FLAG_CAPTURE)
            } else {
              outBuf[count++] = packMove(sq, capTo, 0, FLAG_CAPTURE)
            }
          } else if (
            capTo === epSq &&
            r1 === epRow &&
            board[(row << 3) | nc] === -PAWN * side
          ) {
            outBuf[count++] = packMove(sq, capTo, 0, FLAG_CAPTURE | FLAG_EP)
          }
        }
      } else if (type === KNIGHT) {
        for (let i = 0; i < 8; i++) {
          const nr = row + KNIGHT_DR[i]
          const nc = col + KNIGHT_DC[i]
          if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue
          const to = (nr << 3) | nc
          const target = board[to]
          if (target !== EMPTY && (isWhite ? target < 0 : target > 0)) {
            outBuf[count++] = packMove(sq, to, 0, FLAG_CAPTURE)
          }
        }
      } else if (type === KING) {
        for (let i = 0; i < 8; i++) {
          const nr = row + KING_DR[i]
          const nc = col + KING_DC[i]
          if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue
          const to = (nr << 3) | nc
          const target = board[to]
          if (target !== EMPTY && (isWhite ? target < 0 : target > 0)) {
            outBuf[count++] = packMove(sq, to, 0, FLAG_CAPTURE)
          }
        }
      } else {
        if (type === BISHOP || type === QUEEN) {
          for (let d = 0; d < 4; d++) {
            const dr = BISHOP_DR[d]
            const dc = BISHOP_DC[d]
            let nr = row + dr
            let nc = col + dc
            while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
              const to = (nr << 3) | nc
              const target = board[to]
              if (target !== EMPTY) {
                if (isWhite ? target < 0 : target > 0) {
                  outBuf[count++] = packMove(sq, to, 0, FLAG_CAPTURE)
                }
                break
              }
              nr += dr
              nc += dc
            }
          }
        }
        if (type === ROOK || type === QUEEN) {
          for (let d = 0; d < 4; d++) {
            const dr = ROOK_DR[d]
            const dc = ROOK_DC[d]
            let nr = row + dr
            let nc = col + dc
            while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
              const to = (nr << 3) | nc
              const target = board[to]
              if (target !== EMPTY) {
                if (isWhite ? target < 0 : target > 0) {
                  outBuf[count++] = packMove(sq, to, 0, FLAG_CAPTURE)
                }
                break
              }
              nr += dr
              nc += dc
            }
          }
        }
      }
    }

    return count
  }

  /**
   * Applies a packed move and pushes undo state onto the fixed undo stack.
   * Zero allocations.
   */
  makeMove(m) {
    const board = this.board
    const from = moveFrom(m)
    const to = moveTo(m)
    const promo = movePromo(m)
    const flags = moveFlags(m)
    const side = this.turn

    const ply = this._undoPly
    if (ply >= MAX_UNDO) {
      // Fail loudly: silently skipping the undo record would make the next
      // unmakeMove() (e.g. inside generateLegalMoves) revert the WRONG ply.
      throw new Error('ChessEngine undo stack overflow (' + MAX_UNDO + ' plies)')
    }
    this._undoMove[ply] = m
    this._undoCastling[ply] = this.castling
    this._undoEp[ply] = this.epSquare
    this._undoHalfmove[ply] = this.halfmove
    this._undoKingW[ply] = this.kingSqW
    this._undoKingB[ply] = this.kingSqB

    const moving = board[from]
    const movingType = moving > 0 ? moving : -moving
    let captured = board[to]

    if (flags & FLAG_EP) {
      const capSq = (from & 56) | (to & 7)
      captured = board[capSq]
      board[capSq] = EMPTY
    }

    this._undoCaptured[ply] = captured
    this._undoPly = ply + 1

    board[from] = EMPTY
    board[to] = promo ? promo * side : moving

    if (flags & FLAG_CASTLE) {
      if (to === 62) {
        board[63] = EMPTY
        board[61] = ROOK
      } else if (to === 58) {
        board[56] = EMPTY
        board[59] = ROOK
      } else if (to === 6) {
        board[7] = EMPTY
        board[5] = -ROOK
      } else if (to === 2) {
        board[0] = EMPTY
        board[3] = -ROOK
      }
    }

    if (movingType === KING) {
      if (side === WHITE) this.kingSqW = to
      else this.kingSqB = to
    }

    // Update en passant square
    if (movingType === PAWN && (to - from === 16 || from - to === 16)) {
      this.epSquare = (from + to) >> 1
    } else {
      this.epSquare = -1
    }

    // Update castling rights
    this.castling &= CASTLING_MASK[from] & CASTLING_MASK[to]

    // Update clocks
    if (movingType === PAWN || captured !== EMPTY) {
      this.halfmove = 0
    } else {
      this.halfmove++
    }
    if (side === BLACK) {
      this.fullmove++
    }
    this.turn = -side
  }

  /**
   * Reverts the most recent `makeMove`. Zero allocations.
   */
  unmakeMove() {
    if (this._undoPly <= 0) return false
    const ply = --this._undoPly
    const m = this._undoMove[ply]
    const captured = this._undoCaptured[ply]

    const from = moveFrom(m)
    const to = moveTo(m)
    const promo = movePromo(m)
    const flags = moveFlags(m)

    const side = -this.turn
    this.turn = side
    if (side === BLACK) {
      this.fullmove--
    }

    this.castling = this._undoCastling[ply]
    this.epSquare = this._undoEp[ply]
    this.halfmove = this._undoHalfmove[ply]
    this.kingSqW = this._undoKingW[ply]
    this.kingSqB = this._undoKingB[ply]

    const board = this.board
    const movedPiece = promo ? PAWN * side : board[to]
    board[from] = movedPiece

    if (flags & FLAG_EP) {
      board[to] = EMPTY
      const capSq = (from & 56) | (to & 7)
      board[capSq] = captured
    } else {
      board[to] = captured
    }

    if (flags & FLAG_CASTLE) {
      if (to === 62) {
        board[61] = EMPTY
        board[63] = ROOK
      } else if (to === 58) {
        board[59] = EMPTY
        board[56] = ROOK
      } else if (to === 6) {
        board[5] = EMPTY
        board[7] = -ROOK
      } else if (to === 2) {
        board[3] = EMPTY
        board[0] = -ROOK
      }
    }

    return true
  }

  /**
   * Generates all legal moves into `outBuf` (defaults to internal `_legalBuf`).
   * An optional `pseudoBuf` can be supplied by recursive search callers to avoid
   * clobbering parent ply buffers. Returns count of legal moves written.
   */
  generateLegalMoves(outBuf = this._legalBuf, pseudoBuf = this._pseudoBuf) {
    const pseudoCount = this.generatePseudoMoves(pseudoBuf)
    const mover = this.turn
    let legalCount = 0

    for (let i = 0; i < pseudoCount; i++) {
      const m = pseudoBuf[i]
      this.makeMove(m)
      if (!this.isKingInCheck(mover)) {
        outBuf[legalCount++] = m
      }
      this.unmakeMove()
    }
    return legalCount
  }

  /**
   * Writes legal moves originating at `fromSq` into `outBuf`. Returns count.
   * Generates only pseudo-moves for `fromSq` instead of scanning all 64 squares.
   */
  generateLegalMovesFrom(fromSq, outBuf) {
    const pseudoCount = this.generatePseudoMovesFrom(fromSq, this._pseudoBuf)
    if (pseudoCount === 0) return 0
    const mover = this.turn
    let count = 0
    for (let i = 0; i < pseudoCount; i++) {
      const m = this._pseudoBuf[i]
      this.makeMove(m)
      if (!this.isKingInCheck(mover)) {
        outBuf[count++] = m
      }
      this.unmakeMove()
    }
    return count
  }

  hasLegalMoves() {
    const pseudoCount = this.generatePseudoMoves(this._pseudoBuf)
    const mover = this.turn
    for (let i = 0; i < pseudoCount; i++) {
      const m = this._pseudoBuf[i]
      this.makeMove(m)
      const ok = !this.isKingInCheck(mover)
      this.unmakeMove()
      if (ok) return true
    }
    return false
  }

  isCheckmate() {
    return this.isInCheck() && !this.hasLegalMoves()
  }

  isStalemate() {
    return !this.isInCheck() && !this.hasLegalMoves()
  }

  isFiftyMoveDraw() {
    return this.halfmove >= 100
  }

  /**
   * Checks standard FIDE insufficient mating material draws:
   * K vs K, K+N vs K, K+B vs K, and K+B vs K+B (or same-color bishops only).
   */
  isInsufficientMaterial() {
    const board = this.board
    let knights = 0
    let bishops = 0
    let bishopColorMask = 0

    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq]
      if (p === EMPTY) continue
      const type = p > 0 ? p : -p
      if (type === KING) continue
      if (type === PAWN || type === ROOK || type === QUEEN) return false
      if (type === KNIGHT) {
        knights++
        if (knights + bishops > 1) return false
      } else if (type === BISHOP) {
        bishops++
        const sqColor = (((sq >> 3) + (sq & 7)) & 1)
        bishopColorMask |= 1 << sqColor
        if (knights > 0 || bishopColorMask === 3) return false
      }
    }

    // K vs K, K+N vs K, K+B vs K, or bishops exclusively on one square color
    return true
  }

  isDraw() {
    return this.isStalemate() || this.isFiftyMoveDraw() || this.isInsufficientMaterial()
  }

  isGameOver() {
    return this.isCheckmate() || this.isDraw()
  }

  /**
   * Compact position identity key (piece placement, turn, castling, effective EP)
   * suitable for threefold-repetition detection in full games.
   */
  getPositionKey() {
    const fen = this.toFen()
    const parts = fen.split(' ')
    let ep = parts[3]
    if (ep !== '-' && this.epSquare >= 0) {
      // Only include EP square if an enemy pawn can actually capture onto it
      const epRow = this.epSquare >> 3
      const epCol = this.epSquare & 7
      const srcRow = epRow + (this.turn === WHITE ? 1 : -1)
      const moverPawn = PAWN * this.turn
      const canCapture =
        srcRow >= 0 &&
        srcRow <= 7 &&
        ((epCol > 0 && this.board[(srcRow << 3) | (epCol - 1)] === moverPawn) ||
          (epCol < 7 && this.board[(srcRow << 3) | (epCol + 1)] === moverPawn))
      if (!canCapture) ep = '-'
    }
    return parts[0] + ' ' + parts[1] + ' ' + parts[2] + ' ' + ep
  }

  /**
   * Checks if moving from `fromSq` to `toSq` is a legal pawn promotion.
   */
  needsPromotion(fromSq, toSq) {
    const total = this.generateLegalMovesFrom(fromSq, this._legalBuf)
    for (let i = 0; i < total; i++) {
      const m = this._legalBuf[i]
      if (moveTo(m) === toSq && movePromo(m) !== 0) {
        return true
      }
    }
    return false
  }

  /**
   * Finds a matching packed legal move for (fromSq, toSq, promoType). Returns 0 if illegal.
   */
  findLegalMove(fromSq, toSq, promoType = 0) {
    const total = this.generateLegalMovesFrom(fromSq, this._legalBuf)
    for (let i = 0; i < total; i++) {
      const m = this._legalBuf[i]
      if (moveTo(m) === toSq && movePromo(m) === promoType) {
        return m
      }
    }
    return 0
  }

  /**
   * Finds a matching packed legal move from a UCI string (e.g. "e2e4", "e7e8q"). Returns 0 if illegal.
   */
  findLegalMoveUci(uci) {
    if (typeof uci !== 'string' || (uci.length !== 4 && uci.length !== 5)) return 0
    const fromSq = algToSquare(uci.slice(0, 2))
    const toSq = algToSquare(uci.slice(2, 4))
    if (fromSq < 0 || toSq < 0) return 0
    let promoType = 0
    if (uci.length === 5) {
      promoType = promoCharToType(uci[4])
      if (promoType === 0) return 0
    }
    return this.findLegalMove(fromSq, toSq, promoType)
  }

  /**
   * Validates and plays a UCI move. Returns packed move (>0) on success, 0 if illegal.
   */
  makeUciMove(uci) {
    const m = this.findLegalMoveUci(uci)
    if (!m) return 0
    this.makeMove(m)
    return m
  }

  /**
   * Convenience helper (for tests/debugging): returns array of legal UCI strings.
   */
  getLegalUciMoves() {
    const count = this.generateLegalMoves(this._legalBuf)
    const res = new Array(count)
    for (let i = 0; i < count; i++) {
      res[i] = moveToUci(this._legalBuf[i])
    }
    return res
  }
}
