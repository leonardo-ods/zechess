import test from 'node:test'
import assert from 'node:assert/strict'

import {
  RATE_LIMIT_BACKOFF_MS,
  encodeFormBody,
  parseResponseBody,
  compactActiveGame,
  filterAndSortActiveGames,
  LichessClient,
} from '../lib/lichess-client.js'
import {
  STORAGE_TOKEN_KEY,
  STORAGE_USERNAME_KEY,
  STORAGE_STATUS_KEY,
  STORAGE_TEST_REQ_KEY,
  createSideController,
} from '../lib/lichess-side.js'

function createMemoryStorage(initial = {}) {
  const map = { ...initial }
  return {
    data: map,
    getItem(k) {
      return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null
    },
    setItem(k, v) {
      map[k] = v
    },
    removeItem(k) {
      delete map[k]
    },
  }
}

test('encodeFormBody and parseResponseBody handle Zepp OS quirks safely', () => {
  assert.equal(
    encodeFormBody({ level: 4, color: 'white', days: 3, empty: '', skip: undefined }),
    'level=4&color=white&days=3'
  )
  assert.equal(encodeFormBody({ desc: 'a b&c' }), 'desc=a%20b%26c')

  assert.deepEqual(parseResponseBody('{"ok":true,"id":"abc"}'), { ok: true, id: 'abc' })
  assert.deepEqual(parseResponseBody({ username: 'alice' }), { username: 'alice' })
  assert.deepEqual(parseResponseBody(''), {})
  assert.deepEqual(parseResponseBody(null), {})
  assert.deepEqual(parseResponseBody('plain text'), { raw: 'plain text' })
})

test('filterAndSortActiveGames filters to standard corr/ai, sorts myTurn first, caps & stays compact', () => {
  const sampleGames = [
    // Excluded: blitz
    { gameId: 'blitz1', variant: { key: 'standard' }, speed: 'blitz', source: 'lobby', isMyTurn: true, opponent: { username: 'fast', rating: 1500 } },
    // Excluded: rapid
    { gameId: 'rapid1', variant: { key: 'standard' }, speed: 'rapid', source: 'lobby', isMyTurn: true, opponent: { username: 'mid', rating: 1500 } },
    // Excluded: chess960 correspondence
    { gameId: 'c960a', variant: { key: 'chess960' }, speed: 'correspondence', source: 'lobby', isMyTurn: true, opponent: { username: 'weird', rating: 1500 } },
    // Included: corr opponent turn
    { gameId: 'wait1', variant: { key: 'standard' }, speed: 'correspondence', isMyTurn: false, color: 'black', fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', lastMove: 'e2e4', secondsLeft: 86400, opponent: { username: 'bob_with_very_long_username', rating: 1620 } },
    // Included: AI my turn (no secondsLeft)
    { gameId: 'ai1', variant: { key: 'standard' }, speed: 'correspondence', source: 'ai', isMyTurn: true, color: 'white', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', opponent: { ai: 4 } },
    // Included: corr my turn urgent
    { gameId: 'urg1', variant: { key: 'standard' }, speed: 'correspondence', isMyTurn: true, color: 'white', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', secondsLeft: 7200, opponent: { username: 'carol', rating: 1410 } },
  ]

  const result = filterAndSortActiveGames(sampleGames, 12)
  assert.deepEqual(
    result.map((g) => g.id),
    ['urg1', 'ai1', 'wait1']
  )
  assert.equal(result[0].t, 1)
  assert.equal(result[0].s, 'corr')
  assert.equal(result[1].opp, 'Stockfish Lv 4')
  assert.equal(result[1].ai, 4)
  assert.equal(result[1].s, 'ai')
  assert.equal(result[2].opp.length, 18)
  assert.equal(result[2].c, 'b')
  assert.equal(result[2].t, 0)

  // Verify 12 realistic active games stay strictly under 2 KB for BLE transfer
  const twelve = []
  for (let i = 0; i < 16; i++) {
    twelve.push({
      gameId: 'gm0000' + String(i).padStart(2, '0'),
      variant: { key: 'standard' },
      speed: 'correspondence',
      isMyTurn: i % 2 === 0,
      color: i % 2 === 0 ? 'white' : 'black',
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
      lastMove: 'b8c6',
      secondsLeft: 10000 + i * 3600,
      opponent: { username: 'player_' + i, rating: 1500 + i },
    })
  }
  const capped = filterAndSortActiveGames(twelve, 12)
  assert.equal(capped.length, 12)
  assert.ok(capped[0].t === 1 && capped[7].t === 1 && capped[8].t === 0)
  const payloadBytes = Buffer.byteLength(JSON.stringify(capped), 'utf8')
  assert.ok(payloadBytes < 2048, `Active games payload too large: ${payloadBytes} bytes`)

  // Direct compactActiveGame fallback checks
  assert.equal(compactActiveGame({}).opp, 'Opponent')
  assert.equal(compactActiveGame({}).sec, -1)
})

test('LichessClient executes requests strictly sequentially (max 1 in flight)', async () => {
  let inFlight = 0
  let maxInFlight = 0
  const resolvers = []

  const client = new LichessClient({
    getToken: () => 'lip_secret_test',
    fetchImpl: () => {
      inFlight++
      if (inFlight > maxInFlight) maxInFlight = inFlight
      return new Promise((resolve) => {
        resolvers.push(() => {
          inFlight--
          resolve({ status: 200, body: JSON.stringify({ username: 'leo' }) })
        })
      })
    },
  })

  const p1 = client.getAccount()
  const p2 = client.getAccount()
  const p3 = client.getAccount()

  await Promise.resolve()
  assert.equal(resolvers.length, 1, 'only 1 HTTP request may start immediately')
  resolvers.shift()()
  await p1
  await Promise.resolve()
  assert.equal(resolvers.length, 1)
  resolvers.shift()()
  await p2
  await Promise.resolve()
  assert.equal(resolvers.length, 1)
  resolvers.shift()()
  await p3

  assert.equal(maxInFlight, 1)
})

test('LichessClient enforces 60s backoff on HTTP 429 and returns NO_TOKEN when unlinked', async () => {
  let clock = 100000
  let calls = 0
  let nextStatus = 429

  const client = new LichessClient({
    getToken: () => 'lip_abc',
    now: () => clock,
    fetchImpl: async () => {
      calls++
      return {
        status: nextStatus,
        body: nextStatus === 200 ? { username: 'leo' } : { error: 'rate limit' },
      }
    },
  })

  const r1 = await client.getAccount()
  assert.equal(r1.ok, false)
  assert.equal(r1.code, 'RATE_LIMITED')
  assert.equal(r1.retryAfterMs, RATE_LIMIT_BACKOFF_MS)
  assert.equal(calls, 1)

  // Within backoff window: does NOT call fetch
  clock += 30000
  const r2 = await client.getAccount()
  assert.equal(r2.ok, false)
  assert.equal(r2.code, 'RATE_LIMITED')
  assert.equal(r2.retryAfterMs, 30000)
  assert.equal(calls, 1)

  // After 60s window: recovers and succeeds
  clock += 30001
  nextStatus = 200
  const r3 = await client.getAccount()
  assert.deepEqual(r3, { ok: true, username: 'leo' })
  assert.equal(calls, 2)

  // Empty token never calls fetch
  let unlinkedCalls = 0
  const unlinked = new LichessClient({
    getToken: () => '   ',
    fetchImpl: async () => {
      unlinkedCalls++
      return { status: 200, body: {} }
    },
  })
  assert.deepEqual(await unlinked.getAccount(), { ok: false, code: 'NO_TOKEN' })
  assert.equal(unlinkedCalls, 0)
})

test('LichessClient builds valid endpoints for AI, Correspondence seek, moves, takeback, resign, abort, and sync', async () => {
  const seen = []
  let activePayload = []

  const client = new LichessClient({
    getToken: () => '  Bearer lip_token123  ',
    fetchImpl: async (opts) => {
      seen.push(opts)
      assert.equal(opts.headers.Authorization, 'Bearer lip_token123')
      if (opts.url.endsWith('/api/challenge/ai')) {
        return {
          status: 200,
          body: JSON.stringify({
            id: 'aiGame01',
            player: 'black',
            fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          }),
        }
      }
      if (opts.url.endsWith('/api/board/seek')) {
        return { status: 200, body: { id: 'seek01' } }
      }
      if (opts.url.includes('/api/account/playing')) {
        return { status: 200, body: { nowPlaying: activePayload } }
      }
      if (opts.url.includes('/game/export/ended01')) {
        return {
          status: 200,
          body: { id: 'ended01', status: 'mate', winner: 'white', lastFen: '6k1/5Q2/6K1/8/8/8/8/8 b - - 0 40' },
        }
      }
      return { status: 200, body: '{"ok":true}' }
    },
  })

  // AI game clamps level and omits clock.limit/clock.increment
  const ai = await client.createAiGame({ level: 99, color: 'b', days: 3 })
  assert.equal(ai.ok, true)
  assert.equal(ai.game.id, 'aiGame01')
  assert.equal(ai.game.ai, 8)
  assert.equal(ai.game.c, 'b')
  assert.equal(ai.game.t, 0)
  assert.equal(seen[0].body, 'level=8&color=black&days=3')
  assert.equal(seen[0].body.includes('clock'), false)

  // Correspondence seek validates days and omits time/increment
  const seek = await client.createCorrespondenceSeek({ days: 4, color: 'w', rated: true })
  assert.deepEqual(seek, { ok: true, seekId: 'seek01' })
  assert.equal(seen[1].body, 'days=3&color=white&rated=true&variant=standard')

  // Move / takeback / resign / abort
  assert.deepEqual(await client.playMove('g123', 'E2E4'), { ok: true })
  assert.equal(seen[2].url.endsWith('/api/board/game/g123/move/e2e4'), true)
  assert.deepEqual(await client.requestTakeback('g123'), { ok: true })
  assert.equal(seen[3].url.endsWith('/api/board/game/g123/takeback/yes'), true)
  assert.deepEqual(await client.resignGame('g123'), { ok: true })
  assert.equal(seen[4].url.endsWith('/api/board/game/g123/resign'), true)
  assert.deepEqual(await client.abortGame('g123'), { ok: true })
  assert.equal(seen[5].url.endsWith('/api/board/game/g123/abort'), true)

  // syncGame returns active entry when present
  activePayload = [
    { gameId: 'live01', variant: { key: 'standard' }, speed: 'correspondence', isMyTurn: true, color: 'white', fen: 'start', opponent: { username: 'ana', rating: 1500 } },
  ]
  const liveSync = await client.syncGame('live01')
  assert.equal(liveSync.ok, true)
  assert.equal(liveSync.active, true)
  assert.equal(liveSync.game.opp, 'ana')

  // syncGame falls back to export when game ended
  const endSync = await client.syncGame('ended01')
  assert.equal(endSync.ok, true)
  assert.equal(endSync.active, false)
  assert.equal(endSync.game.status, 'mate')
  assert.equal(endSync.game.winner, 'w')
})

test('createSideController routes BLE requests, falls back resign->abort, and never leaks token', async () => {
  const secretToken = 'lip_super_secret_token_999'
  const storage = createMemoryStorage({ [STORAGE_TOKEN_KEY]: secretToken })
  let accountStatus = 200
  let resignStatus = 400

  const client = new LichessClient({
    getToken: () => storage.getItem(STORAGE_TOKEN_KEY),
    fetchImpl: async (opts) => {
      if (opts.url.endsWith('/api/account')) {
        return {
          status: accountStatus,
          body: accountStatus === 200 ? { username: 'leonardo' } : { error: 'bad token' },
        }
      }
      if (opts.url.includes('/api/account/playing')) {
        return { status: 200, body: { nowPlaying: [] } }
      }
      if (opts.url.endsWith('/resign')) {
        return { status: resignStatus, body: resignStatus === 400 ? { error: 'cannot resign' } : { ok: true } }
      }
      if (opts.url.endsWith('/abort')) {
        return { status: 200, body: { ok: true } }
      }
      return { status: 200, body: { ok: true } }
    },
  })

  const controller = createSideController({ client, storage, now: () => 123456 })

  // LICHESS_PLAYING caches username and never includes token
  const playingRes = await controller.handleWatchRequest({ method: 'LICHESS_PLAYING' })
  assert.deepEqual(playingRes, { ok: true, username: 'leonardo', games: [] })
  assert.equal(storage.getItem(STORAGE_USERNAME_KEY), 'leonardo')
  assert.equal(JSON.stringify(playingRes).includes(secretToken), false)

  // LICHESS_STATUS never includes token
  const statusRes = await controller.handleWatchRequest({ method: 'LICHESS_STATUS' })
  assert.deepEqual(statusRes, { ok: true, linked: true, username: 'leonardo' })
  assert.equal(JSON.stringify(statusRes).includes(secretToken), false)

  // LICHESS_RESIGN falls back to abort on HTTP 400
  const resignRes = await controller.handleWatchRequest({
    method: 'LICHESS_RESIGN',
    params: { gameId: 'g1' },
  })
  assert.deepEqual(resignRes, { ok: true, aborted: true })

  // Unknown method
  assert.deepEqual(await controller.handleWatchRequest({ method: 'NOPE' }), {
    ok: false,
    code: 'UNKNOWN_METHOD',
  })

  // Settings App connection test: success
  await controller.handleSettingsChange({ key: STORAGE_TEST_REQ_KEY, newValue: '1' })
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_STATUS_KEY)), {
    state: 'ok',
    username: 'leonardo',
    ts: 123456,
  })

  // Settings App connection test: unauthorized clears cached username
  accountStatus = 401
  await controller.handleSettingsChange({ key: STORAGE_TEST_REQ_KEY, newValue: '2' })
  assert.equal(storage.getItem(STORAGE_USERNAME_KEY), null)
  const errStatus = JSON.parse(storage.getItem(STORAGE_STATUS_KEY))
  assert.equal(errStatus.state, 'error')
  assert.equal(errStatus.code, 'UNAUTHORIZED')

  // Clearing token deletes cached username
  storage.setItem(STORAGE_USERNAME_KEY, 'leonardo')
  await controller.handleSettingsChange({ key: STORAGE_TOKEN_KEY, newValue: '' })
  assert.equal(storage.getItem(STORAGE_USERNAME_KEY), null)
})
