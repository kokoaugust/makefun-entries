// Simulation tests: fly whole sorties through the same step function
// the browser uses and check the outcomes the rules promise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame } from '../game/src/sim.js';
import { autopilotInput } from '../game/src/autopilot.js';
import { judgeDropDistance, judgePhoto, judgeTouchdown, SCORE } from '../game/src/missions.js';
import { createPlane } from '../game/src/plane.js';

const DT = 0.05;

function fly(game, inputFor, maxSteps = 40000) {
  let steps = 0;
  while (game.state === 'flying' && steps++ < maxSteps) {
    stepGame(game, inputFor(game), DT);
  }
  return steps;
}

test('autopilot flies the full route and wins', () => {
  const game = createGame(0);
  fly(game, (g) => autopilotInput(g));
  assert.equal(game.state, 'won', `expected win, got ${game.state}: ${game.loseReason}`);
  assert.equal(game.missions.deliveries, 5);
  assert.equal(game.missions.photosTaken, 3);
  assert.ok(game.missions.score >= 1750, `score ${game.missions.score} should earn at least 2 stars`);
  assert.ok(game.stars >= 2);
});

test('autopilot also wins on Breezy', () => {
  const game = createGame(1);
  fly(game, (g) => autopilotInput(g));
  assert.equal(game.state, 'won', `Breezy: ${game.loseReason}`);
});

test('autopilot also wins on Blizzard', () => {
  const game = createGame(2);
  fly(game, (g) => autopilotInput(g));
  assert.equal(game.state, 'won', `Blizzard: ${game.loseReason}`);
});

test('diving into the terrain loses with a touchdown reason', () => {
  const game = createGame(0);
  fly(game, () => ({ pitch: -1, roll: 0, throttleDelta: 0, airbrake: false }), 4000);
  assert.equal(game.state, 'lost');
  assert.match(game.loseReason, /runway|ice|airframe/i);
});

test('empty tanks end in a forced landing crash away from the strip', () => {
  const game = createGame(0);
  game.plane.fuel = 0.3;
  fly(game, () => ({ pitch: -0.35, roll: 0, throttleDelta: 0, airbrake: false }), 8000);
  assert.equal(game.state, 'lost');
  assert.equal(game.plane.fuel, 0);
});

test('a fast touchdown on the strip crashes', () => {
  const game = createGame(0);
  game.plane.z = 11850;
  game.plane.altitudeFt = 120;
  game.plane.speedKt = 150;
  fly(game, () => ({ pitch: -0.8, roll: 0, throttleDelta: 0, airbrake: false }), 4000);
  assert.equal(game.state, 'lost');
  assert.match(game.loseReason, /fast|ice|runway/i);
});

test('drop scoring bands: bullseye, delivered, missed', () => {
  assert.deepEqual(judgeDropDistance(10), { grade: 'bullseye', points: SCORE.dropBullseye });
  assert.deepEqual(judgeDropDistance(60), { grade: 'delivered', points: SCORE.dropNear });
  assert.deepEqual(judgeDropDistance(200), { grade: 'missed', points: 0 });
});

test('photo scoring: steady is sharp, fast or banked is blurred', () => {
  const steady = createPlane({ speedKt: 120 });
  steady.bankDeg = 3;
  assert.equal(judgePhoto(steady).grade, 'sharp');
  const fast = createPlane({ speedKt: 190 });
  assert.equal(judgePhoto(fast).grade, 'blurred');
  const banked = createPlane({ speedKt: 110 });
  banked.bankDeg = 25;
  assert.equal(judgePhoto(banked).grade, 'blurred');
});

test('touchdown judging: smooth, rough, fast crash, off-strip crash', () => {
  const smooth = createPlane({ speedKt: 68 });
  smooth.x = 4; smooth.z = 12700; smooth.verticalSpeedFps = -3;
  assert.equal(judgeTouchdown(smooth).outcome, 'smooth');
  assert.equal(judgeTouchdown(smooth).points, SCORE.landingSmooth);

  const rough = createPlane({ speedKt: 80 });
  rough.x = -10; rough.z = 12700; rough.verticalSpeedFps = -10;
  assert.equal(judgeTouchdown(rough).outcome, 'rough');
  assert.equal(judgeTouchdown(rough).points, SCORE.landingRough);

  const fast = createPlane({ speedKt: 120 });
  fast.x = 0; fast.z = 12700; fast.verticalSpeedFps = -3;
  assert.equal(judgeTouchdown(fast).outcome, 'crash');

  const offStrip = createPlane({ speedKt: 65 });
  offStrip.x = 300; offStrip.z = 12700; offStrip.verticalSpeedFps = -3;
  assert.equal(judgeTouchdown(offStrip).outcome, 'crash');
});

test('wasting every parcel loses the route', () => {
  const game = createGame(0);
  game.missions.parcelsLeft = 1;
  game.plane.z = 300; // far from any station
  stepGame(game, { pitch: 0, roll: 0, throttleDelta: 0, airbrake: false, drop: true }, DT);
  fly(game, () => ({ pitch: 0.2, roll: 0, throttleDelta: 0, airbrake: false }), 2000);
  assert.equal(game.state, 'lost');
  assert.match(game.loseReason, /parcels/i);
});

test('the simulation is deterministic', () => {
  const run = () => {
    const game = createGame(2);
    fly(game, (g) => autopilotInput(g), 3000);
    return [game.plane.x, game.plane.z, game.plane.altitudeFt, game.missions.score].map((n) => n.toFixed(4)).join(',');
  };
  assert.equal(run(), run());
});
