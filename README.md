# The Lantern Keeper — Spot the Difference

A complete, original spot-the-difference game that plays offline in a desktop
browser from its own static files. Two near-identical pictures sit side by
side; mark a difference on either picture and it is ringed on both, while the
counter of differences left ticks down.

## The game

- **4 hand-drawn scenes** (original SVG illustrations, painted by code):
  The Workshop (7 differences), Harbour Dawn (6), The Keeper's Garden (6)
  and The Night Market (7) — 26 differences in all: a moon that fills in, a
  cat that leaves its stool, a lighthouse beam that dies, a balloon that
  floats away, and more.
- **Marking**: click or tap either picture; Tab to a spot and press Enter; or
  steer the golden reticle with the arrow keys (Shift for fine steps, 1/2 to
  switch pictures) and press Enter. H = hint, M = magnifier, R = restart.
- **Feedback**: found differences get a red ring on both pictures and a
  message naming what changed; misses flash an ✕, shake the picture and cost
  points. A streak bonus rewards finds in a row.
- **Scoring**: 100 points per find (+ streak bonus), −15 per miss, −40 per
  hint (3 hints per scene, each pulses a golden ring around a remaining
  difference), plus a time bonus and a flawless bonus at the end of a scene.
- **Magnifier**: a toggleable lens follows the pointer and zooms the picture
  underneath, for hunting the sneaky ones.
- **Scene select** with star ratings (1–3 stars from misses and hints) and
  best scores kept between visits.
- **Sound**: small synthesised WebAudio effects (find chime, miss thud,
  completion arpeggio), with a mute toggle. No audio files.
- Fully offline: no network requests, no libraries, no build step.

## Layout

- `game/index.html` — the page: HUD (differences-left counter, found counter,
  progress bar, timer, misses, score), controls, the two picture boards.
- `game/style.css` — the lantern-lit styling.
- `game/src/scenes.js` — the four scene painters and the difference tables;
  each painter takes a set of difference ids and changes exactly those things.
- `game/src/main.js` — game state, marking, hints, magnifier, keyboard
  reticle, scene select, and the `?shot=` staging used for screenshots.
- `game/src/audio.js` — the synthesised sound effects.
- `main.ts` — the entry program: copies `game/` and `screenshots/` to the
  output and writes `dossier.json` with the vendored library.
- `vendor/makefun-game.ts` — make.fun's library, copied from the kit unchanged.
- `screenshots/` — four real renders of the game (1280×800): three scenes
  mid-play with differences ringed and several still hiding, and the final
  completion card.
- `serve.ts` — a tiny local server: `node serve.ts`, then
  http://localhost:8080.

## Running

Play: open `game/index.html` in a desktop browser, or `node serve.ts`.
Entry check: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
(Node 22.18 or later).
