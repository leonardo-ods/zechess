/**
 * Pure full-game session state machine and compact save store
 * (QuickJS & Node compatible, zero external deps).
 *
 * Shared by Offline Bot (Phase 1) and Lichess Online (Phase 2).
 * Keeps serialized state under 300 bytes for resident LocalStorage.
 */

import {
  ChessEngine,
  START_FEN,
  WHITE,
  BLACK,
  algToSquare,
  squareToAlg,
  moveFrom,
  moveTo,
  moveToUci,
} from './chess-engine.js'

export const BOT_GAME_STORAGE_KEY = 'chess_bot_game_v1'
export const GAME_SAVE_VERSION = 1

export const GAME_STATUS_PLAYING = 'playing'
export const GAME_STATUS_CHECKMATE = 'checkmate'
export const GAME_STATUS_STALEMATE = 'stalemate'
export const GAME_STATUS_DRAW_50 = 'draw_50'
export const GAME_STATUS_DRAW_INSUFFICIENT = 'draw_insufficient'
export const GAME_STATUS_DRAW_REPETITION = 'draw_repetition'
export const GAME_STATUS_RESIGNED = 'resigned'
export const GAME_STATUS_ABORTED = 'aborted'
export const GAME_STATUS_OUT_OF_TIME = 'out_of_time'

export const VALID_BOT_LEVELS = ['easy', 'medium', 'hard']

const MAX_SAVED_REP_HASHES = 16

/**
 * Deterministic unsigned 32-bit FNV-1a hash (zero BigInt, QuickJS safe).
 */
export function hashPositionKey(key) {
  let h = 0x811c9dc5
  const s = String(key || '')
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export function normalizeBotLevel(level) {
  if (level === 'easy' || level === 'medium' || level === 'hard') {
    return level
  }
  return 'medium'
}

export function normalizeSavedBotGame(raw) {
  if (raw === null || raw === undefined || raw === '') return null

  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch (e) {
      return null
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null
  }

  if (typeof parsed.f !== 'string') return null
  const fen = parsed.f.trim()
  const fenParts = fen.split(/\s+/)
  if (fenParts.length < 4 || fenParts[0].split('/').length !== 8) {
    return null
  }

  const color = parsed.c === 'b' ? 'b' : 'w'
  const level = normalizeBotLevel(parsed.l)
  const lastMove =
    typeof parsed.m === 'string' && parsed.m.length === 4 ? parsed.m : ''

  const rep = []
  if (Array.isArray(parsed.r)) {
    const start = Math.max(0, parsed.r.length - MAX_SAVED_REP_HASHES)
    for (let i = start; i < parsed.r.length; i++) {
      const entry = parsed.r[i]
      if (typeof entry === 'string' && entry.length > 0) {
        const val = parseInt(entry, 36)
        if (Number.isFinite(val)) rep.push((val >>> 0).toString(36))
      } else if (typeof entry === 'number' && Number.isFinite(entry)) {
        rep.push((entry >>> 0).toString(36))
      }
    }
  }

  const fullMove = parseInt(fenParts[5], 10)
  return {
    v: GAME_SAVE_VERSION,
    f: fen,
    c: color,
    l: level,
    m: lastMove,
    r: rep,
    fullMove: Number.isFinite(fullMove) && fullMove > 0 ? fullMove : 1,
  }
}

export class GameSession {
  constructor() {
    this.engine = new ChessEngine()
    this.playerColor = WHITE
    this.level = 'medium'
    this.status = GAME_STATUS_PLAYING
    this.winner = 0
    this.lastMoveFrom = -1
    this.lastMoveTo = -1
    this._posHashes = []
    this._moveMeta = []
    this.startNew()
  }

  startNew({ playerColor = WHITE, level = 'medium', fen = START_FEN } = {}) {
    this.engine.loadFen(fen || START_FEN)
    this.playerColor = playerColor === BLACK ? BLACK : WHITE
    this.level = normalizeBotLevel(level)
    this.status = GAME_STATUS_PLAYING
    this.winner = 0
    this.lastMoveFrom = -1
    this.lastMoveTo = -1
    this._moveMeta = []
    this._posHashes = [hashPositionKey(this.engine.getPositionKey())]
    this._updateStatus()
    return this.status
  }

  isPlayerTurn() {
    return this.status === GAME_STATUS_PLAYING && this.engine.turn === this.playerColor
  }

  isGameOver() {
    return this.status !== GAME_STATUS_PLAYING
  }

  getFullMoveNumber() {
    return this.engine.fullmove
  }

  getPositionHashSet() {
    const len = this._posHashes.length
    const minIdx = Math.max(0, len - 1 - this.engine.halfmove)
    const counts = new Map()
    for (let i = minIdx; i < len; i++) {
      const h = this._posHashes[i]
      counts.set(h, (counts.get(h) || 0) + 1)
    }
    // Include current reversible-window position hashes in a Set for draw avoidance
    const set = new Set()
    for (const [h] of counts) {
      set.add(h)
    }
    return set
  }

  getRepetitionHashes() {
    const len = this._posHashes.length
    const minIdx = Math.max(0, len - 1 - this.engine.halfmove)
    return this._posHashes.slice(minIdx)
  }

  applyMove(fromSq, toSq, promoType = 0) {
    if (this.status !== GAME_STATUS_PLAYING) {
      return { ok: false, reason: 'game_over' }
    }
    const move = this.engine.findLegalMove(fromSq, toSq, promoType)
    if (!move) {
      return { ok: false, reason: 'illegal' }
    }
    return this._commitMove(move)
  }

  applyUciMove(uci) {
    if (this.status !== GAME_STATUS_PLAYING) {
      return { ok: false, reason: 'game_over' }
    }
    const move = this.engine.findLegalMoveUci(uci)
    if (!move) {
      return { ok: false, reason: 'illegal' }
    }
    return this._commitMove(move)
  }

  _commitMove(move) {
    this._moveMeta.push({
      mover: this.engine.turn,
      prevLastFrom: this.lastMoveFrom,
      prevLastTo: this.lastMoveTo,
    })

    this.engine.makeMove(move)
    this.lastMoveFrom = moveFrom(move)
    this.lastMoveTo = moveTo(move)
    this._posHashes.push(hashPositionKey(this.engine.getPositionKey()))
    this._updateStatus()

    return {
      ok: true,
      move,
      uci: moveToUci(move),
      status: this.status,
      winner: this.winner,
    }
  }

  _countCurrentRepetitions() {
    const len = this._posHashes.length
    if (len === 0) return 0
    const target = this._posHashes[len - 1]
    const minIdx = Math.max(0, len - 1 - this.engine.halfmove)
    let count = 0
    for (let i = len - 1; i >= minIdx; i -= 2) {
      if (this._posHashes[i] === target) count++
    }
    return count
  }

  _updateStatus() {
    if (this.engine.isCheckmate()) {
      this.status = GAME_STATUS_CHECKMATE
      this.winner = -this.engine.turn
      return
    }
    if (this.engine.isStalemate()) {
      this.status = GAME_STATUS_STALEMATE
      this.winner = 0
      return
    }
    if (this.engine.isFiftyMoveDraw()) {
      this.status = GAME_STATUS_DRAW_50
      this.winner = 0
      return
    }
    if (this.engine.isInsufficientMaterial()) {
      this.status = GAME_STATUS_DRAW_INSUFFICIENT
      this.winner = 0
      return
    }
    if (this._countCurrentRepetitions() >= 3) {
      this.status = GAME_STATUS_DRAW_REPETITION
      this.winner = 0
      return
    }
    this.status = GAME_STATUS_PLAYING
    this.winner = 0
  }

  canUndo() {
    if (this._moveMeta.length === 0 || this.engine._undoPly <= 0) return false
    for (let i = this._moveMeta.length - 1; i >= 0; i--) {
      if (this._moveMeta[i].mover === this.playerColor) return true
    }
    return false
  }

  /**
   * Reverts moves back to the player's most recent turn:
   * - If the bot already replied, undoes 2 plies (bot + player).
   * - If only the player moved (before bot reply or after player's mate/draw), undoes 1 ply.
   */
  undoPlayerTurn() {
    if (!this.canUndo()) {
      return { ok: false, undone: 0 }
    }

    let undone = 0
    while (this._moveMeta.length > 0 && this.engine._undoPly > 0) {
      const meta = this._moveMeta.pop()
      this.engine.unmakeMove()
      if (this._posHashes.length > 1) {
        this._posHashes.pop()
      }
      this.lastMoveFrom = meta.prevLastFrom
      this.lastMoveTo = meta.prevLastTo
      undone++
      if (meta.mover === this.playerColor) break
    }

    this.status = GAME_STATUS_PLAYING
    this.winner = 0
    return { ok: undone > 0, undone }
  }

  resign(side = this.playerColor) {
    if (this.status !== GAME_STATUS_PLAYING) return false
    this.status = GAME_STATUS_RESIGNED
    this.winner = side === BLACK ? WHITE : BLACK
    return true
  }

  /**
   * Reverts exactly 1 ply (used for Correspondence move confirmation cancel
   * and rolling back failed remote move submissions).
   */
  undoLastMove() {
    if (this._moveMeta.length === 0 || this.engine._undoPly <= 0) {
      return { ok: false }
    }
    const meta = this._moveMeta.pop()
    this.engine.unmakeMove()
    if (this._posHashes.length > 1) {
      this._posHashes.pop()
    }
    this.lastMoveFrom = meta.prevLastFrom
    this.lastMoveTo = meta.prevLastTo
    this.status = GAME_STATUS_PLAYING
    this.winner = 0
    return { ok: true }
  }

  /**
   * Loads an external position (e.g., Lichess active or exported game)
   * without touching offline bot storage.
   */
  loadExternalPosition({
    fen = START_FEN,
    playerColor = WHITE,
    lastMove = '',
    status = null,
    winner = 0,
  } = {}) {
    this.engine.loadFen(fen || START_FEN)
    this.playerColor = playerColor === BLACK ? BLACK : WHITE
    this._moveMeta = []

    const lm = typeof lastMove === 'string' ? lastMove.trim().toLowerCase() : ''
    if (lm.length >= 4) {
      const fromSq = algToSquare(lm.slice(0, 2))
      const toSq = algToSquare(lm.slice(2, 4))
      this.lastMoveFrom = fromSq >= 0 && toSq >= 0 ? fromSq : -1
      this.lastMoveTo = fromSq >= 0 && toSq >= 0 ? toSq : -1
    } else {
      this.lastMoveFrom = -1
      this.lastMoveTo = -1
    }

    this._posHashes = [hashPositionKey(this.engine.getPositionKey())]
    if (status && status !== GAME_STATUS_PLAYING) {
      this.status = status
      this.winner = winner === WHITE || winner === BLACK ? winner : 0
    } else {
      this._updateStatus()
    }
    return this.status
  }

  serialize() {
    const len = this._posHashes.length
    const tailCount = Math.min(len, this.engine.halfmove + 1, MAX_SAVED_REP_HASHES)
    const startIdx = Math.max(0, len - tailCount)
    const r = []
    for (let i = startIdx; i < len; i++) {
      r.push((this._posHashes[i] >>> 0).toString(36))
    }

    const lastMove =
      this.lastMoveFrom >= 0 && this.lastMoveTo >= 0
        ? squareToAlg(this.lastMoveFrom) + squareToAlg(this.lastMoveTo)
        : ''

    return {
      v: GAME_SAVE_VERSION,
      f: this.engine.toFen(),
      c: this.playerColor === BLACK ? 'b' : 'w',
      l: this.level,
      m: lastMove,
      r,
    }
  }

  loadSaved(raw) {
    const norm = normalizeSavedBotGame(raw)
    if (!norm) {
      this.startNew()
      return false
    }

    try {
      this.engine.loadFen(norm.f)
    } catch (e) {
      this.startNew()
      return false
    }

    this.playerColor = norm.c === 'b' ? BLACK : WHITE
    this.level = norm.l
    this._moveMeta = []

    if (norm.m.length === 4) {
      const fromSq = algToSquare(norm.m.slice(0, 2))
      const toSq = algToSquare(norm.m.slice(2, 4))
      if (fromSq >= 0 && toSq >= 0) {
        this.lastMoveFrom = fromSq
        this.lastMoveTo = toSq
      } else {
        this.lastMoveFrom = -1
        this.lastMoveTo = -1
      }
    } else {
      this.lastMoveFrom = -1
      this.lastMoveTo = -1
    }

    const hashes = []
    for (let i = 0; i < norm.r.length; i++) {
      const v = parseInt(norm.r[i], 36)
      if (Number.isFinite(v)) hashes.push(v >>> 0)
    }
    const curHash = hashPositionKey(this.engine.getPositionKey())
    if (hashes.length === 0 || hashes[hashes.length - 1] !== curHash) {
      hashes.push(curHash)
    }
    this._posHashes = hashes

    this._updateStatus()
    return true
  }
}

export function createBotGameStore(storage, storageKey = BOT_GAME_STORAGE_KEY) {
  function load() {
    if (!storage || typeof storage.getItem !== 'function') return null
    try {
      const raw = storage.getItem(storageKey)
      return normalizeSavedBotGame(raw)
    } catch (e) {
      return null
    }
  }

  function save(serialized) {
    const norm = normalizeSavedBotGame(serialized)
    if (!norm) return false
    const compact = {
      v: norm.v,
      f: norm.f,
      c: norm.c,
      l: norm.l,
      m: norm.m,
      r: norm.r,
    }
    if (storage && typeof storage.setItem === 'function') {
      try {
        storage.setItem(storageKey, JSON.stringify(compact))
        return true
      } catch (e) {
        return false
      }
    }
    return false
  }

  function clear() {
    if (!storage) return
    try {
      if (typeof storage.removeItem === 'function') {
        storage.removeItem(storageKey)
      } else if (typeof storage.setItem === 'function') {
        storage.setItem(storageKey, '')
      }
    } catch (e) {
      // Silent fallback
    }
  }

  function hasActiveGame() {
    return load() !== null
  }

  return {
    load,
    save,
    clear,
    hasActiveGame,
  }
}
