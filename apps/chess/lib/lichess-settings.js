/**
 * Pure helpers and EN/PT copy for the phone-side Zepp Settings App
 * (QuickJS / Settings App / Node compatible, zero Zepp OS imports).
 */

export const LICHESS_TOKEN_URL =
  'https://lichess.org/account/oauth/token/create?scopes[]=board:play&scopes[]=challenge:write&description=ZeChess'

export const STORAGE_SETTINGS_LANG_KEY = 'settings_ui_lang'

export function normalizeToken(raw) {
  if (typeof raw !== 'string') return ''
  return raw.trim().replace(/^Bearer\s+/i, '').trim()
}

export function maskToken(raw) {
  const token = normalizeToken(raw)
  if (!token) return ''
  if (token.length <= 6) return '••••'
  const prefix = token.startsWith('lip_') ? 'lip_' : ''
  return prefix + '••••' + token.slice(-4)
}

export function parseConnectionStatus(raw) {
  const fallback = { state: 'idle', username: '', code: '', message: '' }
  if (raw === null || raw === undefined || raw === '') return fallback

  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch (e) {
      return fallback
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return fallback
  }

  const state =
    parsed.state === 'testing' || parsed.state === 'ok' || parsed.state === 'error'
      ? parsed.state
      : 'idle'

  return {
    state,
    username: typeof parsed.username === 'string' ? parsed.username : '',
    code: typeof parsed.code === 'string' ? parsed.code : '',
    message: typeof parsed.message === 'string' ? parsed.message : '',
  }
}

export const SETTINGS_APP_TEXT = {
  en: {
    title: 'ZeChess · Lichess (Optional)',
    subtitle:
      'Link your Lichess account to play Stockfish (levels 1–8) and Correspondence (1–7 days) from your watch. Puzzles and the offline bot work without linking.',
    privacyNote: 'Your token stays only on your phone — it is never sent to the watch.',
    statusLabel: 'Status',
    statusNotLinked: 'Not connected',
    statusReady: 'Token saved — tap Test Connection to verify.',
    statusTesting: 'Testing connection...',
    statusConnected: 'Connected as @{username}',
    step1Title: '1. Create a Lichess Token',
    step1Desc: 'Tap below to open Lichess with only the required scopes pre-selected (board:play, challenge:write).',
    step1Link: 'Open Lichess Token Page',
    step2Title: '2. Paste Your Token',
    tokenLabel: 'Personal Access Token',
    tokenPlaceholder: 'lip_...',
    savedMask: 'Saved: {mask}',
    testBtn: 'Test Connection',
    disconnectBtn: 'Disconnect',
    errNO_TOKEN: 'No token saved. Paste your Lichess token first.',
    errUNAUTHORIZED: 'Invalid or revoked token. Check scopes: board:play and challenge:write.',
    errRATE_LIMITED: 'Lichess rate limit reached. Wait 60 seconds and try again.',
    errNETWORK_ERROR: 'Network error. Check your phone internet connection.',
    errGeneric: 'Connection failed. Please verify your token and try again.',
  },
  pt: {
    title: 'ZeChess · Lichess (Opcional)',
    subtitle:
      'Conecte sua conta Lichess para jogar contra o Stockfish (níveis 1–8) e Correspondência (1–7 dias) pelo relógio. Puzzles e bot offline funcionam sem conectar.',
    privacyNote: 'Seu token fica salvo apenas no celular — ele nunca é enviado ao relógio.',
    statusLabel: 'Status',
    statusNotLinked: 'Não conectado',
    statusReady: 'Token salvo — toque em Testar Conexão para validar.',
    statusTesting: 'Testando conexão...',
    statusConnected: 'Conectado como @{username}',
    step1Title: '1. Crie um Token no Lichess',
    step1Desc: 'Toque abaixo para abrir o Lichess já com apenas as permissões necessárias marcadas (board:play, challenge:write).',
    step1Link: 'Abrir Página de Token no Lichess',
    step2Title: '2. Cole seu Token',
    tokenLabel: 'Personal Access Token',
    tokenPlaceholder: 'lip_...',
    savedMask: 'Salvo: {mask}',
    testBtn: 'Testar Conexão',
    disconnectBtn: 'Desconectar',
    errNO_TOKEN: 'Nenhum token salvo. Cole seu token do Lichess primeiro.',
    errUNAUTHORIZED: 'Token inválido ou revogado. Confira as permissões: board:play e challenge:write.',
    errRATE_LIMITED: 'Limite do Lichess atingido. Aguarde 60 segundos e tente novamente.',
    errNETWORK_ERROR: 'Erro de rede. Verifique a conexão de internet do celular.',
    errGeneric: 'Falha ao conectar. Confira seu token e tente novamente.',
  },
}

export function getSettingsAppText(lang) {
  const code =
    typeof lang === 'string' && lang.trim().toLowerCase().startsWith('pt')
      ? 'pt'
      : 'en'
  return SETTINGS_APP_TEXT[code]
}

export function formatErrorText(lang, code) {
  const copy = getSettingsAppText(lang)
  if (code === 'NO_TOKEN') return copy.errNO_TOKEN
  if (code === 'UNAUTHORIZED') return copy.errUNAUTHORIZED
  if (code === 'RATE_LIMITED') return copy.errRATE_LIMITED
  if (code === 'NETWORK_ERROR') return copy.errNETWORK_ERROR
  return copy.errGeneric
}
