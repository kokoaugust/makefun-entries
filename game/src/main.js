// main.js — boots When the Mountain Calls: reads the seed (and screenshot
// staging) from the URL, builds the run, wires keyboard turns to rendering.

import { createRun } from './state.js';
import { render } from './render.js';
import { attachInput } from './input.js';
import { stageShot } from './shots.js';

const els = {
  map: document.getElementById('map'),
  panel: document.getElementById('panel'),
  log: document.getElementById('log'),
  outcome: document.getElementById('outcome'),
  status: document.getElementById('status'),
};

const params = new URLSearchParams(window.location.search);
let seed = Number(params.get('seed')) || 7;
let state = stageShot(params.get('shot')) || createRun(seed);
seed = state.seed;

function rerender() {
  render(state, els);
}

attachInput(() => state, {
  rerender,
  nextSeed() {
    seed += 1;
    state = createRun(seed);
    rerender();
  },
  retry() {
    state = createRun(seed);
    rerender();
  },
});

rerender();
window.__mountain = { get state() { return state; } };
