# ZeChess

[English](#english) · [Português](#português)

<table>
  <tr>
    <td align="center"><img src="./docs/screenshots/home.png" width="160" alt="Home Hub" /><br /><sub>Home Hub</sub></td>
    <td align="center"><img src="./docs/screenshots/puzzle.png" width="160" alt="Offline Puzzles" /><br /><sub>Offline Puzzles</sub></td>
    <td align="center"><img src="./docs/screenshots/bot-game.png" width="160" alt="Offline Bot" /><br /><sub>Offline Bot</sub></td>
    <td align="center"><img src="./docs/screenshots/lichess-game.png" width="160" alt="Lichess Game" /><br /><sub>Lichess (Stockfish)</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="./docs/screenshots/puzzles-menu.png" width="160" alt="Rating Bands" /><br /><sub>Rating Bands</sub></td>
    <td align="center"><img src="./docs/screenshots/bot-setup.png" width="160" alt="Bot Setup" /><br /><sub>Play vs Bot</sub></td>
    <td align="center"><img src="./docs/screenshots/lichess-corr.png" width="160" alt="Correspondence Setup" /><br /><sub>Correspondence (1–7d)</sub></td>
    <td align="center"><img src="./docs/screenshots/settings.png" width="160" alt="Settings" /><br /><sub>Settings (EN / PT)</sub></td>
  </tr>
</table>

---

## English

A lightweight, open-source chess miniapp for **Amazfit smartwatches** with square or rectangular screens (Zepp OS 3.5+ / `API_LEVEL 3.6+`).

ZeChess started as a personal hobby project to play and practice chess right on the wrist — especially on entry-level watches like the Amazfit Bip 6. Everything core works **100% offline**, and if you want online games too, there is an optional Lichess integration via the Zepp app.

### Features

- **1,050 offline tactical puzzles** across 7 rating bands (`800` to `2000+`), loaded one band at a time (~20 KB) to keep RAM usage low.
- **Offline Bot** (**Easy** ~600 · **Medium** ~1000 · **Hard** ~1400–1500) with a compact 75-position opening book, non-blocking time-sliced search, Undo, and automatic save/resume (`< 300` bytes).
- **Optional Lichess integration** through the official Zepp mobile app: view active games, play **Stockfish (1–8)**, or play **Correspondence (1–7 days)** with move confirmation on by default. Your token stays strictly on your phone.
- **Custom JS rules engine** (`lib/chess-engine.js`) with zero dependencies, single-canvas dirty-square board rendering, original native-sized pieces, vibration toggle, and **English / Portuguese** UI.

### Supported watches

| Target | Resolution | Tile / Board | Models |
| :--- | :---: | :---: | :--- |
| `square-390` | `390×450` | `38×38` / `304×304` | Amazfit Bip 6, Active 2 Square, Active, Cheetah Square, GTS 4 |
| `square-432` | `432×514` | `45×45` / `360×360` | Amazfit Bip Max |

Round watches and narrow displays (`width < 360px`) are not supported.

### How to install

ZeChess is not on the Zepp App Store yet, so you can install it directly on your watch through Developer Mode using the Zeus CLI.

**Requirements:** Node.js 18+ and the Zepp app on your phone.

1. **Clone the repository and install dependencies:**
   ```bash
   git clone https://github.com/leonardo-ods/zechess.git
   cd zechess/apps/chess
   npm install
   ```

2. **Enable Developer Mode in the Zepp app:**
   - Open the **Zepp** app → **Profile → Settings → About** and tap the **Zepp logo 7 times** until Developer Mode is enabled.

3. **Log in to the Zeus CLI (once) and build the preview QR code:**
   ```bash
   npx zeus login
   npm run preview
   ```
   Choose `square-390` (e.g. Bip 6 / Active / GTS 4) or `square-432` (Bip Max).

4. **Scan and install on your watch:**
   - In the Zepp app, go to **Profile → your watch → Developer Mode → Scan** and scan the QR code shown in your terminal.

5. ***(Optional)* Link your Lichess account:**
   - In the Zepp app, go to **Profile → your watch → Developer Mode → Mini Program → ZeChess → Settings**.
   - Open the link to create a Personal Access Token (`board:play` and `challenge:write` scopes only), paste it in, and tap **Test Connection**.

*(If you already had an older version without Lichess installed via preview, remove it from **Mini Program** and scan the QR code again so the Settings screen appears.)*

### Contributing

This is a hobby project, so feel free to open an Issue or send a Pull Request if you find a bug, have an idea, or want to tweak something. We try to keep PRs small and easy to review — take a quick look at [`CONTRIBUTING.md`](./CONTRIBUTING.md) and [`apps/chess/docs/ARCHITECTURE.md`](./apps/chess/docs/ARCHITECTURE.md) before diving in.

More technical details (tests, builds, asset generation, and device IDs): [`apps/chess/README.md`](./apps/chess/README.md).

### License & Notice

- Source code and procedurally generated piece/icon assets: **MIT License** — see [`LICENSE`](./LICENSE).
- Tactical puzzles in `apps/chess/assets/puzzles/`: **CC0** (from the Lichess Open Puzzle Database) — see [`apps/chess/docs/ASSETS.md`](./apps/chess/docs/ASSETS.md).
- Privacy Policy: [`PRIVACY.md`](./PRIVACY.md).
- ZeChess is an independent open-source hobby project and is not affiliated with, endorsed by, or sponsored by Zepp Health or Lichess.

---

## Português

Um miniapp de xadrez leve e open-source para **smartwatches Amazfit** com tela quadrada ou retangular (Zepp OS 3.5+ / `API_LEVEL 3.6+`).

O ZeChess nasceu como um projeto pessoal de hobby para jogar e treinar xadrez direto no pulso — especialmente em relógios de entrada como o Amazfit Bip 6. Todo o núcleo funciona **100% offline**, e se você quiser jogar online também existe integração opcional com o Lichess pelo próprio app Zepp.

### Recursos

- **1.050 puzzles táticos offline** em 7 faixas de rating (`800` a `2000+`), carregando uma faixa por vez (~20 KB) para economizar RAM.
- **Bot Offline** (**Fácil** ~600 · **Médio** ~1000 · **Difícil** ~1400–1500) com livro compacto de 75 posições de abertura, busca fatiada sem travar a tela, Desfazer e salvamento automático (`< 300` bytes).
- **Integração opcional com Lichess** via app Zepp: veja partidas ativas, jogue contra **Stockfish (1–8)** ou por **Correspondência (1–7 dias)** com confirmação de lance ligada por padrão. Seu token fica salvo apenas no celular.
- **Motor de regras próprio** (`lib/chess-engine.js`) sem dependências, tabuleiro em canvas único (*dirty squares*), peças originais no tamanho nativo da tela, vibração configurável e interface em **inglês e português**.

### Relógios suportados

| Target | Resolução | Casa / Tabuleiro | Modelos |
| :--- | :---: | :---: | :--- |
| `square-390` | `390×450` | `38×38` / `304×304` | Amazfit Bip 6, Active 2 Square, Active, Cheetah Square, GTS 4 |
| `square-432` | `432×514` | `45×45` / `360×360` | Amazfit Bip Max |

Relógios redondos e telas estreitas (`width < 360px`) não são suportados.

### Como instalar

O ZeChess ainda não está na loja Zepp, então dá para instalar direto no relógio pelo Modo Desenvolvedor usando o Zeus CLI.

**Pré-requisitos:** Node.js 18+ e o app Zepp no celular.

1. **Clone o repositório e instale as dependências:**
   ```bash
   git clone https://github.com/leonardo-ods/zechess.git
   cd zechess/apps/chess
   npm install
   ```

2. **Ative o Modo Desenvolvedor no app Zepp:**
   - Abra o app **Zepp** → **Perfil → Configurações → Sobre** e toque 7 vezes no **logo da Zepp** até habilitar o Modo Desenvolvedor.

3. **Faça login no Zeus CLI (uma única vez) e gere o QR code:**
   ```bash
   npx zeus login
   npm run preview
   ```
   Escolha `square-390` (ex.: Bip 6 / Active / GTS 4) ou `square-432` (Bip Max).

4. **Escaneie e instale no relógio:**
   - No app Zepp, vá em **Perfil → seu relógio → Modo Desenvolvedor → Escanear** e leia o QR code exibido no terminal.

5. ***(Opcional)* Conecte sua conta Lichess:**
   - No app Zepp, abra **Perfil → seu relógio → Modo Desenvolvedor → Mini Program → ZeChess → Configurações**.
   - Use o link para criar um Personal Access Token (apenas `board:play` e `challenge:write`), cole o token e toque em **Testar Conexão**.

*(Se você já tinha uma versão antiga sem Lichess instalada por preview, remova o app ali em **Mini Program** e escaneie o QR code novamente para aparecer a opção de Configurações.)*

### Contribuindo

Como é um projeto de hobby, fique à vontade para abrir uma Issue ou mandar um Pull Request se encontrar algum bug, tiver uma ideia ou quiser melhorar alguma coisa. A gente tenta manter os PRs pequenos e fáceis de revisar — vale dar uma olhada rápida em [`CONTRIBUTING.md`](./CONTRIBUTING.md) e [`apps/chess/docs/ARCHITECTURE.md`](./apps/chess/docs/ARCHITECTURE.md).

Mais detalhes técnicos (testes, build, geração de assets e IDs de dispositivos): [`apps/chess/README.md`](./apps/chess/README.md).

### Licença e Aviso

- Código-fonte e peças/ícone gerados por código: **Licença MIT** — veja [`LICENSE`](./LICENSE).
- Puzzles táticos em `apps/chess/assets/puzzles/`: **CC0** (Lichess Open Puzzle Database) — veja [`apps/chess/docs/ASSETS.md`](./apps/chess/docs/ASSETS.md).
- Política de Privacidade: [`PRIVACY.md`](./PRIVACY.md).
- O ZeChess é um projeto open-source independente de hobby e não tem afiliação, endosso ou patrocínio da Zepp Health nem do Lichess.
