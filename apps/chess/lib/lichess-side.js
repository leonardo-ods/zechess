/**
 * Pure Side Service request router and Settings App trigger handler
 * (QuickJS / Side Service / Node compatible, zero Zepp OS or ZML imports).
 *
 * Security invariant: `lichess_token` stays strictly on the phone inside
 * `settingsStorage` and is NEVER included in any response sent to the watch.
 */

export const STORAGE_TOKEN_KEY = 'lichess_token'
export const STORAGE_USERNAME_KEY = 'lichess_username'
export const STORAGE_STATUS_KEY = 'lichess_status'
export const STORAGE_TEST_REQ_KEY = 'lichess_test_req'

function readItem(storage, key) {
  if (!storage || typeof storage.getItem !== 'function') return ''
  try {
    const val = storage.getItem(key)
    return val === null || val === undefined ? '' : String(val)
  } catch (e) {
    return ''
  }
}

function writeItem(storage, key, value) {
  if (!storage || typeof storage.setItem !== 'function') return
  try {
    storage.setItem(key, value)
  } catch (e) {
    // Silent fallback
  }
}

function deleteItem(storage, key) {
  if (!storage) return
  try {
    if (typeof storage.removeItem === 'function') {
      storage.removeItem(key)
    } else if (typeof storage.setItem === 'function') {
      storage.setItem(key, '')
    }
  } catch (e) {
    // Silent fallback
  }
}

export function createSideController({
  client,
  storage,
  now = () => Date.now(),
} = {}) {
  async function ensureUsername() {
    const cached = readItem(storage, STORAGE_USERNAME_KEY).trim()
    if (cached) return { ok: true, username: cached }
    const acc = await client.getAccount()
    if (acc.ok && acc.username) {
      writeItem(storage, STORAGE_USERNAME_KEY, acc.username)
    }
    return acc
  }

  async function handleWatchRequest(req) {
    const method = req && typeof req.method === 'string' ? req.method : ''
    const params = req && req.params && typeof req.params === 'object' ? req.params : {}

    switch (method) {
      case 'LICHESS_STATUS': {
        const token = readItem(storage, STORAGE_TOKEN_KEY).trim()
        if (!token) {
          return { ok: false, code: 'NO_TOKEN' }
        }
        const acc = await ensureUsername()
        if (!acc.ok) return acc
        return { ok: true, linked: true, username: acc.username }
      }

      case 'LICHESS_PLAYING': {
        const listRes = await client.listActiveGames(params.maxGames)
        if (!listRes.ok) return listRes
        let username = readItem(storage, STORAGE_USERNAME_KEY).trim()
        if (!username) {
          const acc = await client.getAccount()
          if (acc.ok && acc.username) {
            username = acc.username
            writeItem(storage, STORAGE_USERNAME_KEY, username)
          }
        }
        return {
          ok: true,
          username,
          games: listRes.games,
        }
      }

      case 'LICHESS_SYNC_GAME':
        return client.syncGame(params.gameId)

      case 'LICHESS_NEW_AI':
        return client.createAiGame({
          level: params.level,
          color: params.color,
          days: params.days,
        })

      case 'LICHESS_NEW_CORR':
        return client.createCorrespondenceSeek({
          days: params.days,
          color: params.color,
          rated: params.rated,
        })

      case 'LICHESS_MOVE':
        return client.playMove(params.gameId, params.uci)

      case 'LICHESS_TAKEBACK':
        return client.requestTakeback(params.gameId)

      case 'LICHESS_RESIGN': {
        const resignRes = await client.resignGame(params.gameId)
        if (!resignRes.ok && resignRes.status === 400) {
          const abortRes = await client.abortGame(params.gameId)
          if (abortRes.ok) {
            return { ok: true, aborted: true }
          }
        }
        return resignRes
      }

      case 'LICHESS_ABORT':
        return client.abortGame(params.gameId)

      default:
        return { ok: false, code: 'UNKNOWN_METHOD' }
    }
  }

  async function handleSettingsChange(event) {
    const key = event && event.key ? event.key : ''
    const newValue = event ? event.newValue : undefined

    if (key === STORAGE_TOKEN_KEY) {
      if (!String(newValue || '').trim()) {
        deleteItem(storage, STORAGE_USERNAME_KEY)
      }
      return { handled: true }
    }

    if (key === STORAGE_TEST_REQ_KEY && newValue) {
      const acc = await client.getAccount()
      if (acc.ok) {
        writeItem(storage, STORAGE_USERNAME_KEY, acc.username)
        writeItem(
          storage,
          STORAGE_STATUS_KEY,
          JSON.stringify({ state: 'ok', username: acc.username, ts: now() })
        )
      } else {
        deleteItem(storage, STORAGE_USERNAME_KEY)
        writeItem(
          storage,
          STORAGE_STATUS_KEY,
          JSON.stringify({
            state: 'error',
            code: acc.code || 'API_ERROR',
            message: acc.message || '',
            ts: now(),
          })
        )
      }
      return { handled: true, result: acc }
    }

    return { handled: false }
  }

  return {
    handleWatchRequest,
    handleSettingsChange,
  }
}
