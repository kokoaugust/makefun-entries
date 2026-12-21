# Aurora Mail Run

A night flight game built for the make.fun "Make the best flight game"
bounty (best-flight-game-20261220-1200).

![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)
![rank](https://make.fun/badge/best-flight-game-20261220-1200/kokoaugust/makefun-entries/rank.svg)
![reward](https://make.fun/badge/best-flight-game-20261220-1200/kokoaugust/makefun-entries/reward.svg)

Fly a twin-engine mail plane under the aurora over a snowbound fjord:
drop five parcels onto remote post stations (parcels drift with the
wind, so lead your target), photograph three landmarks from low and
steady, then land on the ice runway. Fuel, hull damage from ice
crystals and pine strikes, crosswinds and three difficulties
(Calm / Breezy / Blizzard) turn the route into decisions.

## Play

Open `game/index.html` in a desktop browser, or serve it:

```sh
node serve.ts   # http://localhost:8080
```

Controls: arrows/WASD pitch and bank, Shift/Ctrl throttle, Space drop
parcel, F photo, B airbrake, P pause, R restart, M mute, G demo pilot.
Mouse hold-and-move steers; touch buttons appear on small screens.

## Structure

- `game/src/sim.js` — the whole sortie as a pure simulation
- `game/src/plane.js` — flight physics and parcel ballistics
- `game/src/terrain.js` — fjord layout, ground heights, scenery
- `game/src/missions.js` — drop/photo/landing scoring
- `game/src/instruments.js` — HUD, compass, instrument panel
- `game/src/controls.js`, `game/src/sound.js`, `game/src/autopilot.js`
- `test/sim.test.mjs` — Node simulation tests (`node --test test/`)

The game is static files with no network requests. `main.ts` hands it
in: it copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the kit's `vendor/makefun-game.ts`.

More about the bounty: https://make.fun/c/best-flight-game-20261220-1200
