import test from 'node:test'
import assert from 'node:assert/strict'

import {
  LICHESS_TOKEN_URL,
  SETTINGS_APP_TEXT,
  normalizeToken,
  maskToken,
  parseConnectionStatus,
  getSettingsAppText,
  formatErrorText,
} from '../lib/lichess-settings.js'

test('LICHESS_TOKEN_URL requests only board:play and challenge:write scopes', () => {
  assert.ok(LICHESS_TOKEN_URL.startsWith('https://lichess.org/account/oauth/token/create?'))
  assert.ok(LICHESS_TOKEN_URL.includes('scopes[]=board:play'))
  assert.ok(LICHESS_TOKEN_URL.includes('scopes[]=challenge:write'))
  assert.ok(LICHESS_TOKEN_URL.includes('description=ZeChess'))
  assert.equal(LICHESS_TOKEN_URL.includes('challenge:read'), false)
})

test('normalizeToken and maskToken sanitize and avoid exposing full secrets', () => {
  assert.equal(normalizeToken('  Bearer lip_abcdef1234  '), 'lip_abcdef1234')
  assert.equal(normalizeToken('lip_xyz9876'), 'lip_xyz9876')
  assert.equal(normalizeToken('   '), '')
  assert.equal(normalizeToken(null), '')

  assert.equal(maskToken(''), '')
  assert.equal(maskToken('short'), '••••')
  assert.equal(maskToken('lip_abcdef1234'), 'lip_••••1234')
  assert.equal(maskToken('Bearer 1234567890abcd'), '••••abcd')
})

test('parseConnectionStatus handles valid, invalid, and corrupt JSON safely', () => {
  assert.deepEqual(parseConnectionStatus(null), { state: 'idle', username: '', code: '', message: '' })
  assert.deepEqual(parseConnectionStatus('{broken'), { state: 'idle', username: '', code: '', message: '' })
  assert.deepEqual(parseConnectionStatus('[]'), { state: 'idle', username: '', code: '', message: '' })
  assert.deepEqual(
    parseConnectionStatus(JSON.stringify({ state: 'ok', username: 'leo', ts: 1 })),
    { state: 'ok', username: 'leo', code: '', message: '' }
  )
  assert.deepEqual(
    parseConnectionStatus({ state: 'error', code: 'UNAUTHORIZED', message: 'bad' }),
    { state: 'error', username: '', code: 'UNAUTHORIZED', message: 'bad' }
  )
  assert.deepEqual(
    parseConnectionStatus({ state: 'testing' }),
    { state: 'testing', username: '', code: '', message: '' }
  )
})

test('SETTINGS_APP_TEXT exposes complete EN and PT parity and error messages', () => {
  const enKeys = Object.keys(SETTINGS_APP_TEXT.en).sort()
  const ptKeys = Object.keys(SETTINGS_APP_TEXT.pt).sort()
  assert.deepEqual(ptKeys, enKeys)
  for (const k of enKeys) {
    assert.ok(SETTINGS_APP_TEXT.en[k].trim().length > 0)
    assert.ok(SETTINGS_APP_TEXT.pt[k].trim().length > 0)
  }
  assert.equal(getSettingsAppText('pt-BR').testBtn, 'Testar Conexão')
  assert.equal(getSettingsAppText('en-US').testBtn, 'Test Connection')
  assert.ok(formatErrorText('pt', 'UNAUTHORIZED').includes('board:play'))
  assert.ok(formatErrorText('en', 'RATE_LIMITED').includes('60'))
  assert.ok(formatErrorText('en', 'UNKNOWN').length > 0)
})
