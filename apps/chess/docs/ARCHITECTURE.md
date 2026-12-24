# Architecture

Technical overview of **zELO64 - Chess** (`v1.6.1`) on Zepp OS 3.5+ (`API_LEVEL 3.6..4.2`).

## Design goals

Smartwatches running Zepp OS execute JavaScript inside an embedded **QuickJS** runtime with tight RAM limits, a single UI thread, and no direct network access on the watch. Everything in the codebase follows three rules:

1. **Keep logic pure and testable:** chess rules, puzzle state, responsive layout math, bitmask storage, UTF-8 decoding, and i18n live in `lib/` with zero Zepp OS imports, so they run identically on Node.js (`npm test`) and QuickJS.
2. **Avoid allocations in hot paths:** board state, move buffers, undo stacks, and render diff signatures use pre-allocated TypedArrays.
3. **Load only what is on screen:** only one puzzle rating band (~20 KB JSON) is held in memory at a time, and modal overlays are created on demand and deleted on close.

## Directory layout

```text
apps/chess/
├── app.json                  # Zepp OS v3 manifest (targets square-390 & square-432)
├── app.js                    # App lifecycle + lightweight in-memory session state
├── package.json              # Build, preview, test, and asset scripts
├── lib/                      # Pure JS (0 Zepp OS deps; runs on QuickJS and Node)
│   ├── chess-engine.js       # Rules engine (Int8Array board, 32-bit packed moves, draw rules)
│   ├── game-session.js       # Full-game state machine (draws, undo, <300B auto-save)
│   ├── bot-engine.js         # Time-sliced Alpha-Beta AI (PeSTO, Zobrist, lazy 64KB TT)
│   ├── opening-book.js       # Compact micro opening book (75 positions, up to 6 plies)
│   ├── lichess-client.js     # Finite REST Lichess client (1-at-a-time queue, 429 backoff)
│   ├── lichess-side.js       # Side Service request router & Settings App trigger logic
│   ├── lichess-settings.js   # Phone Settings App EN/PT copy & token helpers
│   ├── lichess-watch.js      # Watch-side Lichess formatting, error mapping & status map
│   ├── puzzle-session.js     # Puzzle state machine + snapshot/restore across Settings
│   ├── progress-utils.js     # Multi-word 30-bit bitmask store + lossless V1/V2 -> V3 migration
│   ├── settings-utils.js     # Settings normalization and storage-agnostic store
│   ├── layout.js             # Safe-area geometry for square screens (status bar + rAngle)
│   ├── touch-mapper.js       # Touch-to-square mapping with absolute/local auto-detection
│   ├── utf8.js               # Chunked ArrayBuffer -> UTF-8 string decoder
│   └── i18n.js               # Translations (en default, pt) and tactical theme labels
├── shared/
│   ├── constants.js          # App version, board palette, rating bands, static piece table
│   └── data-provider.js      # On-demand puzzle loader (@zos/fs) + future online hook
├── utils/                    # Zepp OS runtime adapters
│   ├── board-renderer.js     # Single widget.CANVAS renderer with dirty-square diffing
│   ├── board-controller.js   # Reusable tap-to-move + O(1) promo check + PromoOverlay wiring
│   ├── promo-overlay.js      # On-demand Q/R/B/N promotion picker modal
│   ├── device-layout.js      # @zos/device getDeviceInfo() -> lib/layout.js (cached)
│   ├── local-storage.js      # Shared @zos/storage LocalStorage singleton with fallback
│   ├── storage.js            # Progress store adapter
│   ├── game-storage.js       # Persistent offline bot game store adapter
│   ├── lichess-bridge.js     # Watch-side @zeppos/zml request wrapper
│   ├── settings.js           # Settings store adapter
│   ├── haptics.js            # Defensive @zos/sensor Vibrator wrapper
│   ├── display-guard.js      # Keeps screen awake during play; cleans up onDestroy
│   └── perf-monitor.js       # Safe @zos/app getPerformance('memory') & disk wrapper
├── page/
│   ├── index.js              # Non-scrolling Home Hub (Puzzles, vs Bot, Lichess, Settings)
│   ├── puzzles-menu.js       # Puzzles submenu (Continue + 7 rating bands)
│   ├── puzzle.js             # Puzzle screen (HUD, BoardController, Quick Menu, onKey)
│   ├── bot-setup.js          # Offline Bot setup (Continue saved, level, color)
│   ├── lichess.js            # Optional Lichess menu (Active Games, setup guidance)
│   ├── lichess-new.js        # New vs Stockfish (1-8) or Correspondence (1-7d)
│   ├── game.js               # Unified full-game screen (Offline Bot + Lichess)
│   └── settings.js           # Settings screen (vibration, corr confirm, language)
├── app-side/
│   └── index.js              # Phone Side Service (@zeppos/zml/base-side + Lichess REST)
├── setting/
│   └── index.js              # Phone Settings App (PAT input, scopes link, connection test)
├── assets/
│   ├── pieces/               # Canonical 38x38 PNG pieces
│   ├── puzzles/              # Canonical 7 band JSON files (1,050 puzzles)
│   ├── square-390/           # Target bundle assets (icon.png + 38x38 pieces)
│   ├── square-432/           # Target bundle assets (icon.png + 45x45 pieces)
│   └── raw/puzzles/          # Packaged raw JSONs read at runtime via @zos/fs
├── tools/
│   ├── build-pieces.mjs      # Generates original piece SVGs -> per-target PNGs + icon
│   └── build-puzzles.mjs     # Filters Lichess CC0 CSV -> validated compact JSON packs
└── tests/                    # Node test suite (node --test)
```

## Core components

### 1. Chess engine (`lib/chess-engine.js`)

- **Board representation:** `Int8Array(64)` indexed row-major from `a8` (`0`) to `h1` (`63`), with `+1..+6` for White and `-1..-6` for Black.
- **Packed 32-bit moves:** `from` (6 bits), `to` (6 bits), `promo` (3 bits), and `flags` (capture / en passant / castling — 3 bits) fit inside a single integer, avoiding object allocations during move generation.
- **Per-square generation:** `generatePseudoMovesFrom(sq)` and `generateLegalMovesFrom(sq)` generate moves only for the selected square rather than scanning the entire board. `generateLegalMoves(outBuf, pseudoBuf)` also accepts external scratch buffers for recursive search.
- **Undo & full-game support:** fixed typed-array undo stack (`MAX_UNDO = 512`) and draw helpers (`isFiftyMoveDraw`, `isInsufficientMaterial`, `isStalemate`, `isDraw`, `isGameOver`, `getPositionKey`). Validated against standard Perft reference positions including Kiwipete.

### 2. Puzzle session & data format (`lib/puzzle-session.js`, `shared/data-provider.js`)

Each band file in `assets/raw/puzzles/r*.json` holds 150 compact tuples:

```json
["00sHx", "q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17", "e8d7 a2e6 d7d8 f7f8", 1760, "mate mateIn2 middlegame short"]
```

- `moves[0]` is the opponent's setup move, applied automatically on load so the player sees the last-move highlight and the board orients to the player's side.
- Wrong moves revert immediately via `unmakeMove()`, except when a legal move outside the main line delivers immediate checkmate (accepted as solved).
- Opening **Settings** from the Quick Menu saves a lightweight session snapshot in `app.globalData.activePuzzle` and restores the exact move and hint state when returning.
- `OfflineAssetPuzzleProvider` reads one band file via `@zos/fs`, decodes it with chunked ASCII batching (`lib/utf8.js`), and releases it in `onDestroy()`.

### 3. Rendering & interaction (`utils/board-renderer.js`, `utils/board-controller.js`)

- **Single `widget.CANVAS`:** replaces 96+ individual square/piece widgets with one canvas and O(1) touch hit-testing.
- **Dirty-square diffing:** `Int32Array(64)` tracks each tile's visual signature (piece, highlight state, legal marker, flip bit). Selecting a piece typically redraws 3–12 squares instead of all 64; executing a move redraws 4–6 squares.
- **Opaque palette:** every highlight (`lastMove`, `selected`, `hint`, `check`, `wrong`) uses pre-calculated opaque hex colors to avoid alpha blending and full-canvas clears.
- **Reusable board controller:** `BoardController` owns selection state, legal-move markers, O(1) promotion detection directly from the cached selection buffer, and `PromoOverlay`, keeping `page/puzzle.js` focused on puzzle flow and ready to share the board UI with future game modes.
- **Coordinate auto-latch (`lib/touch-mapper.js`):** detects whether `CLICK_UP` reports screen-absolute or canvas-local coordinates on the first unambiguous tap.

### 4. Responsive safe-area layout (`lib/layout.js`, `utils/device-layout.js`)

Square Zepp OS watches reserve a fixed top status bar (`64 px`) and clip screen corners by `rAngle` (`86 px` on `390×450`, `106 px` on `432×514`). `computeLayout()` computes the largest integer square size that fits cleanly between the Top HUD and Bottom HUD while keeping radial clearance from all four rounded corners:

- `square-390` (`390×450`): `304×304` board (`38×38` tiles) at `x=43, y=93`.
- `square-432` (`432×514`): `360×360` board (`45×45` tiles) at `x=36, y=93`.

Each target bundles its own natively sized PNG pieces (`assets/<target>/pieces/`), avoiding runtime scaling blur.

### 5. Offline Bot & Game Session (`lib/game-session.js`, `lib/bot-engine.js`, `lib/opening-book.js`)

- **`GameSession`:** manages full games (checkmate, stalemate, 50-move, insufficient material, threefold repetition via 32-bit FNV-1a position keys, resign), `undoPlayerTurn()`, and compact serialization (`< 300 bytes`) saved automatically in `LocalStorage` (`chess_bot_game_v1`). Unfinished games survive closing the app or opening Settings and clear automatically when the game ends.
- **`BotEngine`:** 3 calibrated levels (`easy` ~600, `medium` ~1000, `hard` ~1400–1500) using PeSTO tapered evaluation, deterministic 2×32-bit Zobrist hashing, Negamax Alpha-Beta, MVV-LVA + Killer Moves + PV ordering, Quiescence Search, iterative deepening with time budget, and a lazy 4,096-entry transposition table (~64 KB, freed on `onDestroy()`). Execution is time-sliced via `setTimeout(..., 0)` so QuickJS stays responsive.
- **`opening-book.js`:** 75 validated classical positions (up to 6 plies) for instant, varied opening play.

### 6. Persistent storage (`lib/progress-utils.js`, `utils/local-storage.js`)

Because Zepp OS keeps `LocalStorage` resident in RAM, puzzle completion is stored as a multi-word bitmask (`5 × 30-bit` positive integers = 150 bits per band) plus a `cursor` per band (~300–450 bytes total for all 1,050 puzzles). Legacy V1 (single 30-bit integer) and V2 (extra `cleanMask` field) payloads migrate automatically to V3 on load without losing solved puzzles.

Settings (`language` and `vibration`) share the same `LocalStorage` singleton (`utils/local-storage.js`) under `chess_settings_v1`, and the active offline bot game uses `chess_bot_game_v1` via `utils/game-storage.js`.

### 7. Display guard & physical buttons

- `utils/display-guard.js` extends screen wake time to 60 s, pauses wrist-drop sleep, and enables wake-up relaunch while on the board screen, resetting everything in `onDestroy()`.
- Physical keys are handled via `@zos/interaction` `onKey` with full touch equivalents on screen.

### 8. Optional Lichess integration (`setting/`, `app-side/`, `lib/lichess-*.js`)

Zepp OS watch pages cannot open HTTP connections directly, and the Side Service `fetch()` does not support streaming NDJSON. Online play is strictly scoped to **Stockfish AI (levels 1–8)** and **Correspondence (1–7 days)**:

- **Phone Settings App (`setting/index.js`):** stores a Personal Access Token (`board:play` and `challenge:write` scopes only) in phone `settingsStorage`. Tokens never leave the phone and are never sent to the watch.
- **Side Service (`app-side/index.js` + `lib/lichess-client.js` + `lib/lichess-side.js`):** uses `@zeppos/zml/base-side` to handle watch BLE requests and Settings App connection tests through finite REST endpoints (`GET /api/account`, `GET /api/account/playing`, `GET /game/export/{id}`, `POST /api/challenge/ai`, `POST /api/board/seek`, `/move`, `/takeback/yes`, `/resign`, `/abort`). Enforces a strict 1-at-a-time sequential queue and a 60s pause on HTTP `429`. Active-games responses are filtered to `standard` correspondence/AI games, sorted with your turn first, capped to 12–15 items, and compacted under ~2 KB.
- **Watch screens (`page/lichess.js`, `page/lichess-new.js`, `page/game.js`, `utils/lichess-bridge.js`):** `BaseApp` initializes ZML without forcing a Bluetooth handshake on launch, so offline puzzles and local bot play work identically with Bluetooth off. Correspondence games default to move confirmation (toggleable as `confirmCorrMove` in Settings) and sync on open/manual refresh; Stockfish games send moves directly and poll every ~2.5s only while waiting for the engine.
