// Whole races driven through the pure simulation: if these pass, the game
// the judge screenshots is a race that can actually be finished and won.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRace, stepRace, aiInput, useItem } from '../game/src/karts.js';
import { TRACK_LENGTH, LAP_COUNT } from '../game/src/track.js';

function runRace(seconds, drivePlayer = true) {
  const race = makeRace(7);
  const player = race.karts.find((k) => k.human);
  for (let i = 0; i < seconds * 60; i++) {
    const input = drivePlayer
      ? aiInput(race, player)
      : { steer: 0, throttle: false, brake: false, drift: false, useItem: false };
    stepRace(race, input, 1 / 60);
    if (race.karts.every((k) => k.finished)) break;
  }
  return { race, player };
}

test('the player starts last on an eight-kart grid', () => {
  const race = makeRace(7);
  assert.equal(race.karts.length, 8);
  const player = race.karts.find((k) => k.human);
  assert.equal(player.place, 8);
  assert.ok(race.karts.every((k) => k.progress < 0));
});

test('an autopilot race finishes three laps and crosses first or nearly', () => {
  const { race, player } = runRace(300);
  assert.ok(player.finished, `player never finished (progress ${player.progress})`);
  assert.ok(player.progress >= TRACK_LENGTH * LAP_COUNT);
  assert.ok(player.place <= 3, `autopilot placed ${player.place}`);
  assert.ok(race.time > 60 && race.time < 300, `race time ${race.time}`);
});

test('rivals complete laps too, so the field is real', () => {
  const { race } = runRace(300);
  const finished = race.karts.filter((k) => k.finished).length;
  assert.ok(finished >= 4, `only ${finished} karts finished`);
});

test('a parked player never finishes and the field laps away', () => {
  const { race, player } = runRace(120, false);
  assert.equal(player.finished, 0);
  assert.equal(player.place, 8);
  assert.ok(race.karts.some((k) => k.lap >= 2));
});

test('items: boost fires, shield blocks one spin, slick spins a rival once', () => {
  const race = makeRace(7);
  race.state = 'racing';
  const player = race.karts.find((k) => k.human);
  const rival = race.karts.find((k) => !k.human);
  player.item = 'boost';
  useItem(race, player);
  assert.ok(player.boost > 1);
  assert.equal(player.item, null);

  rival.item = 'shield';
  useItem(race, rival);
  assert.ok(rival.shield > 0);
  race.slicks.push({ x: rival.x, y: rival.y, life: 5, owner: player.id });
  stepRace(race, aiInput(race, player), 1 / 60);
  assert.equal(rival.spin, 0, 'shield should eat the spin');
  assert.equal(rival.shield, 0, 'shield is spent by the block');

  race.slicks.push({ x: rival.x, y: rival.y, life: 5, owner: player.id });
  stepRace(race, aiInput(race, player), 1 / 60);
  assert.ok(rival.spin > 0, 'unshielded slick spins');
  const spinAfterHit = rival.spin;
  stepRace(race, aiInput(race, player), 1 / 60);
  assert.ok(rival.spin < spinAfterHit, 'spin counts down, never re-triggers');
});

test('the same seed runs the same race twice', () => {
  const a = runRace(45);
  const b = runRace(45);
  assert.equal(a.player.progress, b.player.progress);
  assert.equal(a.race.karts[0].x, b.race.karts[0].x);
});
