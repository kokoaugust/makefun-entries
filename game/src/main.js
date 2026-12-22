// main.js — wiring: canvas, clicks, inventory shelf, HUD, hints.
// The room and panels only draw; puzzles.js decides what a click means.
// A hint is offered, never forced: the Hint button starts pulsing only
// after 45 seconds without progress, so a flowing run stays quiet.

import {
  createState, turnDial, openKeypadPanel, pressKey, fitFuse, fitCrank,
  pullLever, hintFor, locksOpen, elapsedSeconds,
} from './puzzles.js';
import { W, H, HOTSPOTS, drawRoom } from './scene.js';
import { drawPanel } from './panels.js';
import { ensureAudio, setMuted, isMuted, sfx, startWind } from './audio.js';

const canvas = document.getElementById('room');
const ctx = canvas.getContext('2d');
const tooltip = document.getElementById('tooltip');
const messageEl = document.getElementById('message');
const inventoryEl = document.getElementById('inventory');
const timeEl = document.getElementById('stat-time');
const movesEl = document.getElementById('stat-moves');
const locksEl = document.getElementById('stat-locks');
const hintBtn = document.getElementById('btn-hint');
const soundBtn = document.getElementById('btn-sound');
const restartBtn = document.getElementById('btn-restart');

let state = createState(performance.now());
let hoverId = null;
let panelClicks = [];
let lastHudSecond = -1;

const INVENTORY = [
  { key: 'hasScrewdriver', glyph: '⚒', name: 'Screwdriver', used: (s) => s.panelUnscrewed },
  { key: 'hasNote', glyph: '✉', name: 'Keeper’s note', action: 'note' },
  { key: 'hasCrank', glyph: '⚙', name: 'Crank handle', used: (s) => s.crankOn },
  { key: 'hasFuse', glyph: '⚡', name: 'Glass fuse', used: (s) => s.fuseIn },
];

function renderInventory() {
  inventoryEl.innerHTML = '';
  const held = INVENTORY.filter((item) => state[item.key]);
  if (held.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'empty pockets — for now';
    inventoryEl.appendChild(li);
    return;
  }
  for (const item of held) {
    const li = document.createElement('li');
    if (item.used && item.used(state)) li.className = 'used';
    const glyph = document.createElement('span');
    glyph.className = 'glyph';
    glyph.textContent = item.glyph;
    li.append(glyph, document.createTextNode(item.name));
    li.title = item.action ? `Read the ${item.name.toLowerCase()}` : item.name;
    li.addEventListener('click', () => {
      ensureAudio();
      if (item.action) {
        state.view = item.action;
        sfx.click();
      } else {
        say(`${item.name}. ${item.used && item.used(state) ? 'Already doing its job.' : 'It will fit somewhere in this cabin.'}`);
        sfx.click();
      }
      syncHud();
    });
    inventoryEl.appendChild(li);
  }
}

function say(text) {
  state.message = text;
  messageEl.textContent = text;
}

function syncHud() {
  messageEl.textContent = state.message;
  movesEl.textContent = String(state.moves);
  locksEl.textContent = `${locksOpen(state)} / 3`;
  renderInventory();
}

function restart() {
  state = createState(performance.now());
  hoverId = null;
  syncHud();
  sfx.click();
}

function openView(view) {
  state.view = view;
  sfx.click();
}

function act(action) {
  const now = performance.now();
  ensureAudio();
  startWind();
  if (action === 'close') {
    state.view = 'room';
    sfx.click();
  } else if (action === 'restart') {
    restart();
    return;
  } else if (action === 'note') {
    state.view = 'note';
    sfx.click();
  } else if (action.startsWith('dial:')) {
    const [, index, dir] = action.split(':');
    const result = turnDial(state, Number(index), Number(dir), now);
    if (result.solved) {
      sfx.unlock();
    } else {
      sfx.dial();
    }
  } else if (action === 'unscrew') {
    const result = openKeypadPanel(state, now);
    if (result.ok) sfx.screw();
  } else if (action.startsWith('key:')) {
    const key = action.slice(4);
    const result = pressKey(state, key, now);
    if (result.solved) sfx.unlock();
    else if (result.wrong) sfx.buzz();
    else sfx.keyBeep(key);
  } else if (action === 'fuse') {
    const result = fitFuse(state, now);
    if (result.ok) sfx.unlock(); else sfx.clunk();
  } else if (action === 'crank') {
    const result = fitCrank(state, now);
    if (result.ok) sfx.lever(); else sfx.clunk();
  } else if (action.startsWith('lever:')) {
    const result = pullLever(state, action.slice(6), now);
    if (result.solved) {
      sfx.hatch();
      state.view = 'win';
    } else if (result.wrong) {
      sfx.clunk();
    } else if (result.ok) {
      sfx.lever();
    } else {
      sfx.buzz();
    }
  }
  syncHud();
}

function actHotspot(id) {
  ensureAudio();
  startWind();
  const now = performance.now();
  if (id === 'map') openView('map');
  else if (id === 'poster') openView('poster');
  else if (id === 'dial') openView('dial');
  else if (id === 'keypad') openView('keypad');
  else if (id === 'hatch') openView('hatch');
  else if (id === 'fuse') {
    if (state.hasFuse && !state.fuseIn) {
      const result = fitFuse(state, now);
      if (result.ok) sfx.unlock();
      syncHud();
    } else {
      say(state.fuseIn
        ? 'The fuse glows faintly. The hatch panel above is awake.'
        : 'An empty fuse box beside the iced door. One glass fuse short of power.');
      sfx.click();
      syncHud();
    }
  } else if (id === 'window') {
    say('Through the glass: the next tower, and four signal flags in a row — orange, amber, teal, white — each pointing its own way. They have been saying something all night.');
    sfx.click();
    syncHud();
  }
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * W,
    y: ((event.clientY - rect.top) / rect.height) * H,
    rect,
  };
}

function hit(list, x, y) {
  return list.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) || null;
}

canvas.addEventListener('mousemove', (event) => {
  const { x, y, rect } = canvasPoint(event);
  const target = state.view === 'room' ? hit(HOTSPOTS, x, y) : hit(panelClicks, x, y);
  hoverId = state.view === 'room' && target ? target.id : null;
  canvas.classList.toggle('hot', Boolean(target));
  if (target) {
    tooltip.hidden = false;
    tooltip.textContent = target.label;
    tooltip.style.left = `${event.clientX - rect.left}px`;
    tooltip.style.top = `${event.clientY - rect.top}px`;
  } else {
    tooltip.hidden = true;
  }
});

canvas.addEventListener('mouseleave', () => {
  hoverId = null;
  tooltip.hidden = true;
  canvas.classList.remove('hot');
});

canvas.addEventListener('click', (event) => {
  const { x, y } = canvasPoint(event);
  if (state.view !== 'room') {
    const target = hit(panelClicks, x, y);
    if (target) act(target.action);
    return;
  }
  const spot = hit(HOTSPOTS, x, y);
  if (spot) actHotspot(spot.id);
});

hintBtn.addEventListener('click', () => {
  ensureAudio();
  state.hintsUsed += 1;
  state.lastProgressAt = performance.now();
  say(`Hint: ${hintFor(state)}`);
  sfx.click();
  syncHud();
});

soundBtn.addEventListener('click', () => {
  ensureAudio();
  setMuted(!isMuted());
  soundBtn.textContent = isMuted() ? 'Sound off' : 'Sound on';
  soundBtn.setAttribute('aria-pressed', String(isMuted()));
});

restartBtn.addEventListener('click', restart);

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && state.view !== 'room') act('close');
  else if (event.key === 'h' || event.key === 'H') hintBtn.click();
  else if (event.key === 'm' || event.key === 'M') soundBtn.click();
  else if (event.key === 'r' || event.key === 'R') restart();
  else if (state.view === 'keypad' && /^[0-9]$/.test(event.key)) act(`key:${event.key}`);
  else if (state.view === 'keypad' && event.key === 'Backspace') act('key:C');
});

// Screenshot presets (?shot=room|dial|keypad|escape): real states of the
// real game, posed mid-escape so each frame shows the locks and the
// inventory doing their work. Normal play never passes through here.
function applyShotPreset(name) {
  const now = performance.now();
  state = createState(now - 154000);
  if (name === 'room') {
    state.benchOpen = true;
    state.hasScrewdriver = true;
    state.hasNote = true;
    state.dial = [0, 1, 2];
    state.moves = 9;
    state.message = 'Bench open, note read. The radio panel is next — four screws between you and lock two.';
  } else if (name === 'dial') {
    state.dial = [0, 1, 5];
    state.moves = 6;
    state.view = 'dial';
    state.message = 'Pine, wave… one dial to go. The route map said the last stop shines.';
  } else if (name === 'keypad') {
    state.benchOpen = true;
    state.hasScrewdriver = true;
    state.hasNote = true;
    state.dial = [0, 1, 2];
    state.panelUnscrewed = true;
    state.keypadEntry = '14';
    state.moves = 15;
    state.view = 'keypad';
    state.message = '147.2, the note said. Four digits, no dot.';
  } else if (name === 'escape') {
    state.benchOpen = true;
    state.hasScrewdriver = true;
    state.hasNote = true;
    state.dial = [0, 1, 2];
    state.panelUnscrewed = true;
    state.keypadEntry = '1472';
    state.lockerOpen = true;
    state.hasCrank = true;
    state.hasFuse = true;
    state.fuseIn = true;
    state.crankOn = true;
    state.leverSeq = ['up', 'left', 'down', 'right'];
    state.hatchOpen = true;
    state.won = true;
    state.finishedAt = now;
    state.moves = 23;
    state.view = 'win';
    state.message = 'Up, left, down, right — the hatch wheel spins free and cold air pours in.';
  }
  syncHud();
}

const shot = new URLSearchParams(window.location.search).get('shot');
if (shot) applyShotPreset(shot);
else syncHud();

// Exposed for the local end-to-end check; harmless in play.
window.__cableCar = {
  get state() { return state; },
  act,
  actHotspot,
  restart,
};

function frame(nowMs) {
  const t = nowMs / 1000;
  drawRoom(ctx, state, t, state.view === 'room' ? hoverId : null);
  panelClicks = state.view === 'room' ? [] : drawPanel(ctx, state, t);
  const secs = elapsedSeconds(state, nowMs);
  if (secs !== lastHudSecond) {
    lastHudSecond = secs;
    timeEl.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const stalled = !state.won && nowMs - state.lastProgressAt > 45000;
    hintBtn.classList.toggle('stalled', stalled);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
