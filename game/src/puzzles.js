// puzzles.js — the whole lock chain of The Last Cable Car, as pure logic.
// No DOM, no canvas: main.js renders this state and feeds it clicks, and
// test/puzzles.test.mjs plays a full escape against it in Node.
//
// The chain, in the order the room teaches it:
//   1. Bench compartment, three symbol dials. The route map on the wall
//      names the stops in order — Pine Hollow, Wave Bridge, Star Summit —
//      so the dials want pine, wave, star. Inside: a screwdriver and the
//      keeper's note ("the radio hums sweetest at 147.2").
//   2. Radio keypad, screwed shut until the screwdriver opens the panel.
//      The note's frequency, 1472, pops the emergency locker: a crank
//      handle and a fuse.
//   3. Roof hatch. The fuse wakes the hatch panel, the crank fits the
//      winch, and the signal flags on the tower outside — up, left, down,
//      right, in plain sight all along — are the lever order. Then the
//      wheel turns and you climb out into the snow.

export const SYMBOLS = ['pine', 'wave', 'star', 'moon', 'bell', 'key'];
export const DIAL_SOLUTION = [0, 1, 2]; // pine, wave, star
export const KEYPAD_SOLUTION = '1472';
export const LEVER_SOLUTION = ['up', 'left', 'down', 'right'];

export function createState(now = 0) {
  return {
    view: 'room', // room | map | poster | dial | keypad | hatch | note
    dial: [3, 4, 5], // moon, bell, key — deliberately wrong
    benchOpen: false,
    hasScrewdriver: false,
    hasNote: false,
    panelUnscrewed: false,
    keypadEntry: '',
    lockerOpen: false,
    hasCrank: false,
    hasFuse: false,
    fuseIn: false,
    crankOn: false,
    leverSeq: [],
    hatchOpen: false,
    won: false,
    moves: 0,
    hintsUsed: 0,
    startedAt: now,
    finishedAt: 0,
    lastProgressAt: now,
    message: 'The cable car stopped between towers. Snow, silence, and three locks between you and the roof.',
  };
}

function progress(state, now) {
  state.lastProgressAt = now;
}

export function locksOpen(state) {
  return (state.benchOpen ? 1 : 0) + (state.lockerOpen ? 1 : 0) + (state.hatchOpen ? 1 : 0);
}

export function turnDial(state, index, dir, now = 0) {
  if (state.benchOpen) return { ok: false, why: 'already-open' };
  const n = SYMBOLS.length;
  state.dial[index] = (((state.dial[index] + dir) % n) + n) % n;
  state.moves += 1;
  const solved = state.dial.every((v, i) => v === DIAL_SOLUTION[i]);
  if (solved) {
    state.benchOpen = true;
    state.hasScrewdriver = true;
    state.hasNote = true;
    state.message = 'The bench compartment clicks open: a screwdriver, and a note in the keeper’s hand.';
    progress(state, now);
    return { ok: true, solved: true };
  }
  return { ok: true, solved: false };
}

export function openKeypadPanel(state, now = 0) {
  if (state.panelUnscrewed) return { ok: true };
  if (!state.hasScrewdriver) {
    state.message = 'The radio panel is screwed shut — four stubborn screws and no way in by hand.';
    return { ok: false, why: 'needs-screwdriver' };
  }
  state.panelUnscrewed = true;
  state.moves += 1;
  state.message = 'Four screws out. Behind the radio panel: a keypad, blinking amber.';
  progress(state, now);
  return { ok: true };
}

export function pressKey(state, key, now = 0) {
  if (!state.panelUnscrewed) return { ok: false, why: 'panel-shut' };
  if (state.lockerOpen) return { ok: false, why: 'already-open' };
  if (key === 'C') {
    state.keypadEntry = '';
    return { ok: true, cleared: true };
  }
  if (state.keypadEntry.length >= 4) return { ok: false, why: 'full' };
  state.keypadEntry += key;
  state.moves += 1;
  if (state.keypadEntry.length < 4) return { ok: true, solved: false };
  if (state.keypadEntry === KEYPAD_SOLUTION) {
    state.lockerOpen = true;
    state.hasCrank = true;
    state.hasFuse = true;
    state.message = '147.2 — the locker sighs open. A crank handle and a fat glass fuse.';
    progress(state, now);
    return { ok: true, solved: true };
  }
  state.keypadEntry = '';
  state.message = 'A flat buzz. The keypad clears itself and waits.';
  return { ok: true, solved: false, wrong: true };
}

export function fitFuse(state, now = 0) {
  if (state.fuseIn) return { ok: false, why: 'already-in' };
  if (!state.hasFuse) {
    state.message = 'The fuse box is empty — one glass fuse short of a working hatch panel.';
    return { ok: false, why: 'needs-fuse' };
  }
  state.fuseIn = true;
  state.moves += 1;
  state.message = 'The fuse seats with a click. Somewhere above, the hatch panel wakes up green.';
  progress(state, now);
  return { ok: true };
}

export function fitCrank(state, now = 0) {
  if (state.crankOn) return { ok: false, why: 'already-on' };
  if (!state.hasCrank) {
    state.message = 'The winch shaft is bare. It wants a crank handle, and the cabin is not offering one.';
    return { ok: false, why: 'needs-crank' };
  }
  state.crankOn = true;
  state.moves += 1;
  state.message = 'The crank handle locks onto the winch shaft. One lock left: the hatch itself.';
  progress(state, now);
  return { ok: true };
}

export function pullLever(state, dir, now = 0) {
  if (state.hatchOpen) return { ok: false, why: 'already-open' };
  if (!state.fuseIn) {
    state.message = 'The lever is dead — no power to the hatch panel. The fuse box by the door looks hungry.';
    return { ok: false, why: 'needs-power' };
  }
  if (!state.crankOn) {
    state.message = 'The panel is lit, but the winch has no crank. The hatch wheel will not turn itself.';
    return { ok: false, why: 'needs-crank' };
  }
  state.moves += 1;
  const expected = LEVER_SOLUTION[state.leverSeq.length];
  if (dir !== expected) {
    state.leverSeq = [];
    state.message = 'A clunk, and the lever springs back to centre. The sequence starts over.';
    return { ok: true, solved: false, wrong: true };
  }
  state.leverSeq.push(dir);
  if (state.leverSeq.length === LEVER_SOLUTION.length) {
    state.hatchOpen = true;
    state.won = true;
    state.finishedAt = now;
    state.message = 'Up, left, down, right — the hatch wheel spins free and cold air pours in. You climb out onto the roof, into the snow and the stars.';
    progress(state, now);
    return { ok: true, solved: true };
  }
  state.message = `The lever holds ${dir}. ${state.leverSeq.length} of 4.`;
  return { ok: true, solved: false };
}

// Hints name the next lock and where its clue lives; they never just
// recite the answer, and the button only starts pulsing once the room
// has stalled (see main.js), so a flowing run is never interrupted.
export function hintFor(state) {
  if (!state.benchOpen) {
    return 'The bench compartment wants three symbols. The route map on the wall lists this line’s stops in order — read it like a combination.';
  }
  if (!state.panelUnscrewed) {
    return 'That screwdriver fits the radio panel screws. Open the panel and see what the keeper hid behind it.';
  }
  if (!state.lockerOpen) {
    return 'The keeper’s note is in your inventory. A radio frequency is four digits if you drop the dot.';
  }
  if (!state.fuseIn) {
    return 'The fuse from the locker belongs in the fuse box beside the door. Power first, then machinery.';
  }
  if (!state.crankOn) {
    return 'Fit the crank handle to the winch shaft under the roof hatch.';
  }
  if (!state.hatchOpen) {
    return 'The hatch lever wants four directions. Look out of the window: the tower’s signal flags have been showing them all night.';
  }
  return 'You are out. The snow is deep, the stars are out, and the walk down is all downhill.';
}

export function elapsedSeconds(state, now) {
  const end = state.won ? state.finishedAt : now;
  return Math.max(0, Math.floor((end - state.startedAt) / 1000));
}

export function starRating(state) {
  if (!state.won) return 0;
  const secs = elapsedSeconds(state, state.finishedAt);
  if (secs <= 240 && state.hintsUsed === 0) return 3;
  if (secs <= 420 && state.hintsUsed <= 2) return 2;
  return 1;
}
