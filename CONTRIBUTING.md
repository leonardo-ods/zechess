# Contributing to zELO64 - Chess

Thanks for your interest in contributing. This is a small, focused open-source miniapp built to run smoothly on entry-level Amazfit smartwatches (such as the Bip 6). Keeping it simple, fast, and lightweight is the top priority.

## Scope & Non-Goals

Every change must fit the project's purpose and hardware constraints:

**In scope**
- 100% offline tactical puzzles (no login, no phone required).
- Lightweight offline bot games running locally on the watch (no login).
- Optional Lichess integration via the Zepp app (Side Service + Settings App) strictly for **Bots** and **Correspondence** games.
- Performance, memory, UX, and localization (`en` / `pt`) improvements for supported square/rectangular Zepp OS watches.

**Out of scope (Non-Goals)**
- Live timed games (Bullet, Blitz, Rapid) — watch wake/BLE instability makes timed clocks unreliable.
- Round watches or narrow displays (`width < 360px`).
- External backend servers or custom companion mobile apps outside the official Zepp app.
- Heavy third-party JS dependencies in the watch runtime.

## Issues vs. Pull Requests

- **Small, clear bug fixes:** you can open a Pull Request directly (include a test reproducing the fix whenever possible).
- **Complex bugs, new features, or UX changes:** open an **Issue first** so we can align on scope and design before writing code.

## Pull Request Guidelines

- **Keep PRs small and focused:** one clear change per PR. Avoid mixing refactors, features, and formatting in the same PR.
- **Keep core logic pure:** chess rules, sessions, layout math, and storage logic belong in `apps/chess/lib/` with zero Zepp OS imports so they stay testable in Node.
- **Respect watch limits:** avoid unnecessary heap allocations in hot paths, keep `LocalStorage` payloads minimal, and keep all UI widgets inside the square safe area (`lib/layout.js`).
- **Update docs when behavior changes:** keep `README.md` and `apps/chess/docs/ARCHITECTURE.md` accurate.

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

Use short, clear Conventional Commits (`feat:`, `fix:`, `refactor:`, `perf:`, `docs:`, `test:`, `chore:`), keeping commits small for easy traceability.
