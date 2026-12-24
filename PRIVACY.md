# Privacy Policy — ZeChess

[English](#english) · [Português](#português)

*Last updated: December 24, 2026*

---

## English

**ZeChess** is an open-source hobby chess miniapp for Amazfit smartwatches (Zepp OS). It is designed to work offline by default and collect as little data as possible — in practice, **none**.

### Data collected by the developer
- **None.** ZeChess does not include analytics, advertising, crash-reporting SDKs, tracking pixels, or developer-operated servers. No personal data is collected, sold, or shared by the developer.

### Data stored locally on your watch
Using `device:os.local_storage`, ZeChess stores only:
- Solved puzzle progress (compact bitmask).
- App preferences (language, vibration, correspondence move confirmation).
- Your current unfinished offline bot game (if any), cleared automatically when the game ends.

This data never leaves your watch and is removed if you uninstall the app.

### Device information
Using `data:os.device.info`, ZeChess reads screen dimensions, shape, and corner radius locally solely to render the chessboard safely inside your watch's display. This information is not transmitted anywhere.

### Optional Lichess integration
If you choose to link a Lichess account through the ZeChess Settings screen inside the Zepp mobile app:
- You provide a Personal Access Token limited to the `board:play` and `challenge:write` scopes.
- The token is stored **exclusively on your phone** inside Zepp's `settingsStorage`. It is **never sent to the watch** and **never sent to any server other than `lichess.org`**.
- Network requests are sent directly from the Zepp app Side Service to the official Lichess API (`https://lichess.org`) strictly to perform actions you initiate (listing active games, starting a Stockfish or Correspondence game, submitting moves, requesting a takeback, or resigning).
- You can remove your token and disconnect at any time using the **Disconnect** button in the ZeChess Settings screen inside the Zepp app (and revoke it anytime at `https://lichess.org/account/oauth/token`).

Use of the optional Lichess integration is also subject to [Lichess's Privacy Policy](https://lichess.org/privacy).

### Contact
If you have questions about privacy, open an issue at [github.com/leonardo-ods/zechess](https://github.com/leonardo-ods/zechess) or visit [leooliv.com.br](https://leooliv.com.br).

---

## Português

O **ZeChess** é um miniapp open-source de xadrez feito por hobby para smartwatches Amazfit (Zepp OS). Ele foi pensado para funcionar offline por padrão e coletar o mínimo possível de dados — na prática, **nenhum**.

### Dados coletados pelo desenvolvedor
- **Nenhum.** O ZeChess não possui analytics, anúncios, SDKs de rastreamento ou servidores próprios. Nenhum dado pessoal é coletado, vendido ou compartilhado pelo desenvolvedor.

### Dados salvos localmente no relógio
Usando `device:os.local_storage`, o ZeChess salva apenas:
- Progresso dos puzzles resolvidos (bitmask compacta).
- Preferências do app (idioma, vibração e confirmação de lance em correspondência).
- A partida em andamento contra o bot offline (se houver), apagada automaticamente ao terminar.

Esses dados não saem do relógio e são removidos se você desinstalar o app.

### Informações do dispositivo
Usando `data:os.device.info`, o ZeChess lê localmente a resolução, o formato e o raio dos cantos da tela apenas para posicionar o tabuleiro dentro da área segura do relógio. Essa informação não é enviada para lugar nenhum.

### Integração opcional com Lichess
Se você optar por conectar sua conta Lichess na tela de Configurações do ZeChess dentro do app Zepp:
- Você informa um Personal Access Token limitado apenas às permissões `board:play` e `challenge:write`.
- O token fica salvo **exclusivamente no celular**, no `settingsStorage` do app Zepp. Ele **nunca é enviado ao relógio** nem a qualquer servidor além de `lichess.org`.
- As requisições vão diretamente do Side Service do app Zepp para a API oficial do Lichess (`https://lichess.org`) apenas para ações iniciadas por você (listar partidas ativas, criar partida vs Stockfish ou Correspondência, enviar lances, pedir volta ou desistir).
- Você pode apagar o token e desconectar a qualquer momento pelo botão **Desconectar** nas Configurações do ZeChess no app Zepp (e revogá-lo quando quiser em `https://lichess.org/account/oauth/token`).

O uso da integração opcional com o Lichess também está sujeito à [Política de Privacidade do Lichess](https://lichess.org/privacy).

### Contato
Em caso de dúvidas sobre privacidade, abra uma issue em [github.com/leonardo-ods/zechess](https://github.com/leonardo-ods/zechess) ou acesse [leooliv.com.br](https://leooliv.com.br).
