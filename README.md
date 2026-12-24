# zELO64 — Chess

[English](#english) · [Português](#português)

---

## English

An open-source, 100% offline chess puzzles miniapp for **Amazfit smartwatches** with square or rectangular screens (Zepp OS 3.5+ / `API_LEVEL 3.6+`).

It packs 1,050 tactical puzzles split into 7 rating bands, a custom JavaScript chess engine, original vector pieces rendered at each watch's native tile size, and full English/Portuguese support — no phone or internet required.

See [`apps/chess/README.md`](./apps/chess/README.md) for supported models, build instructions, and technical documentation.

### About the name

- **Z** — **Zepp OS**, the OS running on Amazfit watches (developed and tested on a Bip 6).
- **ELO** — the chess rating system used to group puzzles by difficulty.
- **L** and **O** — initials of the author, **Leonardo Oliveira**.
- **64** — the 64 squares on a chessboard.

The project started as a personal hobby: an offline chess app to play on my own watch. It turned out well enough to clean up, open source, and publish to the Zepp store.

### License

All source code and the procedurally generated piece assets (`apps/chess/tools/build-pieces.mjs`) are released under the **MIT License** — see [`LICENSE`](./LICENSE).

The offline puzzles in `apps/chess/assets/puzzles/` are curated from the Lichess Open Puzzle Database (**CC0**). Details in [`apps/chess/docs/ASSETS.md`](./apps/chess/docs/ASSETS.md).

---

## Português

Um miniapp open-source de puzzles de xadrez 100% offline para **smartwatches Amazfit** com tela quadrada ou retangular (Zepp OS 3.5+ / `API_LEVEL 3.6+`).

Traz 1.050 puzzles táticos divididos em 7 faixas de rating, motor de regras próprio em JavaScript, peças originais renderizadas no tamanho nativo de cada tela e interface em inglês e português — sem precisar de celular nem internet.

Veja [`apps/chess/README.md`](./apps/chess/README.md) para modelos suportados, instruções de build e documentação técnica.

### Sobre o nome

- **Z** — **Zepp OS**, o sistema dos relógios Amazfit (desenvolvido e testado em um Bip 6).
- **ELO** — o sistema de rating do xadrez usado para organizar os puzzles por dificuldade.
- **L** e **O** — iniciais do autor, **Leonardo Oliveira**.
- **64** — as 64 casas do tabuleiro.

O projeto nasceu como um hobby pessoal: ter um app de xadrez offline para usar no meu próprio relógio. O resultado ficou bom o bastante para abrir o código e publicar na loja Zepp.

### Licença

Todo o código-fonte e as peças geradas em código (`apps/chess/tools/build-pieces.mjs`) estão sob a **Licença MIT** — veja [`LICENSE`](./LICENSE).

Os puzzles offline em `apps/chess/assets/puzzles/` são filtrados da Lichess Open Puzzle Database (**CC0**). Detalhes em [`apps/chess/docs/ASSETS.md`](./apps/chess/docs/ASSETS.md).
