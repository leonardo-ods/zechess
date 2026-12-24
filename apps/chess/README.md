# zELO64 - Chess

[English](#english) · [Português](#português)

---

## English

An offline-first chess miniapp for Amazfit smartwatches running Zepp OS 3.5+ (`API_LEVEL 3.6+`). Puzzles and the local bot work with no companion app, no login, and no internet; optional Lichess integration adds Stockfish (1–8) and Correspondence (1–7 days) through the Zepp mobile app.

### Features

- **1,050 curated puzzles** split across 7 rating bands (`800` to `2000+`, 150 per band), loaded one band at a time (~20 KB) to keep watch RAM usage low.
- **Offline Bot (Easy / Medium / Hard):** local PeSTO Alpha-Beta AI (~600 / ~1000 / ~1400–1500 Elo) with a compact 75-position opening book, non-blocking time-sliced search, Undo, and automatic save/resume across sessions (`< 300` bytes).
- **Optional Lichess (via Zepp app):** link a Personal Access Token (`board:play`, `challenge:write`) inside the Zepp mobile app Settings (token never leaves the phone) to list active games, play **Stockfish (1–8)**, or play **Correspondence (1–7 days)** with move confirmation on by default.
- **Custom rules engine** in plain JavaScript (`lib/chess-engine.js`) with zero dependencies: FEN, UCI, castling, en passant, promotions, check/mate/stalemate, draw rules, and alternative checkmate acceptance.
- **Crisp single-canvas board** with dirty-square redraws and 12 original pieces rendered at each target's exact tile size (`38×38` or `45×45`).
- **Tap-to-move controls** plus physical button support, progressive hints, pawn promotion picker, vibration toggle, and **English / Portuguese** UI.
- **Compact local progress** saved in `@zos/storage` as a multi-word bitmask; once a band is completed, puzzles replay sequentially in a loop.

Technical docs: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) · [`docs/ASSETS.md`](./docs/ASSETS.md).

### Supported devices

| Target | Resolution | Tile / Board | Models (`deviceSource`) |
| :--- | :---: | :---: | :--- |
| `square-390` | `390×450` | `38×38` / `304×304` | Amazfit Bip 6 (`9765120`, `9765121`, `10158337`), Active 2 Square (`10223872`, `10223873`, `10223875`), Active (`8323328`, `8323329`), Cheetah Square (`8257793`), GTS 4 (`7995648`, `7995649`) |
| `square-432` | `432×514` | `45×45` / `360×360` | Amazfit Bip Max (`11206915`) |

Round watches, narrow screens (`width < 360`), and older Zepp OS builds (`API_LEVEL < 3.0`) are not supported because the 8×8 board and HUD require a square display with `widget.CANVAS` and `LocalStorage`.

### Controls

- **Board:** tap a piece to see legal moves, tap a destination square to play. Pawn promotions open a 4-piece picker.
- **Upper physical button:** opens/closes the Quick Menu (Hint, Next, Restart, Settings, Back), or jumps straight to the next puzzle when solved.
- **Lower physical button:** closes an open overlay, clears the current selection, or navigates back.
- All actions are also available by touch.

### Development

**Requirements:** Node.js 18+ (plus `curl` and `zstd` only if you want to rebuild the puzzle packs from scratch).

```bash
cd apps/chess
npm install
```

Run tests (rules engine, Perft, all 1,050 puzzles, progress storage, i18n, layout):

```bash
npm test
```

Build the multi-target `.zab` package into `dist/`:

```bash
npm run build
```

#### Sideloading on a watch (`zeus preview`)

1. In the Zepp app on your phone, open **Profile → Settings → About** and tap the Zepp logo 7 times to enable Developer Mode.
2. Log in with the CLI once:
   ```bash
   npx zeus login
   ```
3. Start preview and pick `square-390` or `square-432`:
   ```bash
   npm run preview
   ```
4. In the Zepp app, go to **Profile → your watch → Developer Mode → Scan** and scan the QR code from the terminal.

#### Regenerating assets

- **Puzzles:** `npm run build:puzzles` downloads and filters the Lichess CC0 puzzle CSV (cached in `.cache/lichess_db_puzzle.csv.zst` at the repo root), validates every line with `lib/chess-engine.js`, and writes the 7 band files. Flags: `--force-download`, `--count=150`, `--fresh`.
- **Pieces & icon:** `npm run build:pieces` renders the 12 original piece SVGs and the `124×124` app icon to PNGs for each target using `@resvg/resvg-js`.

### License

MIT License — see [`LICENSE`](../../LICENSE). Puzzles are derived from the Lichess Open Database (**CC0**).

---

## Português

Miniapp de xadrez offline-first para smartwatches Amazfit com Zepp OS 3.5+ (`API_LEVEL 3.6+`). Puzzles e bot local funcionam sem app companion, login ou internet; a integração opcional com Lichess adiciona Stockfish (1–8) e Correspondência (1–7 dias) pelo próprio app Zepp.

### Recursos

- **1.050 puzzles curados** em 7 faixas de rating (`800` até `2000+`, 150 por faixa), carregando apenas 1 faixa por vez (~20 KB) para economizar RAM no relógio.
- **Bot Offline (Fácil / Médio / Difícil):** IA local Alpha-Beta com avaliação PeSTO (~600 / ~1000 / ~1400–1500 Elo), livro compacto de 75 posições de abertura, busca fatiada sem travar a tela, Desfazer e salvamento automático para retomar depois (`< 300` bytes).
- **Lichess Opcional (via app Zepp):** conecte um Personal Access Token (`board:play`, `challenge:write`) nas configurações do zELO64 dentro do app Zepp (o token nunca sai do celular) para listar partidas ativas, jogar contra o **Stockfish (1–8)** ou por **Correspondência (1–7 dias)** com confirmação de lance ativada por padrão.
- **Motor de regras próprio** em JavaScript puro (`lib/chess-engine.js`), sem dependências: FEN, UCI, roque, en passant, promoções, xeque/mate/afogamento, regras de empate e aceitação de mate alternativo.
- **Tabuleiro em canvas único** com redesenho apenas das casas alteradas (*dirty squares*) e 12 peças originais geradas no tamanho exato da casa de cada tela (`38×38` ou `45×45`).
- **Controle por toque** (seleciona peça → toca destino) e botões físicos, dicas progressivas, seletor de promoção, opção de vibração e interface em **inglês e português**.
- **Progresso local compacto** salvo em `@zos/storage` com bitmask; ao terminar uma faixa, os puzzles continuam disponíveis em ciclo sequencial.

Documentação técnica: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) · [`docs/ASSETS.md`](./docs/ASSETS.md).

### Dispositivos suportados

| Target | Resolução | Casa / Tabuleiro | Modelos (`deviceSource`) |
| :--- | :---: | :---: | :--- |
| `square-390` | `390×450` | `38×38` / `304×304` | Amazfit Bip 6 (`9765120`, `9765121`, `10158337`), Active 2 Square (`10223872`, `10223873`, `10223875`), Active (`8323328`, `8323329`), Cheetah Square (`8257793`), GTS 4 (`7995648`, `7995649`) |
| `square-432` | `432×514` | `45×45` / `360×360` | Amazfit Bip Max (`11206915`) |

Relógios redondos, telas estreitas (`width < 360`) e versões antigas do Zepp OS (`API_LEVEL < 3.0`) não são suportados porque o tabuleiro 8×8 e o HUD exigem tela quadrada com `widget.CANVAS` e `LocalStorage`.

### Controles

- **Tabuleiro:** toque em uma peça para ver os destinos legais e toque na casa de destino para jogar. Promoções abrem um seletor com as 4 peças.
- **Botão físico superior:** abre/fecha o Menu Rápido (Dica, Próximo, Reiniciar, Configurações, Voltar), ou avança direto para o próximo puzzle quando já resolvido.
- **Botão físico inferior:** fecha overlay aberto, limpa a seleção atual ou volta à tela anterior.
- Todas as ações também funcionam 100% por toque.

### Desenvolvimento

**Pré-requisitos:** Node.js 18+ (`curl` e `zstd` só são necessários se quiser regerar os pacotes de puzzles do zero).

```bash
cd apps/chess
npm install
```

Rodar testes (motor de regras, Perft, validação dos 1.050 puzzles, persistência de progresso, i18n, layout):

```bash
npm test
```

Gerar o pacote `.zab` multi-target em `dist/`:

```bash
npm run build
```

#### Instalar no relógio (`zeus preview`)

1. No app Zepp do celular, acesse **Perfil → Configurações → Sobre** e toque 7 vezes no logo da Zepp para habilitar o Modo Desenvolvedor.
2. Faça login no CLI uma vez:
   ```bash
   npx zeus login
   ```
3. Rode o preview e escolha `square-390` ou `square-432`:
   ```bash
   npm run preview
   ```
4. No app Zepp, abra **Perfil → seu relógio → Modo Desenvolvedor → Escanear** e leia o QR Code exibido no terminal.

#### Regerar assets

- **Puzzles:** `npm run build:puzzles` baixa e filtra o CSV CC0 do Lichess (em cache fora do pacote em `.cache/lichess_db_puzzle.csv.zst`), valida todas as linhas no `lib/chess-engine.js` e grava os 7 arquivos de faixa. Opções: `--force-download`, `--count=150`, `--fresh`.
- **Peças e ícone:** `npm run build:pieces` renderiza os 12 SVGs originais e o ícone `124×124` em PNG nativo para cada target via `@resvg/resvg-js`.

### Licença

Licença MIT — veja [`LICENSE`](../../LICENSE). Os puzzles são derivados da Lichess Open Database (**CC0**).
