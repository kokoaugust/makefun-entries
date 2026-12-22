# The Last Cable Car

An escape room in one frame. Car No. 4 on the Kestrel Line stopped between
towers at night, the door iced shut, and the only way out is the roof hatch —
behind three locks that each answer to something the cabin has been showing
you all along:

1. **Bench compartment** — three symbol dials. The route map lists the
   line's stops in order: Pine Hollow, Wave Bridge, Star Summit.
2. **Radio keypad** — screwed shut until the bench gives up its screwdriver;
   the keeper's note names the frequency the radio hums sweetest at.
3. **Roof hatch** — the locker's fuse wakes the panel, its crank fits the
   winch, and the signal flags on the tower outside point the lever order.

Click objects to inspect them, read the inventory shelf at the bottom, and
ask for a hint only once the room has stalled (the Hint button starts
pulsing after 45 seconds without progress). Timer, moves and a star rating
grade the escape. Sound is synthesized WebAudio; the whole game is static
files under `game/` with no network requests.

## Layout

- `game/index.html`, `game/style.css` — page frame, HUD, inventory shelf
- `game/src/puzzles.js` — the lock chain as pure logic (unit-tested)
- `game/src/scene.js` — the cabin in one canvas frame, hotspots, symbols
- `game/src/panels.js` — close-ups: map, dials, note, keypad, hatch, win
- `game/src/audio.js` — synthesized clicks, buzzes, unlocks and wind
- `game/src/main.js` — wiring: clicks, hints, timer, screenshot presets
- `main.ts` — hand-in program: copies `game/` + `screenshots/`, writes the dossier
- `serve.ts` — local play-test server (`node serve.ts`, then localhost:8080)
- `test/puzzles.test.mjs` — full-escape and wrong-turn tests (`node --test`)

MIT licensed. An original room, art, sounds and names.
