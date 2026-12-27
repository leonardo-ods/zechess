import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DEFAULT_LANG,
  SUPPORTED_LANGS,
  TRANSLATIONS,
  THEME_TRANSLATIONS,
  normalizeLanguage,
  t,
  getThemeLabel,
} from '../lib/i18n.js'

function extractPlaceholders(str) {
  const matches = str.match(/\{[a-zA-Z0-9_]+\}/g) || []
  return [...new Set(matches)].sort()
}

test('i18n defaults to English and declares en + pt', () => {
  assert.equal(DEFAULT_LANG, 'en')
  assert.deepEqual(SUPPORTED_LANGS, ['en', 'pt'])
})

test('i18n has complete key and placeholder parity between en and pt', () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort()
  const ptKeys = Object.keys(TRANSLATIONS.pt).sort()

  assert.ok(enKeys.length > 0)
  assert.deepEqual(ptKeys, enKeys, 'en and pt must expose the exact same translation keys')

  for (const key of enKeys) {
    const enVal = TRANSLATIONS.en[key]
    const ptVal = TRANSLATIONS.pt[key]
    assert.equal(typeof enVal, 'string', `en.${key} must be string`)
    assert.equal(typeof ptVal, 'string', `pt.${key} must be string`)
    assert.ok(enVal.trim().length > 0, `en.${key} must not be empty`)
    assert.ok(ptVal.trim().length > 0, `pt.${key} must not be empty`)

    assert.deepEqual(
      extractPlaceholders(ptVal),
      extractPlaceholders(enVal),
      `Placeholder mismatch for key "${key}"`
    )
  }
})

test('THEME_TRANSLATIONS has complete key parity between en and pt', () => {
  const enTags = Object.keys(THEME_TRANSLATIONS.en).sort()
  const ptTags = Object.keys(THEME_TRANSLATIONS.pt).sort()

  assert.ok(enTags.length > 0)
  assert.deepEqual(ptTags, enTags, 'en and pt theme tables must have identical keys')

  for (const tag of enTags) {
    assert.ok(THEME_TRANSLATIONS.en[tag].trim().length > 0)
    assert.ok(THEME_TRANSLATIONS.pt[tag].trim().length > 0)
  }
})

test('normalizeLanguage maps locale variants and falls back to en', () => {
  assert.equal(normalizeLanguage('en'), 'en')
  assert.equal(normalizeLanguage('en-US'), 'en')
  assert.equal(normalizeLanguage('EN_GB'), 'en')
  assert.equal(normalizeLanguage('pt'), 'pt')
  assert.equal(normalizeLanguage('pt-BR'), 'pt')
  assert.equal(normalizeLanguage('PT_PT'), 'pt')
  assert.equal(normalizeLanguage('es'), 'en')
  assert.equal(normalizeLanguage(''), 'en')
  assert.equal(normalizeLanguage(null), 'en')
  assert.equal(normalizeLanguage(undefined), 'en')
  assert.equal(normalizeLanguage(123), 'en')
})

test('t() resolves en/pt strings, interpolates placeholders, and falls back to en', () => {
  assert.equal(t('en', 'puzzle.blackToPlay'), 'Black to play')
  assert.equal(t('pt', 'puzzle.blackToPlay'), 'Pretas jogam')
  assert.equal(t('en', 'puzzle.whiteToPlay'), 'White to play')
  assert.equal(t('pt', 'puzzle.whiteToPlay'), 'Brancas jogam')

  // Unknown or missing language falls back to English
  assert.equal(t(undefined, 'puzzle.blackToPlay'), 'Black to play')
  assert.equal(t('fr', 'puzzle.wrongMove'), 'Wrong — retry')
  assert.equal(t('de', 'settings.title'), 'Settings')

  // Placeholder interpolation
  assert.equal(
    t('en', 'home.subtitle', { solved: 12, total: 1050 }),
    'Chess · 12/1050 solved'
  )
  assert.equal(
    t('pt', 'home.subtitle', { solved: 12, total: 1050 }),
    'Chess · 12/1050 resolvidos'
  )
  assert.equal(
    t('en', 'home.bandRow', { band: '2000+', solved: 143, count: 150 }),
    'Rating 2000+ · 143/150'
  )
  assert.equal(
    t('en', 'puzzle.hintMoveStatus', { from: 'f3', to: 'a8' }),
    'Hint: f3-a8'
  )
  assert.equal(
    t('pt', 'puzzle.hintOriginStatus', { from: 'f3' }),
    'Dica: mova f3'
  )

  // Missing key returns key itself without throwing
  assert.equal(t('pt', 'nonexistent.key'), 'nonexistent.key')

  // Footer version & branding interpolation
  assert.equal(
    t('en', 'home.footer', { version: 'v2.0' }),
    'ZeChess v2.0 · leooliv.com.br'
  )
  assert.equal(
    t('pt', 'home.footer', { version: 'v2.0' }),
    'ZeChess v2.0 · leooliv.com.br'
  )
})

test('getThemeLabel resolves localized themes and falls back safely', () => {
  assert.equal(getThemeLabel('en', 'fork'), 'Fork')
  assert.equal(getThemeLabel('pt', 'fork'), 'Garfo')
  assert.equal(getThemeLabel('xx', 'mateIn2'), 'Mate in 2')
  assert.equal(getThemeLabel('en', 'unknownThemeTag'), '')
})

test('refresh buttons omit unsupported ↻ glyph', () => {
  assert.equal(t('en', 'game.refreshBtn'), 'Sync')
  assert.equal(t('en', 'lichess.refreshBtn'), 'Sync')
  assert.equal(t('pt', 'game.refreshBtn'), 'Atual.')
  assert.equal(t('pt', 'lichess.refreshBtn'), 'Atual.')

  for (const lang of SUPPORTED_LANGS) {
    for (const [key, val] of Object.entries(TRANSLATIONS[lang])) {
      assert.equal(val.includes('\u21bb'), false, `${lang}.${key} must not contain ↻`)
    }
  }
})
