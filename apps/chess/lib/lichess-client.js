/**
 * Pure Lichess REST client (QuickJS / Side Service / Node compatible, 0 deps).
 *
 * Designed specifically for Zepp OS Side Service constraints:
 * - Finite HTTP requests only (no NDJSON streaming)
 * - Single-object fetch({ url, method, headers, body, timeout }) signature
 * - Defensive res.body parsing (JSON string or pre-parsed object)
 * - Strict sequential queue (1 HTTP request in flight at a time)
 * - Automatic 60s backoff on HTTP 429
 */

export const LICHESS_BASE_URL = 'https://lichess.org'
export const RATE_LIMIT_BACKOFF_MS = 60000
export const DEFAULT_REQUEST_TIMEOUT_MS = 10000
export const DEFAULT_MAX_ACTIVE_GAMES = 12
export const MAX_ACTIVE_GAMES_LIMIT = 15
export const VALID_CORR_DAYS = [1, 2, 3, 5, 7]

const MAX_OPP_NAME_LEN = 18

/**
 * Encodes a flat object into application/x-www-form-urlencoded format
 * without relying on URLSearchParams (safe across embedded JS engines).
 */
export function encodeFormBody(params) {
  if (!params || typeof params !== 'object') return ''
  const keys = Object.keys(params)
  const parts = []
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]
    const v = params[k]
    if (v === undefined || v === null || v === '') continue
    parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)))
  }
  return parts.join('&')
}

/**
 * Parses a Zepp OS Side Service response body defensively.
 * Depending on phone OS / Zepp version, `res.body` can arrive as either
 * a raw JSON string, an already-parsed object, or empty/null.
 */
export function parseResponseBody(rawBody) {
  if (rawBody === null || rawBody === undefined || rawBody === '') {
    return {}
  }
  if (typeof rawBody === 'object') {
    return rawBody
  }
  if (typeof rawBody === 'string') {
    const trimmed = rawBody.trim()
    if (!trimmed) return {}
    try {
      return JSON.parse(trimmed)
    } catch (e) {
      return { raw: trimmed }
    }
  }
  return {}
}

function truncateText(str, maxLen) {
  const s = String(str || '').trim()
  if (s.length <= maxLen) return s
  return s.slice(0, maxLen)
}

function normalizeColorParam(color) {
  if (color === 'white' || color === 'w') return 'white'
  if (color === 'black' || color === 'b') return 'black'
  return 'random'
}

/**
 * Compacts a Lichess `nowPlaying` entry into a slim BLE-friendly object (~130 B).
 */
export function compactActiveGame(game) {
  const g = game && typeof game === 'object' ? game : {}
  const oppObj = g.opponent && typeof g.opponent === 'object' ? g.opponent : {}
  const aiLevel =
    typeof oppObj.ai === 'number' && oppObj.ai > 0 ? Math.min(8, Math.round(oppObj.ai)) : 0
  const isAi = g.source === 'ai' || aiLevel > 0
  const oppName = isAi
    ? aiLevel > 0
      ? 'Stockfish Lv ' + aiLevel
      : 'Stockfish'
    : truncateText(oppObj.username || oppObj.id || 'Opponent', MAX_OPP_NAME_LEN)

  const rating = typeof oppObj.rating === 'number' && Number.isFinite(oppObj.rating)
    ? Math.round(oppObj.rating)
    : 0
  const sec =
    typeof g.secondsLeft === 'number' && Number.isFinite(g.secondsLeft)
      ? Math.max(0, Math.round(g.secondsLeft))
      : -1

  return {
    id: String(g.gameId || g.id || ''),
    opp: oppName,
    ai: aiLevel,
    r: rating,
    c: g.color === 'black' ? 'b' : 'w',
    t: g.isMyTurn ? 1 : 0,
    f: typeof g.fen === 'string' ? g.fen : '',
    m: typeof g.lastMove === 'string' ? g.lastMove : '',
    s: isAi ? 'ai' : 'corr',
    sec,
  }
}

/**
 * Filters Lichess `nowPlaying` games to standard Correspondence + AI games,
 * sorts `isMyTurn: true` first (and urgent correspondence clocks first),
 * caps to 1..15 entries, and compacts each item for BLE transfer.
 */
export function filterAndSortActiveGames(nowPlaying, maxGames = DEFAULT_MAX_ACTIVE_GAMES) {
  if (!Array.isArray(nowPlaying)) return []
  const cap = Math.min(
    MAX_ACTIVE_GAMES_LIMIT,
    Math.max(1, Math.round(Number(maxGames) || DEFAULT_MAX_ACTIVE_GAMES))
  )

  const filtered = []
  for (let i = 0; i < nowPlaying.length; i++) {
    const g = nowPlaying[i]
    if (!g || typeof g !== 'object') continue
    const variantKey = g.variant && typeof g.variant === 'object' ? g.variant.key : 'standard'
    if (variantKey && variantKey !== 'standard') continue
    const hasAi = g.opponent && typeof g.opponent.ai === 'number' && g.opponent.ai > 0
    const isCorr = g.speed === 'correspondence'
    const isAi = g.source === 'ai' || hasAi
    if (!isCorr && !isAi) continue
    filtered.push(g)
  }

  filtered.sort((a, b) => {
    const ta = a.isMyTurn ? 1 : 0
    const tb = b.isMyTurn ? 1 : 0
    if (ta !== tb) return tb - ta

    const sa = typeof a.secondsLeft === 'number' && a.secondsLeft >= 0 ? a.secondsLeft : Infinity
    const sb = typeof b.secondsLeft === 'number' && b.secondsLeft >= 0 ? b.secondsLeft : Infinity
    if (sa !== sb) return sa - sb

    const idA = String(a.gameId || a.id || '')
    const idB = String(b.gameId || b.id || '')
    return idA < idB ? -1 : idA > idB ? 1 : 0
  })

  const limit = Math.min(cap, filtered.length)
  const out = new Array(limit)
  for (let i = 0; i < limit; i++) {
    out[i] = compactActiveGame(filtered[i])
  }
  return out
}

export class LichessClient {
  constructor({
    fetchImpl,
    getToken,
    now = () => Date.now(),
    baseUrl = LICHESS_BASE_URL,
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  } = {}) {
    this._fetch = fetchImpl
    this._getToken = getToken
    this._now = now
    this._baseUrl = String(baseUrl || LICHESS_BASE_URL).replace(/\/+$/, '')
    this._timeoutMs = timeoutMs
    this._queue = Promise.resolve()
    this._rateLimitedUntil = 0
  }

  _enqueue(task) {
    const run = this._queue.then(task, task)
    // Keep the chain alive even if an unexpected error escapes
    this._queue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  _request({ path, method = 'GET', headers, body }) {
    return this._enqueue(async () => {
      const tokenRaw = typeof this._getToken === 'function' ? this._getToken() : ''
      const token = String(tokenRaw || '').trim().replace(/^Bearer\s+/i, '').trim()
      if (!token) {
        return { ok: false, code: 'NO_TOKEN' }
      }

      const currentNow = this._now()
      if (currentNow < this._rateLimitedUntil) {
        return {
          ok: false,
          code: 'RATE_LIMITED',
          status: 429,
          retryAfterMs: this._rateLimitedUntil - currentNow,
        }
      }

      if (typeof this._fetch !== 'function') {
        return { ok: false, code: 'NETWORK_ERROR', message: 'fetch unavailable' }
      }

      const reqHeaders = {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json',
        ...(headers || {}),
      }

      const reqOpts = {
        url: this._baseUrl + path,
        method,
        headers: reqHeaders,
        timeout: this._timeoutMs,
      }
      if (body !== undefined) {
        reqOpts.body = body
      }

      let res
      try {
        res = await this._fetch(reqOpts)
      } catch (err) {
        return {
          ok: false,
          code: 'NETWORK_ERROR',
          message: err && err.message ? String(err.message) : String(err || 'network error'),
        }
      }

      const status =
        res && typeof res.status === 'number'
          ? res.status
          : res && typeof res.statusCode === 'number'
            ? res.statusCode
            : 0
      const data = parseResponseBody(res ? res.body : undefined)

      if (status === 429) {
        this._rateLimitedUntil = this._now() + RATE_LIMIT_BACKOFF_MS
        return {
          ok: false,
          code: 'RATE_LIMITED',
          status: 429,
          retryAfterMs: RATE_LIMIT_BACKOFF_MS,
        }
      }

      if (status === 401 || status === 403) {
        return {
          ok: false,
          code: 'UNAUTHORIZED',
          status,
          message: typeof data.error === 'string' ? data.error : 'Unauthorized',
        }
      }

      if (status < 200 || status >= 300) {
        return {
          ok: false,
          code: 'API_ERROR',
          status,
          message:
            typeof data.error === 'string'
              ? data.error
              : typeof data.raw === 'string'
                ? truncateText(data.raw, 80)
                : 'HTTP ' + status,
        }
      }

      return { ok: true, status, data }
    })
  }

  async getAccount() {
    const res = await this._request({ path: '/api/account', method: 'GET' })
    if (!res.ok) return res
    const username = res.data.username || res.data.id || ''
    if (!username) {
      return { ok: false, code: 'API_ERROR', status: res.status, message: 'Missing username' }
    }
    return { ok: true, username: String(username) }
  }

  async listActiveGames(maxGames = DEFAULT_MAX_ACTIVE_GAMES) {
    const res = await this._request({ path: '/api/account/playing?nb=50', method: 'GET' })
    if (!res.ok) return res
    const games = filterAndSortActiveGames(res.data.nowPlaying, maxGames)
    return { ok: true, games }
  }

  async getGameExport(gameId) {
    const id = String(gameId || '').trim()
    if (!id) return { ok: false, code: 'API_ERROR', message: 'Missing gameId' }
    const res = await this._request({
      path:
        '/game/export/' +
        encodeURIComponent(id) +
        '?moves=false&tags=false&clocks=false&evals=false&opening=false&lastFen=true',
      method: 'GET',
    })
    if (!res.ok) return res
    const d = res.data
    const winner = d.winner === 'white' ? 'w' : d.winner === 'black' ? 'b' : ''
    return {
      ok: true,
      game: {
        id: String(d.id || id),
        status: typeof d.status === 'string' ? d.status : '',
        winner,
        fen: typeof d.lastFen === 'string' ? d.lastFen : '',
        lastMove: typeof d.lastMove === 'string' ? d.lastMove : '',
      },
    }
  }

  async syncGame(gameId) {
    const id = String(gameId || '').trim()
    if (!id) return { ok: false, code: 'API_ERROR', message: 'Missing gameId' }
    const listRes = await this.listActiveGames(MAX_ACTIVE_GAMES_LIMIT)
    if (!listRes.ok) return listRes
    for (let i = 0; i < listRes.games.length; i++) {
      if (listRes.games[i].id === id) {
        return { ok: true, active: true, game: listRes.games[i] }
      }
    }
    const expRes = await this.getGameExport(id)
    if (!expRes.ok) return expRes
    return { ok: true, active: false, game: expRes.game }
  }

  async createAiGame({ level = 4, color = 'random', days } = {}) {
    const lvlNum = Math.round(Number(level))
    const clampedLevel = Number.isFinite(lvlNum)
      ? Math.min(8, Math.max(1, lvlNum))
      : 4
    const normalizedColor = normalizeColorParam(color)
    const params = {
      level: clampedLevel,
      color: normalizedColor,
    }
    const daysNum = Math.round(Number(days))
    if (Number.isFinite(daysNum) && daysNum >= 1 && daysNum <= 15) {
      params.days = daysNum
    }

    const res = await this._request({
      path: '/api/challenge/ai',
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: encodeFormBody(params),
    })
    if (!res.ok) return res

    const d = res.data
    const fen =
      typeof d.fen === 'string' && d.fen
        ? d.fen
        : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    const sideToMove = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w'
    const playerColor = d.player === 'black' ? 'b' : 'w'
    return {
      ok: true,
      game: {
        id: String(d.id || ''),
        opp: 'Stockfish Lv ' + clampedLevel,
        ai: clampedLevel,
        r: 0,
        c: playerColor,
        t: playerColor === sideToMove ? 1 : 0,
        f: fen,
        m: '',
        s: 'ai',
        sec: -1,
      },
    }
  }

  async createCorrespondenceSeek({ days = 3, color = 'random', rated = false } = {}) {
    const daysNum = Math.round(Number(days))
    const safeDays = VALID_CORR_DAYS.indexOf(daysNum) >= 0 ? daysNum : 3
    const body = encodeFormBody({
      days: safeDays,
      color: normalizeColorParam(color),
      rated: rated ? 'true' : 'false',
      variant: 'standard',
    })

    const res = await this._request({
      path: '/api/board/seek',
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    })
    if (!res.ok) return res
    return { ok: true, seekId: String(res.data.id || '') }
  }

  async playMove(gameId, uci) {
    const id = String(gameId || '').trim()
    const move = String(uci || '').trim().toLowerCase()
    if (!id || !move) return { ok: false, code: 'API_ERROR', message: 'Missing move params' }
    const res = await this._request({
      path:
        '/api/board/game/' +
        encodeURIComponent(id) +
        '/move/' +
        encodeURIComponent(move),
      method: 'POST',
    })
    if (!res.ok) return res
    return { ok: true }
  }

  async requestTakeback(gameId) {
    const id = String(gameId || '').trim()
    if (!id) return { ok: false, code: 'API_ERROR', message: 'Missing gameId' }
    const res = await this._request({
      path: '/api/board/game/' + encodeURIComponent(id) + '/takeback/yes',
      method: 'POST',
    })
    if (!res.ok) return res
    return { ok: true }
  }

  async resignGame(gameId) {
    const id = String(gameId || '').trim()
    if (!id) return { ok: false, code: 'API_ERROR', message: 'Missing gameId' }
    const res = await this._request({
      path: '/api/board/game/' + encodeURIComponent(id) + '/resign',
      method: 'POST',
    })
    if (!res.ok) return res
    return { ok: true }
  }

  async abortGame(gameId) {
    const id = String(gameId || '').trim()
    if (!id) return { ok: false, code: 'API_ERROR', message: 'Missing gameId' }
    const res = await this._request({
      path: '/api/board/game/' + encodeURIComponent(id) + '/abort',
      method: 'POST',
    })
    if (!res.ok) return res
    return { ok: true }
  }
}
