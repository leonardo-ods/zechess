/**
 * Zepp OS Settings App (runs inside the Zepp mobile app on the phone).
 *
 * Allows optional Lichess account linking via a Personal Access Token (PAT)
 * with only `board:play` and `challenge:write` scopes. The token is saved
 * exclusively in phone `settingsStorage` and is never sent to the watch.
 */

import {
  STORAGE_TOKEN_KEY,
  STORAGE_USERNAME_KEY,
  STORAGE_STATUS_KEY,
  STORAGE_TEST_REQ_KEY,
} from '../lib/lichess-side.js'
import {
  LICHESS_TOKEN_URL,
  STORAGE_SETTINGS_LANG_KEY,
  normalizeToken,
  maskToken,
  parseConnectionStatus,
  getSettingsAppText,
  formatErrorText,
} from '../lib/lichess-settings.js'

if (typeof AppSettingsPage === 'function') {
  AppSettingsPage({
    build(props) {
      const storage = props.settingsStorage
      const lang = storage.getItem(STORAGE_SETTINGS_LANG_KEY) === 'pt' ? 'pt' : 'en'
      const copy = getSettingsAppText(lang)

      const rawToken = storage.getItem(STORAGE_TOKEN_KEY) || ''
      const token = normalizeToken(rawToken)
      const masked = maskToken(token)
      const username = storage.getItem(STORAGE_USERNAME_KEY) || ''
      const status = parseConnectionStatus(storage.getItem(STORAGE_STATUS_KEY))

      const hasToken = token.length > 0
      const isConnected = status.state === 'ok' && (status.username || username)
      const activeUser = status.username || username

      let statusText = copy.statusNotLinked
      let statusColor = '#666666'
      let statusBg = '#f3f4f6'

      if (status.state === 'testing') {
        statusText = copy.statusTesting
        statusColor = '#1d4ed8'
        statusBg = '#eff6ff'
      } else if (isConnected) {
        statusText = copy.statusConnected.replace('{username}', activeUser)
        statusColor = '#15803d'
        statusBg = '#f0fdf4'
      } else if (status.state === 'error') {
        statusText = formatErrorText(lang, status.code)
        statusColor = '#b91c1c'
        statusBg = '#fef2f2'
      } else if (hasToken) {
        statusText = copy.statusReady
        statusColor = '#92400e'
        statusBg = '#fffbeb'
      }

      const sections = [
        // Language switch
        View(
          {
            style: {
              display: 'flex',
              flexDirection: 'row',
              justifyContent: 'flex-end',
              gap: '8px',
              marginBottom: '12px',
            },
          },
          [
            Button({
              label: 'EN',
              style: {
                fontSize: '12px',
                borderRadius: '10px',
                padding: '4px 12px',
                background: lang === 'en' ? '#629924' : '#e5e7eb',
                color: lang === 'en' ? '#ffffff' : '#374151',
              },
              onClick: () => {
                storage.setItem(STORAGE_SETTINGS_LANG_KEY, 'en')
              },
            }),
            Button({
              label: 'PT',
              style: {
                fontSize: '12px',
                borderRadius: '10px',
                padding: '4px 12px',
                background: lang === 'pt' ? '#629924' : '#e5e7eb',
                color: lang === 'pt' ? '#ffffff' : '#374151',
              },
              onClick: () => {
                storage.setItem(STORAGE_SETTINGS_LANG_KEY, 'pt')
              },
            }),
          ]
        ),

        // Title & description
        Section({}, [
          Text({ bold: true, paragraph: true, style: { fontSize: '18px', marginBottom: '6px' } }, copy.title),
          Text({ paragraph: true, style: { fontSize: '13px', color: '#4b5563', marginBottom: '6px' } }, copy.subtitle),
          Text({ italic: true, paragraph: true, style: { fontSize: '12px', color: '#6b7280' } }, copy.privacyNote),
        ]),

        // Connection status card
        View(
          {
            style: {
              background: statusBg,
              borderRadius: '12px',
              padding: '12px 14px',
              margin: '12px 0',
            },
          },
          [
            Text({ bold: true, style: { fontSize: '12px', color: '#4b5563' } }, copy.statusLabel),
            Text({ bold: true, paragraph: true, style: { fontSize: '14px', color: statusColor, marginTop: '4px' } }, statusText),
            masked
              ? Text({ paragraph: true, style: { fontSize: '12px', color: '#6b7280', marginTop: '2px' } }, copy.savedMask.replace('{mask}', masked))
              : Text({}, ''),
          ]
        ),

        // Step 1: Link to create PAT with minimal scopes pre-selected
        Section({}, [
          Text({ bold: true, paragraph: true, style: { fontSize: '15px', marginBottom: '4px' } }, copy.step1Title),
          Text({ paragraph: true, style: { fontSize: '13px', color: '#4b5563', marginBottom: '8px' } }, copy.step1Desc),
          Link(
            {
              source: LICHESS_TOKEN_URL,
            },
            Text(
              {
                bold: true,
                style: {
                  color: '#2563eb',
                  fontSize: '14px',
                  textDecoration: 'underline',
                },
              },
              copy.step1Link
            )
          ),
        ]),

        // Step 2: Token input
        Section({}, [
          Text({ bold: true, paragraph: true, style: { fontSize: '15px', marginBottom: '4px' } }, copy.step2Title),
          TextInput({
            label: copy.tokenLabel,
            placeholder: copy.tokenPlaceholder,
            value: token,
            subStyle: {
              color: '#111827',
              fontSize: '14px',
            },
            onChange: (val) => {
              const cleaned = normalizeToken(val)
              storage.setItem(STORAGE_TOKEN_KEY, cleaned)
              storage.removeItem(STORAGE_USERNAME_KEY)
              storage.setItem(STORAGE_STATUS_KEY, JSON.stringify({ state: 'idle', ts: Date.now() }))
            },
          }),
        ]),

        // Actions
        Section({}, [
          Button({
            label: copy.testBtn,
            style: {
              width: '100%',
              borderRadius: '14px',
              background: '#629924',
              color: '#ffffff',
              fontSize: '15px',
              padding: '10px 14px',
              marginBottom: '10px',
            },
            onClick: () => {
              const current = normalizeToken(storage.getItem(STORAGE_TOKEN_KEY) || '')
              if (!current) {
                storage.setItem(
                  STORAGE_STATUS_KEY,
                  JSON.stringify({ state: 'error', code: 'NO_TOKEN', ts: Date.now() })
                )
                return
              }
              storage.setItem(
                STORAGE_STATUS_KEY,
                JSON.stringify({ state: 'testing', ts: Date.now() })
              )
              storage.setItem(STORAGE_TEST_REQ_KEY, String(Date.now()))
            },
          }),
        ]),
      ]

      if (hasToken || activeUser) {
        sections.push(
          Section({}, [
            Button({
              label: copy.disconnectBtn,
              style: {
                width: '100%',
                borderRadius: '14px',
                background: '#dc2626',
                color: '#ffffff',
                fontSize: '14px',
                padding: '10px 14px',
              },
              onClick: () => {
                storage.removeItem(STORAGE_TOKEN_KEY)
                storage.removeItem(STORAGE_USERNAME_KEY)
                storage.removeItem(STORAGE_STATUS_KEY)
                storage.removeItem(STORAGE_TEST_REQ_KEY)
              },
            }),
          ])
        )
      }

      return View(
        {
          style: {
            padding: '16px',
          },
        },
        sections
      )
    },
  })
}
