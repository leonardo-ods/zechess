# Assets & Licenses

Summary of all non-code assets bundled in `apps/chess/`.

## Chess pieces & app icon

- **Files:**
  - `assets/pieces/{w,b}{P,N,B,R,Q,K}.png` (canonical `38×38` RGBA PNGs)
  - `assets/square-390/pieces/*.png` (`38×38` native target assets)
  - `assets/square-432/pieces/*.png` (`45×45` native target assets)
  - `assets/square-390/icon.png` and `assets/square-432/icon.png` (`248×248` circular app icon: `240×240` inner circle + `4px` transparent safe area on all sides, per Zepp OS icon guidelines)
  - `assets/store-icon-240.png` (`240×240` circular store icon, transparent outside the circle, no extra margin)
- **Source:** Generated procedurally as SVGs in [`tools/build-pieces.mjs`](../tools/build-pieces.mjs) and rasterized locally with `@resvg/resvg-js`. No third-party image files are used.
- **License:** **MIT** (see [`LICENSE`](../../../LICENSE)).

## Tactical puzzles

- **Files:**
  - `assets/puzzles/r{800,1000,1200,1400,1600,1800,2000}.json` (7 bands, 1,050 puzzles total)
  - `assets/raw/puzzles/r*.json` (packaged copy read at runtime via `@zos/fs`)
- **Source:** Filtered and validated by [`tools/build-puzzles.mjs`](../tools/build-puzzles.mjs) from the [Lichess Open Puzzle Database](https://database.lichess.org/#puzzles).
- **License:** **CC0 1.0 Universal (Public Domain)**.

## Board palette

Classic high-contrast colors defined in [`shared/constants.js`](../shared/constants.js): light squares `#f0d9b5`, dark squares `#b58863`, dark AMOLED HUD background `#161512`.
