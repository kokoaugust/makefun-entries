// input.js — keyboard turns. Arrows, WASD and vi-keys move the adventurer;
// every key that acts spends a turn, and the beasts answer.

import { tryMove, brace, usePoultice, throwAction, interact } from './state.js';

const MOVES = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
  y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1],
  W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0],
};

/**
 * Wire the keyboard to a run. `hooks` supplies rerender + run management
 * (new seed, retry) from main.js.
 */
export function attachInput(getState, hooks) {
  window.addEventListener('keydown', (event) => {
    const state = getState();
    const key = event.key;
    if (key === 'N') {
      hooks.nextSeed();
      return;
    }
    if (key === 'R') {
      hooks.retry();
      return;
    }
    if (state.outcome) return;
    let acted = false;
    if (MOVES[key]) {
      acted = tryMove(state, MOVES[key][0], MOVES[key][1]);
    } else if (key === '.' || key === ' ') {
      acted = brace(state);
    } else if (key === 'f' || key === 'F') {
      acted = throwAction(state);
    } else if (key === 'q' || key === 'Q') {
      acted = usePoultice(state);
    } else if (key === 'e' || key === 'E' || key === 'Enter') {
      acted = interact(state);
    }
    if (acted || MOVES[key] || key === ' ') event.preventDefault();
    hooks.rerender();
  });
}
