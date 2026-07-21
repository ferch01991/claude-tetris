# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Classic Tetris implemented in vanilla JavaScript with HTML5 Canvas and CSS — no dependencies, no build step, no framework, no `package.json`.

## Running the game

Open `index.html` directly, or serve it statically:

```bash
open index.html                # macOS, opens directly
python3 -m http.server 8000    # or any static server
npx serve .
```

There is no build, lint, or test command — the three files (`index.html`, `style.css`, `game.js`) are used as-is by the browser. Verify changes by opening the page and playing.

## Architecture

Everything lives in three files with a strict separation: `index.html` (DOM/canvas structure), `style.css` (dark/retro visual theme), `game.js` (all game logic, ~300 lines, no modules — everything is top-level functions and module-scoped `let` state).

Key mechanics in `game.js` worth understanding before making changes:

- **State**: a single set of module-level `let` variables (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `dropInterval`, ...) — there is no state container or class, so any function can read/mutate global state directly.
- **Board model**: `ROWS × COLS` matrix where each cell is `0` (empty) or a color index `1–7` identifying which piece locked there.
- **Pieces**: defined as fixed square matrices in `PIECES`. Rotation is computed on the fly via `rotateCW` (transpose + reverse), not pre-rotated states.
- **Collision** (`collide`) is the single source of truth for whether a shape can occupy a position — used for movement, rotation, ghost piece, and spawn-blocked game-over detection.
- **Wall kicks** (`tryRotate`): after rotating, tries offsets `[0, -1, 1, -2, 2]` columns before giving up on the rotation.
- **Game loop** (`loop`): driven by `requestAnimationFrame`, accumulates delta time and drops the piece one row once `dropAccum` exceeds `dropInterval`; also fully redraws each frame via `draw()`.
- **Line clearing / scoring / leveling** (`clearLines`): removes completed rows bottom-up, scores via `LINE_SCORES` table multiplied by `level`, and recomputes `level`/`dropInterval` from total `lines`.
- **Ghost piece** (`ghostY`): projects the current piece straight down until collision, drawn at low alpha.
- Input is handled by a single `keydown` listener at the bottom of the file; pause/game-over short-circuits all movement keys except `KeyP`.

## Tunable constants (`game.js`)

`COLS`, `ROWS`, `BLOCK` (cell size in px), `COLORS`, `LINE_SCORES`, `dropInterval`. If `COLS`/`ROWS`/`BLOCK` change, also update `width`/`height` of `<canvas id="board">` in `index.html` to match (`COLS × BLOCK`, `ROWS × BLOCK`).
