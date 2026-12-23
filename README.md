# Saffron Slipstream Cup

A kart racer on the Ember Coast circuit. Eight karts, three laps, and you
start last on the grid — the comeback is the game.

- **Drift to bank boost**: hold Shift through a bend, release for the boost
  you charged; a long drift pays a bigger one.
- **Golden item boxes** hand out an ember boost, a tar slick, a homing
  pebble or a shell shield. The back of the field draws the strong items,
  so a race can always turn around.
- **The gravel shortcut** across the north hairpin is shorter and slower
  per metre: it only pays with a boost in hand. Trying it is how you learn.
- Rivals hold their own racing lines, use their items, spin exactly once
  when hit, and a shield eats one hit whole.
- Lap counter, live standings, minimap, best lap, synthesized engine and
  item audio. No network requests; everything is drawn in canvas.

Controls: arrows or WASD to drive, Shift to drift, Space for the item,
R to restart, M to mute.

## Layout

- `game/index.html`, `game/style.css` — page frame and HUD
- `game/src/track.js` — the circuit spline, item boxes, boost pads, shortcut
- `game/src/karts.js` — physics, rival AI, items, race rules (unit-tested)
- `game/src/render.js` — coast, track, karts, minimap, all vector-drawn
- `game/src/audio.js` — synthesized engine, chimes and fanfare
- `game/src/main.js` — input, camera, HUD wiring, screenshot presets
- `main.ts` — hand-in program: copies `game/` + `screenshots/`, writes the dossier
- `serve.ts` — local play-test server (`node serve.ts`, then localhost:8080)
- `test/race.test.mjs` — full-race simulation tests (`node --test`)

MIT licensed. An original circuit, karts, items and names.
