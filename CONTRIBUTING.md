# Contributing to ZeChess

Thanks for stopping by! ZeChess is a personal hobby project, so nothing here is meant to be overly rigid — if you spot a bug, have an idea, or want to send a PR, feel free to jump in. Keeping things organized with small issues and focused PRs just makes it easier to review and keeps the app fast on entry-level Amazfit watches (like the Bip 6).

## Scope & Non-Goals

Every change should fit the project's purpose and hardware limits:

**In scope**
- 100% offline tactical puzzles (no login, no phone required).
- Lightweight offline bot games running locally on the watch (no login).
- Optional Lichess integration via the Zepp app (Side Service + Settings App) strictly for **Stockfish AI** and **Correspondence** games.
- Performance, memory, UX, and localization (`en` / `pt`) improvements for supported square/rectangular Zepp OS watches.

**Out of scope**
- Live timed games (Bullet, Blitz, Rapid) — watch wake/BLE instability makes timed clocks unreliable.
- Round watches or narrow displays (`width < 360px`).
- External backend servers or custom companion mobile apps outside the official Zepp app.
- Heavy third-party JS dependencies in the watch runtime.

## Issues vs. Pull Requests

- **Small, clear bug fixes:** feel free to open a Pull Request directly (a small regression test is always appreciated).
- **Bigger changes, new features, or UX ideas:** open an **Issue first** so we can chat about the idea and make sure it fits before you spend time coding.

## Pull Request Guidelines

- **Keep PRs small and focused:** one clear change per PR makes it much easier to read and merge.
- **Keep core logic pure:** chess rules, sessions, layout math, and storage logic live in `apps/chess/lib/` with zero Zepp OS or ZML imports so they stay testable in Node.
- **Be mindful of watch limits:** avoid unnecessary allocations in hot paths, keep `LocalStorage` payloads minimal, and keep UI widgets inside the square safe area (`lib/layout.js`).
- **Update docs when behavior changes:** keep `README.md` and `apps/chess/docs/ARCHITECTURE.md` up to date when relevant.

## Local Checks

Before opening a PR, run the test suite from `apps/chess/`:

```bash
cd apps/chess
npm test
```

If you changed UI, assets, or `app.json`, also verify the Zepp OS build:

```bash
npm run build
```

## Commit Style

Prefer short, clear Conventional Commits (`feat:`, `fix:`, `refactor:`, `perf:`, `docs:`, `test:`, `chore:`) so the history stays easy to follow.
