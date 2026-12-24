/**
 * Lightweight i18n module (QuickJS & Node compatible, 0 external deps).
 *
 * Default language: English ('en').
 * Supported languages: 'en', 'pt'.
 * Unknown languages and missing keys fall back cleanly to 'en'.
 */

export const DEFAULT_LANG = 'en'
export const SUPPORTED_LANGS = ['en', 'pt']

export const TRANSLATIONS = {
  en: {
    // Home screen
    'home.title': 'ZeChess',
    'home.subtitle': 'Chess · {solved}/{total} solved',
    'home.continueBtn': 'Continue ({band} · {solved}/{count})',
    'home.settingsBtn': 'Settings',
    'home.bandsHeading': 'RATING BANDS',
    'home.bandRow': 'Rating {band} · {solved}/{count}',
    'home.bandRowDone': 'Rating {band} · {solved}/{count} OK',
    'home.footer': 'ZeChess {version} · leooliv.com.br',

    // Home Hub & Puzzles submenu
    'hub.puzzlesBtn': 'Puzzles · {solved}/{total}',
    'hub.botBtn': 'Play vs Bot',
    'hub.botResumeBtn': 'vs Bot · Resume (#{move})',
    'hub.lichessBtn': 'Lichess',
    'hub.settingsBtn': 'Settings',
    'puzzlesMenu.title': 'Puzzles',

    // Puzzle screen HUD & statuses
    'puzzle.whiteToPlay': 'White to play',
    'puzzle.blackToPlay': 'Black to play',
    'puzzle.wrongMove': 'Wrong — retry',
    'puzzle.correctMove': 'Correct!',
    'puzzle.solved': 'Correct! Solved',
    'puzzle.solvedMate': 'Mate! Solved',
    'puzzle.loadError': 'Error loading puzzles',
    'puzzle.menuBtn': 'Menu',
    'puzzle.nextBtn': 'Next',
    'puzzle.promoTitle': 'Choose promotion',

    // Puzzle Quick Menu overlay
    'puzzle.quickMenuTitle': 'Menu · Band {band}',
    'puzzle.hintOriginBtn': 'Hint (piece)',
    'puzzle.hintMoveBtn': 'Hint (move)',
    'puzzle.hintOriginStatus': 'Hint: move {from}',
    'puzzle.hintMoveStatus': 'Hint: {from}-{to}',
    'puzzle.nextPuzzleBtn': 'Next puzzle',
    'puzzle.restartPuzzleBtn': 'Restart puzzle',
    'puzzle.settingsBtn': 'Settings',
    'puzzle.backToMenuBtn': 'Back to menu',
    'puzzle.closeHint': 'Back or Menu to close',

    // Settings screen
    'settings.title': 'Settings',
    'settings.vibrationLabel': 'VIBRATION',
    'settings.vibrationOn': 'Vibration: ON',
    'settings.vibrationOff': 'Vibration: OFF',
    'settings.confirmCorrLabel': 'CORRESPONDENCE',
    'settings.confirmCorrOn': 'Confirm move: ON',
    'settings.confirmCorrOff': 'Confirm move: OFF',
    'settings.languageLabel': 'LANGUAGE',
    'settings.langEn': 'English',
    'settings.langEnActive': 'English · Active',
    'settings.langPt': 'Português',
    'settings.langPtActive': 'Português · Active',
    'settings.backBtn': 'Back',

    // Performance / memory diagnostic
    'perf.unavailable': 'RAM: unavailable',
    'perf.appLabel': 'App {used}K (peak {peak}K)',
    'perf.appNA': 'App n/a',
    'perf.sysLabel': ' | Sys {used}/{total}K',

    // Default fallback tactical theme label
    'theme.default': 'Tactics',

    // Bot setup screen
    'botSetup.title': 'Play vs Bot',
    'botSetup.continueBtn': 'Continue ({level} · #{move})',
    'botSetup.levelLabel': 'DIFFICULTY',
    'botSetup.levelEasy': 'Easy',
    'botSetup.levelMedium': 'Med',
    'botSetup.levelHard': 'Hard',
    'botSetup.colorLabel': 'PLAY AS',
    'botSetup.colorWhite': 'White',
    'botSetup.colorRandom': 'Random',
    'botSetup.colorBlack': 'Black',
    'botSetup.startBtn': 'Start game',
    'botSetup.backBtn': 'Back',

    // Unified game screen
    'game.botTitle': 'Bot · {level}',
    'game.yourTurn': 'Your turn',
    'game.thinking': 'Bot thinking...',
    'game.check': 'Check!',
    'game.youWin': 'Checkmate · You win',
    'game.botWins': 'Checkmate · Bot wins',
    'game.drawStalemate': 'Draw · Stalemate',
    'game.draw50': 'Draw · 50 moves',
    'game.drawMaterial': 'Draw · Material',
    'game.drawRepetition': 'Draw · Repetition',
    'game.resigned': 'Resigned',
    'game.menuBtn': 'Menu',
    'game.newBtn': 'New',
    'game.quickMenuTitle': 'Bot · {level}',
    'game.undoBtn': '↩ Undo',
    'game.newGameBtn': 'New',
    'game.settingsBtn': 'Settings',
    'game.backToMenuBtn': 'Menu',
    'game.undone': 'Move undone',
    'game.noUndo': 'Nothing to undo',
    'game.confirmCancel': '✕ Cancel',
    'game.confirmSend': '✓ Send',
    'game.sending': 'Sending...',
    'game.syncing': 'Syncing...',
    'game.waitingOpp': 'Waiting...',
    'game.oppWins': 'Checkmate · You lose',
    'game.drawGeneric': 'Draw',
    'game.outOfTime': 'Time out',
    'game.aborted': 'Game aborted',
    'game.refreshBtn': '↻ Sync',
    'game.resignBtn': 'Resign',
    'game.resignConfirmBtn': 'Tap again: Resign',
    'game.takebackRequested': 'Takeback requested',
    'game.takebackFailed': 'Undo unavailable',
    'game.networkErr': 'Connection error',

    // Lichess menu & new game screens
    'lichess.title': 'Lichess',
    'lichess.loading': 'Connecting...',
    'lichess.unlinkedTitle': 'Link Lichess',
    'lichess.unlinkedMsg': 'Open Zepp app -> ZeChess Settings to add your token.',
    'lichess.offlineMsg': 'Phone disconnected.\nCheck Bluetooth and Zepp app.',
    'lichess.unauthorizedMsg': 'Invalid token.\nUpdate it in Zepp app Settings.',
    'lichess.rateLimitMsg': 'Rate limit hit.\nWait 60s and retry.',
    'lichess.errorMsg': 'Could not reach Lichess.\nTry again shortly.',
    'lichess.retryBtn': 'Retry',
    'lichess.backBtn': 'Back',
    'lichess.newAiBtn': 'Stockfish',
    'lichess.newCorrBtn': 'Corresp.',
    'lichess.refreshBtn': '↻ Sync',
    'lichess.activeHeading': 'ACTIVE ({count})',
    'lichess.noGames': 'No active games yet.',
    'lichessNew.aiTitle': 'vs Stockfish',
    'lichessNew.corrTitle': 'Correspondence',
    'lichessNew.levelLabel': 'LEVEL (1–8)',
    'lichessNew.daysLabel': 'DAYS PER MOVE',
    'lichessNew.ratedLabel': 'MODE',
    'lichessNew.modeCasual': 'Casual',
    'lichessNew.modeRated': 'Rated',
    'lichessNew.startBtn': 'Start game',
    'lichessNew.seekBtn': 'Create seek',
    'lichessNew.creating': 'Creating...',
    'lichessNew.seekCreated': 'Seek created! Check Active Games.',
  },

  pt: {
    // Home screen
    'home.title': 'ZeChess',
    'home.subtitle': 'Chess · {solved}/{total} resolvidos',
    'home.continueBtn': 'Continuar ({band} · {solved}/{count})',
    'home.settingsBtn': 'Configurações',
    'home.bandsHeading': 'FAIXAS DE RATING',
    'home.bandRow': 'Rating {band} · {solved}/{count}',
    'home.bandRowDone': 'Rating {band} · {solved}/{count} OK',
    'home.footer': 'ZeChess {version} · leooliv.com.br',

    // Home Hub & Puzzles submenu
    'hub.puzzlesBtn': 'Puzzles · {solved}/{total}',
    'hub.botBtn': 'Jogar vs Bot',
    'hub.botResumeBtn': 'vs Bot · Retomar (#{move})',
    'hub.lichessBtn': 'Lichess',
    'hub.settingsBtn': 'Configurações',
    'puzzlesMenu.title': 'Puzzles',

    // Puzzle screen HUD & statuses
    'puzzle.whiteToPlay': 'Brancas jogam',
    'puzzle.blackToPlay': 'Pretas jogam',
    'puzzle.wrongMove': 'Errou — refaz',
    'puzzle.correctMove': 'Certo!',
    'puzzle.solved': 'Certo! Resolvido',
    'puzzle.solvedMate': 'Mate! Resolvido',
    'puzzle.loadError': 'Erro ao carregar puzzles',
    'puzzle.menuBtn': 'Menu',
    'puzzle.nextBtn': 'Próximo',
    'puzzle.promoTitle': 'Escolher promoção',

    // Puzzle Quick Menu overlay
    'puzzle.quickMenuTitle': 'Menu · Faixa {band}',
    'puzzle.hintOriginBtn': 'Dica (origem)',
    'puzzle.hintMoveBtn': 'Dica (lance)',
    'puzzle.hintOriginStatus': 'Dica: mova {from}',
    'puzzle.hintMoveStatus': 'Dica: {from}-{to}',
    'puzzle.nextPuzzleBtn': 'Próximo puzzle',
    'puzzle.restartPuzzleBtn': 'Reiniciar puzzle',
    'puzzle.settingsBtn': 'Configurações',
    'puzzle.backToMenuBtn': 'Voltar ao menu',
    'puzzle.closeHint': 'Botão 2 ou Menu p/ fechar',

    // Settings screen
    'settings.title': 'Configurações',
    'settings.vibrationLabel': 'VIBRAÇÃO',
    'settings.vibrationOn': 'Vibração: LIGADA',
    'settings.vibrationOff': 'Vibração: DESLIGADA',
    'settings.confirmCorrLabel': 'CORRESPONDÊNCIA',
    'settings.confirmCorrOn': 'Confirmar lance: ON',
    'settings.confirmCorrOff': 'Confirmar lance: OFF',
    'settings.languageLabel': 'IDIOMA',
    'settings.langEn': 'English',
    'settings.langEnActive': 'English · Ativo',
    'settings.langPt': 'Português',
    'settings.langPtActive': 'Português · Ativo',
    'settings.backBtn': 'Voltar',

    // Performance / memory diagnostic
    'perf.unavailable': 'RAM: indisponível',
    'perf.appLabel': 'App {used}K (pico {peak}K)',
    'perf.appNA': 'App n/d',
    'perf.sysLabel': ' | Sys {used}/{total}K',

    // Default fallback tactical theme label
    'theme.default': 'Tática',

    // Bot setup screen
    'botSetup.title': 'Jogar vs Bot',
    'botSetup.continueBtn': 'Continuar ({level} · #{move})',
    'botSetup.levelLabel': 'DIFICULDADE',
    'botSetup.levelEasy': 'Fácil',
    'botSetup.levelMedium': 'Médio',
    'botSetup.levelHard': 'Difícil',
    'botSetup.colorLabel': 'JOGAR DE',
    'botSetup.colorWhite': 'Brancas',
    'botSetup.colorRandom': 'Aleat.',
    'botSetup.colorBlack': 'Pretas',
    'botSetup.startBtn': 'Iniciar',
    'botSetup.backBtn': 'Voltar',

    // Unified game screen
    'game.botTitle': 'Bot · {level}',
    'game.yourTurn': 'Sua vez',
    'game.thinking': 'Bot pensando...',
    'game.check': 'Xeque!',
    'game.youWin': 'Mate · Você venceu',
    'game.botWins': 'Mate · Bot venceu',
    'game.drawStalemate': 'Empate · Afogamento',
    'game.draw50': 'Empate · 50 lances',
    'game.drawMaterial': 'Empate · Material',
    'game.drawRepetition': 'Empate · Repetição',
    'game.resigned': 'Desistiu',
    'game.menuBtn': 'Menu',
    'game.newBtn': 'Nova',
    'game.quickMenuTitle': 'Bot · {level}',
    'game.undoBtn': '↩ Desfazer',
    'game.newGameBtn': 'Nova',
    'game.settingsBtn': 'Configurações',
    'game.backToMenuBtn': 'Menu',
    'game.undone': 'Lance desfeito',
    'game.noUndo': 'Nada p/ desfazer',
    'game.confirmCancel': '✕ Canc.',
    'game.confirmSend': '✓ Enviar',
    'game.sending': 'Enviando...',
    'game.syncing': 'Atualizando...',
    'game.waitingOpp': 'Aguardando...',
    'game.oppWins': 'Mate · Você perdeu',
    'game.drawGeneric': 'Empate',
    'game.outOfTime': 'Tempo esgotado',
    'game.aborted': 'Partida cancelada',
    'game.refreshBtn': '↻ Atual.',
    'game.resignBtn': 'Desistir',
    'game.resignConfirmBtn': 'Toque d/ novo: Desistir',
    'game.takebackRequested': 'Volta pedida',
    'game.takebackFailed': 'Volta indisponível',
    'game.networkErr': 'Erro de conexão',

    // Lichess menu & new game screens
    'lichess.title': 'Lichess',
    'lichess.loading': 'Conectando...',
    'lichess.unlinkedTitle': 'Conectar Lichess',
    'lichess.unlinkedMsg': 'Abra o app Zepp -> Config. do ZeChess e cole seu token.',
    'lichess.offlineMsg': 'Celular desconectado.\nVerifique Bluetooth e app Zepp.',
    'lichess.unauthorizedMsg': 'Token inválido.\nAtualize nas Config. do app Zepp.',
    'lichess.rateLimitMsg': 'Limite atingido.\nAguarde 60s e tente de novo.',
    'lichess.errorMsg': 'Falha ao acessar Lichess.\nTente novamente.',
    'lichess.retryBtn': 'Tentar',
    'lichess.backBtn': 'Voltar',
    'lichess.newAiBtn': 'Stockfish',
    'lichess.newCorrBtn': 'Corresp.',
    'lichess.refreshBtn': '↻ Atual.',
    'lichess.activeHeading': 'ATIVAS ({count})',
    'lichess.noGames': 'Nenhuma partida ativa.',
    'lichessNew.aiTitle': 'vs Stockfish',
    'lichessNew.corrTitle': 'Correspondência',
    'lichessNew.levelLabel': 'NÍVEL (1–8)',
    'lichessNew.daysLabel': 'DIAS POR LANCE',
    'lichessNew.ratedLabel': 'MODO',
    'lichessNew.modeCasual': 'Amistosa',
    'lichessNew.modeRated': 'Valendo rating',
    'lichessNew.startBtn': 'Iniciar',
    'lichessNew.seekBtn': 'Criar desafio',
    'lichessNew.creating': 'Criando...',
    'lichessNew.seekCreated': 'Desafio criado! Veja em Ativas.',
  },
}

export const THEME_TRANSLATIONS = {
  en: {
    mateIn1: 'Mate in 1',
    mateIn2: 'Mate in 2',
    mateIn3: 'Mate in 3',
    mateIn4: 'Mate in 4',
    mateIn5: 'Mate in 5',
    backRankMate: 'Back rank',
    smotheredMate: 'Smothered',
    arabianMate: 'Arabian mate',
    hookMate: 'Hook mate',
    anastasiaMate: 'Anastasia',
    bodenMate: 'Boden mate',
    bodensMate: 'Boden mate',
    fork: 'Fork',
    pin: 'Pin',
    skewer: 'Skewer',
    discoveredAttack: 'Discovered',
    discoveredCheck: 'Disc. check',
    doubleCheck: 'Double check',
    sacrifice: 'Sacrifice',
    deflection: 'Deflection',
    attraction: 'Attraction',
    clearance: 'Clearance',
    interference: 'Interference',
    intermezzo: 'Intermezzo',
    trappedPiece: 'Trapped piece',
    hangingPiece: 'Hanging piece',
    xRayAttack: 'X-Ray',
    zugzwang: 'Zugzwang',
    advancedPawn: 'Adv. pawn',
    promotion: 'Promotion',
    underPromotion: 'Underpromo',
    enPassant: 'En passant',
    castling: 'Castling',
    quietMove: 'Quiet move',
    defensiveMove: 'Defense',
    capturingDefender: 'Remove def.',
    exposedKing: 'Exposed king',
    kingsideAttack: 'Kingside atk',
    queensideAttack: 'Queenside atk',
    crushing: 'Crushing',
    advantage: 'Advantage',
    endgame: 'Endgame',
    rookEndgame: 'Rook endgame',
    pawnEndgame: 'Pawn endgame',
    bishopEndgame: 'Bishop end.',
    knightEndgame: 'Knight end.',
    queenEndgame: 'Queen endgame',
    queenRookEndgame: 'Q+R endgame',
    middlegame: 'Middlegame',
    opening: 'Opening',
    mate: 'Mate',
  },

  pt: {
    mateIn1: 'Mate em 1',
    mateIn2: 'Mate em 2',
    mateIn3: 'Mate em 3',
    mateIn4: 'Mate em 4',
    mateIn5: 'Mate em 5',
    backRankMate: 'Mate corredor',
    smotheredMate: 'Mate afogado',
    arabianMate: 'Mate árabe',
    hookMate: 'Mate gancho',
    anastasiaMate: 'Anastasia',
    bodenMate: 'Mate Boden',
    bodensMate: 'Mate Boden',
    fork: 'Garfo',
    pin: 'Cravada',
    skewer: 'Espeto',
    discoveredAttack: 'Descoberto',
    discoveredCheck: 'Xeque desc.',
    doubleCheck: 'Xeque duplo',
    sacrifice: 'Sacrifício',
    deflection: 'Desvio',
    attraction: 'Atração',
    clearance: 'Liberação',
    interference: 'Interferência',
    intermezzo: 'Intermediário',
    trappedPiece: 'Peça presa',
    hangingPiece: 'Peça solta',
    xRayAttack: 'Raio-X',
    zugzwang: 'Zugzwang',
    advancedPawn: 'Peão avançado',
    promotion: 'Promoção',
    underPromotion: 'Subpromoção',
    enPassant: 'En passant',
    castling: 'Roque',
    quietMove: 'Lance calmo',
    defensiveMove: 'Defesa',
    capturingDefender: 'Elim. defensor',
    exposedKing: 'Rei exposto',
    kingsideAttack: 'Ataque ala rei',
    queensideAttack: 'Ataque ala dama',
    crushing: 'Vantagem',
    advantage: 'Vantagem',
    endgame: 'Final',
    rookEndgame: 'Final torres',
    pawnEndgame: 'Final peões',
    bishopEndgame: 'Final bispos',
    knightEndgame: 'Final cavalos',
    queenEndgame: 'Final damas',
    queenRookEndgame: 'Final D+T',
    middlegame: 'Meio-jogo',
    opening: 'Abertura',
    mate: 'Mate',
  },
}

/**
 * Normalizes any language input ('pt', 'pt-BR', 'en-US', etc.) to 'en' or 'pt'.
 * Falls back to DEFAULT_LANG ('en') for unknown/invalid inputs.
 */
export function normalizeLanguage(lang) {
  if (typeof lang !== 'string') return DEFAULT_LANG
  const lower = lang.trim().toLowerCase()
  if (lower === 'pt' || lower.startsWith('pt-') || lower.startsWith('pt_')) {
    return 'pt'
  }
  if (lower === 'en' || lower.startsWith('en-') || lower.startsWith('en_')) {
    return 'en'
  }
  return DEFAULT_LANG
}

/**
 * Translates a UI key in the given language, falling back to 'en' when the
 * language or key is missing, and replacing `{name}` placeholders if provided.
 */
export function t(lang, key, params) {
  const code = normalizeLanguage(lang)
  const dict = TRANSLATIONS[code] || TRANSLATIONS[DEFAULT_LANG]
  const fallbackDict = TRANSLATIONS[DEFAULT_LANG]

  let template = Object.prototype.hasOwnProperty.call(dict, key)
    ? dict[key]
    : Object.prototype.hasOwnProperty.call(fallbackDict, key)
      ? fallbackDict[key]
      : String(key)

  if (params && typeof params === 'object') {
    const keys = Object.keys(params)
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]
      const token = '{' + k + '}'
      const val = params[k] === undefined || params[k] === null ? '' : String(params[k])
      if (template.indexOf(token) !== -1) {
        template = template.split(token).join(val)
      }
    }
  }

  return template
}

/**
 * Looks up a localized tactical theme label, falling back to English if absent.
 */
export function getThemeLabel(lang, tag) {
  const code = normalizeLanguage(lang)
  const dict = THEME_TRANSLATIONS[code] || THEME_TRANSLATIONS[DEFAULT_LANG]
  if (Object.prototype.hasOwnProperty.call(dict, tag)) {
    return dict[tag]
  }
  const fallbackDict = THEME_TRANSLATIONS[DEFAULT_LANG]
  if (Object.prototype.hasOwnProperty.call(fallbackDict, tag)) {
    return fallbackDict[tag]
  }
  return ''
}
