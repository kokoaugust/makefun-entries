# Kestrel Ridge Run

A sunset flight game built for make.fun's "best flight game" bounty
(best-flight-game-20261219-1200). Pilot the little Kestrel down a ridge
valley at dusk: thread twelve gold rings in order — dead centre pays a
bonus and every ring splashes in fuel — then bring her home to the strip
below 90 knots with a gentle sink rate. Ridge walls, tree tops, an empty
tank and fast or banked touchdowns all end the sortie.

## Play

Serve `game/` with any static HTTP server and open it in a desktop browser:

```
python3 -m http.server --directory game 8080
# then open http://localhost:8080
```

The game is plain static files with no network requests: every script,
style and sound (synthesised with WebAudio) lives under `game/`.

Controls: ↑ ↓ or W S pitch · ← → or A D bank to turn · Shift / Ctrl
throttle · Space airbrake · mouse steers · P pause · R restart · M mute.
Three difficulties (Calm, Breezy, Stormy) change the crosswind and
turbulence. Touch controls appear on small screens.

## Layout

- `game/index.html`, `game/style.css` — page and overlay cards
- `game/src/main.js` — game loop, sky, particles, screen flow, shot modes
- `game/src/world.js` — valley course, terrain, rings, runway, rendering
- `game/src/aircraft.js` — flight physics, mission rules, aircraft drawing
- `game/src/hud.js` — compass strip, readouts, instrument panel, radio
- `game/src/input.js` — keyboard, mouse and touch controls
- `game/src/audio.js` — WebAudio engine hum, chimes and warnings
- `main.ts` — make.fun hand-in: copies `game/` and `screenshots/` to the
  output and writes `dossier.json` with the vendored library
- `test/` — Node simulation tests and a headless-Chrome E2E drive

## Verify

```
node test/sim.test.mjs                      # rules: win/lose/scoring paths
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # hand-in dry run
```

Screenshots under `screenshots/` are real renders of the game in headless
Chrome via its deterministic `?shot=` modes (see `shots.json`).
