// puzzles.test.mjs — a full escape against the pure lock logic, plus the
// wrong turns: decoy dials, a buzzing keypad, a lever pulled out of order,
// and every gate that refuses to skip the chain.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createState, turnDial, openKeypadPanel, pressKey, fitFuse, fitCrank,
  pullLever, hintFor, locksOpen, starRating, SYMBOLS,
} from '../game/src/puzzles.js';

test('the whole chain escapes: map dials, note frequency, flags lever', () => {
  const s = createState(1000);
  // Dial 1 moon->key->pine is +3 steps of +1 (moon, bell, key, pine).
  turnDial(s, 0, 1); turnDial(s, 0, 1); turnDial(s, 0, 1);
  assert.equal(SYMBOLS[s.dial[0]], 'pine');
  // Dial 2 bell->key->pine->wave.
  turnDial(s, 1, 1); turnDial(s, 1, 1); turnDial(s, 1, 1);
  assert.equal(SYMBOLS[s.dial[1]], 'wave');
  // Dial 3 key->pine->wave->star opens the bench.
  turnDial(s, 2, 1); turnDial(s, 2, 1);
  const opened = turnDial(s, 2, 1);
  assert.equal(opened.solved, true);
  assert.equal(s.benchOpen, true);
  assert.equal(s.hasScrewdriver, true);
  assert.equal(s.hasNote, true);
  assert.equal(locksOpen(s), 1);

  assert.equal(openKeypadPanel(s).ok, true);
  for (const key of '147') assert.equal(pressKey(s, key).solved, false);
  assert.equal(pressKey(s, '2').solved, true);
  assert.equal(s.lockerOpen, true);
  assert.equal(s.hasCrank, true);
  assert.equal(s.hasFuse, true);
  assert.equal(locksOpen(s), 2);

  assert.equal(fitFuse(s).ok, true);
  assert.equal(fitCrank(s).ok, true);
  for (const dir of ['up', 'left', 'down']) {
    assert.equal(pullLever(s, dir).solved, false);
  }
  const out = pullLever(s, 'right', 1000 + 180000);
  assert.equal(out.solved, true);
  assert.equal(s.won, true);
  assert.equal(locksOpen(s), 3);
  assert.equal(starRating(s), 3);
});

test('gates refuse to skip the chain', () => {
  const s = createState(0);
  assert.equal(openKeypadPanel(s).why, 'needs-screwdriver');
  assert.equal(pressKey(s, '1').why, 'panel-shut');
  assert.equal(fitFuse(s).why, 'needs-fuse');
  assert.equal(fitCrank(s).why, 'needs-crank');
  assert.equal(pullLever(s, 'up').why, 'needs-power');
  s.fuseIn = true;
  assert.equal(pullLever(s, 'up').why, 'needs-crank');
});

test('wrong keypad code buzzes and clears; C clears by hand', () => {
  const s = createState(0);
  s.hasScrewdriver = true;
  openKeypadPanel(s);
  pressKey(s, '9'); pressKey(s, '9');
  assert.equal(pressKey(s, 'C').cleared, true);
  assert.equal(s.keypadEntry, '');
  for (const key of '999') pressKey(s, key);
  const wrong = pressKey(s, '9');
  assert.equal(wrong.wrong, true);
  assert.equal(s.keypadEntry, '');
  assert.equal(s.lockerOpen, false);
});

test('wrong lever direction resets the sequence', () => {
  const s = createState(0);
  s.fuseIn = true;
  s.crankOn = true;
  pullLever(s, 'up');
  pullLever(s, 'left');
  const wrong = pullLever(s, 'right');
  assert.equal(wrong.wrong, true);
  assert.deepEqual(s.leverSeq, []);
  assert.equal(s.hatchOpen, false);
});

test('dials wrap both ways and decoys never open the bench', () => {
  const s = createState(0);
  turnDial(s, 0, -1);
  assert.equal(SYMBOLS[s.dial[0]], 'star'); // moon - 1 wraps back to star
  s.dial = [3, 4, 5]; // moon, bell, key — all decoys
  const r = turnDial(s, 0, 0);
  assert.equal(r.solved, false);
  assert.equal(s.benchOpen, false);
});

test('hints track the next lock and never recite the answer', () => {
  const s = createState(0);
  assert.match(hintFor(s), /route map/i);
  s.benchOpen = true;
  assert.match(hintFor(s), /screwdriver/i);
  s.panelUnscrewed = true;
  assert.match(hintFor(s), /frequency/i);
  s.lockerOpen = true;
  assert.match(hintFor(s), /fuse box/i);
  s.fuseIn = true;
  assert.match(hintFor(s), /crank/i);
  s.crankOn = true;
  assert.match(hintFor(s), /signal flags/i);
  for (const stage of [s]) {
    assert.doesNotMatch(hintFor(stage), /1472|up, left, down, right/);
  }
});
