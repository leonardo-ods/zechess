/**
 * Puzzle Session State Machine (QuickJS & Node compatible).
 *
 * Accepts compact puzzle tuples:
 *   [id, fen, movesStr, rating, themesStr]
 * or normalized objects (for V2 online compatibility):
 *   { id, fen, moves, rating, themes }
 *
 * Contract:
 *   - `moves[0]` is the opponent's setup move (applied immediately on load
 *     and highlighted as lastMove).
 *   - Player plays `moves[1]`, opponent auto-replies `moves[2]`, etc.
 *   - Alternative checkmate: any legal player move delivering immediate
 *     checkmate is accepted as solving the puzzle.
 */

import {
  ChessEngine,
  WHITE,
  algToSquare,
  moveFrom,
  moveTo,
  moveToUci,
} from './chess-engine.js'
import { DEFAULT_LANG, getThemeLabel, t } from './i18n.js'

export const STATE_IDLE = 0
export const STATE_PLAYER_TURN = 1
export const STATE_OPPONENT_WAIT = 2
export const STATE_SOLVED = 3

// Prefer tactical themes over generic phase tags when choosing a single HUD label
const GENERIC_THEMES = {
  // The CC0 puzzle DB lists "mate" before "mateInN" (e.g. "mate mateIn2 middlegame short");
  // treat it as generic so the HUD shows the more specific "Mate em 2".
  mate: true,
  short: true,
  long: true,
  veryLong: true,
  oneMove: true,
  middlegame: true,
  endgame: true,
  opening: true,
  crushing: true,
  advantage: true,
  master: true,
  masterVsMaster: true,
  superGM: true,
}

export function normalizePuzzle(raw) {
  if (Array.isArray(raw)) {
    const movesStr = typeof raw[2] === 'string' ? raw[2].trim() : ''
    return {
      id: String(raw[0] || ''),
      fen: String(raw[1] || ''),
      moves: movesStr ? movesStr.split(/\s+/) : [],
      rating: Number(raw[3]) || 0,
      themes: String(raw[4] || ''),
    }
  }
  if (raw && typeof raw === 'object') {
    let moves = []
    if (Array.isArray(raw.moves)) {
      moves = raw.moves
    } else if (typeof raw.moves === 'string' && raw.moves.trim()) {
      moves = raw.moves.trim().split(/\s+/)
    }
    return {
      id: String(raw.id || ''),
      fen: String(raw.fen || ''),
      moves,
      rating: Number(raw.rating) || 0,
      themes: Array.isArray(raw.themes) ? raw.themes.join(' ') : String(raw.themes || ''),
    }
  }
  throw new Error('Invalid puzzle entry')
}

export function formatThemeLabel(themesStr, lang = DEFAULT_LANG) {
  if (!themesStr) return t(lang, 'theme.default')
  const tags = themesStr.trim().split(/\s+/)
  let fallback = ''
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i]
    const label = getThemeLabel(lang, tag)
    if (!label) continue
    if (!GENERIC_THEMES[tag]) return label
    if (!fallback) fallback = label
  }
  return fallback || t(lang, 'theme.default')
}

export class PuzzleSession {
  constructor() {
    this.engine = new ChessEngine()
    this.puzzle = null
    this.state = STATE_IDLE
    this.stepIndex = 0
    this.playerColor = WHITE
    this.lastMoveFrom = -1
    this.lastMoveTo = -1
    this.mistakes = 0
    this.hadMistake = false
    this.usedHint = false
    this.hintLevel = 0
    this.hintFrom = -1
    this.hintTo = -1
    this._solvedAltMateUci = ''
  }

  /**
   * Loads a puzzle (tuple or normalized object) and automatically applies
   * `moves[0]` (the opponent's setup move).
   */
  load(rawPuzzle, lang = DEFAULT_LANG) {
    const puzzle = normalizePuzzle(rawPuzzle)
    if (!puzzle.fen || puzzle.moves.length < 2) {
      throw new Error('Puzzle must have FEN and at least 2 UCI moves (setup + player)')
    }

    this.engine.loadFen(puzzle.fen)
    const setupMove = this.engine.makeUciMove(puzzle.moves[0])
    if (!setupMove) {
      throw new Error(
        'Illegal setup move ' + puzzle.moves[0] + ' for puzzle ' + puzzle.id
      )
    }

    this.puzzle = puzzle
    this.lastMoveFrom = moveFrom(setupMove)
    this.lastMoveTo = moveTo(setupMove)
    this.playerColor = this.engine.turn
    this.stepIndex = 1
    this.state = STATE_PLAYER_TURN
    this.mistakes = 0
    this.hadMistake = false
    this.usedHint = false
    this.hintLevel = 0
    this.hintFrom = -1
    this.hintTo = -1
    this._solvedAltMateUci = ''

    return {
      setupMove,
      playerColor: this.playerColor,
      themeLabel: formatThemeLabel(puzzle.themes, lang),
    }
  }

  restart() {
    if (!this.puzzle) return null
    return this.load(this.puzzle)
  }

  /**
   * Captures lightweight in-memory progress of the active puzzle so the page
   * can restore exact mid-puzzle state after returning from Settings.
   */
  getSnapshot() {
    if (!this.puzzle) return null
    return {
      puzzleId: this.puzzle.id,
      stepIndex: this.stepIndex,
      state: this.state,
      mistakes: this.mistakes,
      hadMistake: this.hadMistake,
      usedHint: this.usedHint,
      hintLevel: this.hintLevel,
      hintFrom: this.hintFrom,
      hintTo: this.hintTo,
      solvedAltMateUci: this._solvedAltMateUci || '',
    }
  }

  /**
   * Restores a puzzle from a snapshot created by `getSnapshot()`.
   * Falls back cleanly to a fresh `load()` if the snapshot does not match.
   */
  restoreSnapshot(rawPuzzle, snapshot, lang = DEFAULT_LANG) {
    const info = this.load(rawPuzzle, lang)
    if (!snapshot || !this.puzzle || snapshot.puzzleId !== this.puzzle.id) {
      return info
    }

    // Replay completed moves cleanly up to snapshot.stepIndex (or alt-mate)
    const targetStep = Math.max(1, Math.min(snapshot.stepIndex | 0, this.puzzle.moves.length))
    for (let i = 1; i < targetStep; i++) {
      const m = this.engine.makeUciMove(this.puzzle.moves[i])
      if (!m) {
        return this.load(rawPuzzle, lang)
      }
      this.lastMoveFrom = moveFrom(m)
      this.lastMoveTo = moveTo(m)
      this.stepIndex = i + 1
    }

    if (snapshot.state === STATE_SOLVED) {
      if (snapshot.solvedAltMateUci) {
        const m = this.engine.makeUciMove(snapshot.solvedAltMateUci)
        if (m) {
          this.lastMoveFrom = moveFrom(m)
          this.lastMoveTo = moveTo(m)
          this._solvedAltMateUci = snapshot.solvedAltMateUci
        }
      } else if (this.stepIndex < this.puzzle.moves.length) {
        const m = this.engine.makeUciMove(this.puzzle.moves[this.stepIndex])
        if (m) {
          this.lastMoveFrom = moveFrom(m)
          this.lastMoveTo = moveTo(m)
          this.stepIndex++
        }
      }
      this.state = STATE_SOLVED
    } else if (snapshot.state === STATE_OPPONENT_WAIT && this.stepIndex < this.puzzle.moves.length) {
      // Complete the pending opponent reply immediately on resume
      const m = this.engine.makeUciMove(this.puzzle.moves[this.stepIndex])
      if (m) {
        this.lastMoveFrom = moveFrom(m)
        this.lastMoveTo = moveTo(m)
        this.stepIndex++
      }
      this.state = this.stepIndex >= this.puzzle.moves.length ? STATE_SOLVED : STATE_PLAYER_TURN
    } else {
      this.state = this.stepIndex >= this.puzzle.moves.length ? STATE_SOLVED : STATE_PLAYER_TURN
    }

    this.mistakes = Math.max(0, snapshot.mistakes | 0)
    this.hadMistake = !!snapshot.hadMistake
    this.usedHint = !!snapshot.usedHint
    if (this.state === STATE_PLAYER_TURN) {
      this.hintLevel = snapshot.hintLevel | 0
      this.hintFrom = typeof snapshot.hintFrom === 'number' ? snapshot.hintFrom : -1
      this.hintTo = typeof snapshot.hintTo === 'number' ? snapshot.hintTo : -1
    }
    return info
  }

  getExpectedUci() {
    if (!this.puzzle || this.stepIndex >= this.puzzle.moves.length) return ''
    return this.puzzle.moves[this.stepIndex]
  }

  getPlayerTotalMoves() {
    if (!this.puzzle) return 0
    return Math.ceil((this.puzzle.moves.length - 1) / 2)
  }

  getPlayerCompletedMoves() {
    if (!this.puzzle) return 0
    if (this.state === STATE_SOLVED) return this.getPlayerTotalMoves()
    if (this.stepIndex <= 1) return 0
    return Math.floor(this.stepIndex / 2)
  }

  /**
   * Submits a player move by square indices and optional promotion piece type.
   * Returns:
   *   - { outcome: 'not_ready' }
   *   - { outcome: 'illegal' }
   *   - { outcome: 'wrong', move, expectedUci }
   *   - { outcome: 'correct', move, replyUci }
   *   - { outcome: 'solved', move, altMate }
   */
  submitMove(fromSq, toSq, promoType = 0) {
    if (this.state !== STATE_PLAYER_TURN || !this.puzzle) {
      return { outcome: 'not_ready' }
    }

    const move = this.engine.findLegalMove(fromSq, toSq, promoType)
    if (!move) {
      return { outcome: 'illegal' }
    }

    const playedUci = moveToUci(move)
    const expectedUci = this.puzzle.moves[this.stepIndex]

    if (playedUci === expectedUci) {
      this.engine.makeMove(move)
      this.lastMoveFrom = fromSq
      this.lastMoveTo = toSq
      this.hintLevel = 0
      this.hintFrom = -1
      this.hintTo = -1

      if (this.stepIndex >= this.puzzle.moves.length - 1) {
        this.state = STATE_SOLVED
        return { outcome: 'solved', move, altMate: false }
      }

      this.stepIndex++
      this.state = STATE_OPPONENT_WAIT
      return {
        outcome: 'correct',
        move,
        replyUci: this.puzzle.moves[this.stepIndex],
      }
    }

    // Check alternative checkmate (accepted as solved if legal move delivers checkmate)
    this.engine.makeMove(move)
    const deliversMate = this.engine.isCheckmate()
    if (deliversMate) {
      this.lastMoveFrom = fromSq
      this.lastMoveTo = toSq
      this.hintLevel = 0
      this.hintFrom = -1
      this.hintTo = -1
      this._solvedAltMateUci = playedUci
      this.state = STATE_SOLVED
      return { outcome: 'solved', move, altMate: true }
    }

    // Wrong move: revert immediately so engine state remains clean
    this.engine.unmakeMove()
    this.mistakes++
    this.hadMistake = true
    return { outcome: 'wrong', move, expectedUci }
  }

  /**
   * Applies the automatic opponent reply move after a correct player move.
   */
  applyOpponentReply() {
    if (this.state !== STATE_OPPONENT_WAIT || !this.puzzle) {
      return null
    }
    const replyUci = this.puzzle.moves[this.stepIndex]
    const move = this.engine.makeUciMove(replyUci)
    if (!move) {
      throw new Error(
        'Illegal opponent reply ' + replyUci + ' in puzzle ' + this.puzzle.id
      )
    }

    this.lastMoveFrom = moveFrom(move)
    this.lastMoveTo = moveTo(move)
    this.stepIndex++

    if (this.stepIndex >= this.puzzle.moves.length) {
      this.state = STATE_SOLVED
    } else {
      this.state = STATE_PLAYER_TURN
    }

    return { move, state: this.state }
  }

  /**
   * Requests progressive hint:
   *   Level 1: highlights origin square
   *   Level 2: highlights origin + destination squares
   */
  requestHint() {
    if (this.state !== STATE_PLAYER_TURN || !this.puzzle) return null
    const expectedUci = this.puzzle.moves[this.stepIndex]
    if (!expectedUci || expectedUci.length < 4) return null

    const fromSq = algToSquare(expectedUci.slice(0, 2))
    const toSq = algToSquare(expectedUci.slice(2, 4))
    this.usedHint = true

    if (this.hintLevel === 0) {
      this.hintLevel = 1
      this.hintFrom = fromSq
      this.hintTo = -1
    } else {
      this.hintLevel = 2
      this.hintFrom = fromSq
      this.hintTo = toSq
    }

    return {
      level: this.hintLevel,
      fromSq: this.hintFrom,
      toSq: this.hintTo,
      uci: expectedUci,
    }
  }
}
