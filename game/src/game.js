// game.js — Mina's Night Market, a spot-the-difference game.
// Two near-identical pictures sit side by side; click (or move the keyboard
// crosshair and press Enter) on anything that differs. Found differences get
// a ring on both pictures, the counter tracks how many remain, hints ring a
// hidden difference for a moment, and each scene ends with a time bonus.

import { SCENES } from './scenes.js';
import { playFound, playWrong, playHint, playSceneComplete, playGameComplete, toggleMute, isMuted } from './audio.js';

const VIEW_W = 600;
const VIEW_H = 400;
const POINTS_PER_FIND = 100;
const WRONG_PENALTY = 25;
const HINT_COST = 40;
const HINTS_PER_SCENE = 3;

const els = {
  sceneTitle: document.getElementById('scene-title'),
  sceneSub: document.getElementById('scene-sub'),
  panelA: document.getElementById('panel-a'),
  panelB: document.getElementById('panel-b'),
  frameA: document.getElementById('frame-a'),
  frameB: document.getElementById('frame-b'),
  foundCount: document.getElementById('found-count'),
  remainCount: document.getElementById('remain-count'),
  dots: document.getElementById('dots'),
  score: document.getElementById('score'),
  timer: document.getElementById('timer'),
  mistakes: document.getElementById('mistakes'),
  hintBtn: document.getElementById('hint-btn'),
  hintLeft: document.getElementById('hint-left'),
  restartBtn: document.getElementById('restart-btn'),
  muteBtn: document.getElementById('mute-btn'),
  message: document.getElementById('message'),
  sceneTabs: document.getElementById('scene-tabs'),
  overlay: document.getElementById('overlay'),
  overlayCard: document.getElementById('overlay-card'),
};

const state = {
  sceneIndex: 0,
  found: new Set(),
  score: 0,
  mistakes: 0,
  clicks: 0,
  hintsLeft: HINTS_PER_SCENE,
  streak: 0,
  sceneStartedAt: 0,
  totalElapsedMs: 0,
  timerId: null,
  locked: false,
  hintId: null,
  wrongMarks: [],
  cursor: { x: 300, y: 200, panel: 0, visible: false },
  completed: new Set(),
  sceneResults: [],
};

function currentScene() {
  return SCENES[state.sceneIndex];
}

function formatTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function sceneElapsedMs() {
  return state.sceneStartedAt ? performance.now() - state.sceneStartedAt : 0;
}

// ---- rendering ---------------------------------------------------------------

function markerRing(diff, kind) {
  if (kind === 'found') {
    return `<g class="marker-found">
      <circle cx="${diff.x}" cy="${diff.y}" r="${diff.r}" class="ring-outer"/>
      <circle cx="${diff.x}" cy="${diff.y}" r="${diff.r}" class="ring-main"/>
      <path d="M ${diff.x - 8} ${diff.y} l 6 6 l 11 -12" class="ring-check"/>
    </g>`;
  }
  return `<g class="marker-hint">
    <circle cx="${diff.x}" cy="${diff.y}" r="${diff.r + 4}" class="hint-ring"/>
    <circle cx="${diff.x}" cy="${diff.y}" r="${diff.r + 4}" class="hint-ring delay"/>
  </g>`;
}

function wrongMark(mark) {
  return `<g class="marker-wrong">
    <line x1="${mark.x - 9}" y1="${mark.y - 9}" x2="${mark.x + 9}" y2="${mark.y + 9}"/>
    <line x1="${mark.x + 9}" y1="${mark.y - 9}" x2="${mark.x - 9}" y2="${mark.y + 9}"/>
  </g>`;
}

function cursorMark() {
  const c = state.cursor;
  return `<g class="cursor-mark">
    <circle cx="${c.x}" cy="${c.y}" r="16" class="cursor-ring"/>
    <line x1="${c.x - 22}" y1="${c.y}" x2="${c.x - 8}" y2="${c.y}" class="cursor-line"/>
    <line x1="${c.x + 8}" y1="${c.y}" x2="${c.x + 22}" y2="${c.y}" class="cursor-line"/>
    <line x1="${c.x}" y1="${c.y - 22}" x2="${c.x}" y2="${c.y - 8}" class="cursor-line"/>
    <line x1="${c.x}" y1="${c.y + 8}" x2="${c.x}" y2="${c.y + 22}" class="cursor-line"/>
  </g>`;
}

function renderPanel(panelEl, variant) {
  const scene = currentScene();
  let overlays = '';
  for (const diff of scene.diffs) {
    if (state.found.has(diff.id)) overlays += markerRing(diff, 'found');
  }
  if (state.hintId) {
    const hinted = scene.diffs.find((d) => d.id === state.hintId);
    if (hinted) overlays += markerRing(hinted, 'hint');
  }
  for (const mark of state.wrongMarks) overlays += wrongMark(mark);
  const showCursor = state.cursor.visible && state.cursor.panel === variant;
  if (showCursor) overlays += cursorMark();
  panelEl.innerHTML =
    `<svg viewBox="0 0 ${VIEW_W} ${VIEW_H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${scene.title} picture ${variant === 0 ? 'A' : 'B'}">` +
    scene.draw(variant) + overlays + '</svg>';
}

function renderPanels() {
  renderPanel(els.panelA, 0);
  renderPanel(els.panelB, 1);
}

function renderHud() {
  const scene = currentScene();
  const total = scene.diffs.length;
  const found = state.found.size;
  els.sceneTitle.textContent = scene.title;
  els.sceneSub.textContent = scene.subtitle;
  els.foundCount.textContent = `${found} of ${total} found`;
  els.remainCount.textContent = `${total - found} remaining`;
  els.score.textContent = String(state.score);
  els.mistakes.textContent = String(state.mistakes);
  els.hintLeft.textContent = String(state.hintsLeft);
  els.hintBtn.disabled = state.hintsLeft <= 0 || state.locked;
  els.dots.innerHTML = scene.diffs
    .map((d) => `<span class="dot${state.found.has(d.id) ? ' dot-found' : ''}"></span>`)
    .join('');
  els.sceneTabs.innerHTML = SCENES.map((s, i) => {
    const done = state.completed.has(s.id);
    const active = i === state.sceneIndex;
    return `<button class="tab${active ? ' tab-active' : ''}${done ? ' tab-done' : ''}" data-scene="${i}">${done ? '✓ ' : ''}${s.title.split('·')[1].trim()}</button>`;
  }).join('');
}

function setMessage(text, kind = '') {
  els.message.textContent = text;
  els.message.className = `message${kind ? ' message-' + kind : ''}`;
}

function renderTimer() {
  els.timer.textContent = formatTime(state.totalElapsedMs + sceneElapsedMs());
}

// ---- game flow -----------------------------------------------------------------

function startTimer() {
  stopTimer();
  state.sceneStartedAt = performance.now();
  state.timerId = setInterval(renderTimer, 250);
  renderTimer();
}

function stopTimer() {
  if (state.timerId) clearInterval(state.timerId);
  state.timerId = null;
}

function loadScene(index, keepScore = true) {
  state.sceneIndex = index;
  state.found = new Set();
  state.mistakes = 0;
  state.streak = 0;
  state.hintsLeft = HINTS_PER_SCENE;
  state.hintId = null;
  state.wrongMarks = [];
  state.locked = false;
  state.cursor = { x: 300, y: 200, panel: 0, visible: false };
  if (!keepScore) {
    state.score = 0;
    state.clicks = 0;
    state.totalElapsedMs = 0;
    state.completed = new Set();
    state.sceneResults = [];
  }
  hideOverlay();
  renderPanels();
  renderHud();
  setMessage('Click anything that differs between the two pictures.');
  startTimer();
}

function guess(x, y, panelEl) {
  if (state.locked) return;
  const scene = currentScene();
  state.clicks++;
  const hit = scene.diffs.find(
    (d) => !state.found.has(d.id) && Math.hypot(d.x - x, d.y - y) <= d.r,
  );
  if (hit) {
    state.found.add(hit.id);
    state.streak++;
    const gained = POINTS_PER_FIND + Math.min(state.streak - 1, 5) * 10;
    state.score += gained;
    playFound(state.streak);
    setMessage(`Found it — ${hit.label}! +${gained} points.`, 'good');
    renderPanels();
    renderHud();
    if (state.found.size === scene.diffs.length) finishScene();
  } else {
    state.mistakes++;
    state.streak = 0;
    state.score = Math.max(0, state.score - WRONG_PENALTY);
    playWrong();
    setMessage('Not there — that part is the same in both pictures.', 'bad');
    const mark = { x, y };
    state.wrongMarks.push(mark);
    renderPanels();
    renderHud();
    const frame = panelEl === els.panelA ? els.frameA : els.frameB;
    frame.classList.remove('shake');
    void frame.offsetWidth;
    frame.classList.add('shake');
    setTimeout(() => {
      state.wrongMarks = state.wrongMarks.filter((m) => m !== mark);
      renderPanels();
    }, 900);
  }
}

function useHint() {
  if (state.locked || state.hintsLeft <= 0 || state.hintId) return;
  const remaining = currentScene().diffs.filter((d) => !state.found.has(d.id));
  if (remaining.length === 0) return;
  const pick = remaining[Math.floor(Math.random() * remaining.length)];
  state.hintsLeft--;
  state.score = Math.max(0, state.score - HINT_COST);
  state.hintId = pick.id;
  playHint();
  setMessage(`Hint: look inside the glowing ring. (-${HINT_COST} points)`, 'hint');
  renderPanels();
  renderHud();
  setTimeout(() => {
    state.hintId = null;
    renderPanels();
  }, 1800);
}

function finishScene() {
  state.locked = true;
  const elapsed = sceneElapsedMs();
  state.totalElapsedMs += elapsed;
  stopTimer();
  const seconds = Math.floor(elapsed / 1000);
  const timeBonus = Math.max(0, 300 - seconds * 2);
  state.score += timeBonus;
  const scene = currentScene();
  state.completed.add(scene.id);
  state.sceneResults[state.sceneIndex] = {
    title: scene.title,
    seconds,
    mistakes: state.mistakes,
    timeBonus,
  };
  renderHud();
  renderTimer();
  const isLast = state.sceneIndex === SCENES.length - 1;
  if (isLast) {
    playGameComplete();
    showFinalOverlay();
  } else {
    playSceneComplete();
    showSceneOverlay(timeBonus, seconds);
  }
}

function showOverlay(html) {
  els.overlayCard.innerHTML = html;
  els.overlay.classList.add('overlay-show');
}

function hideOverlay() {
  els.overlay.classList.remove('overlay-show');
}

function showSceneOverlay(timeBonus, seconds) {
  const scene = currentScene();
  const next = SCENES[state.sceneIndex + 1];
  showOverlay(`
    <h2>Scene complete!</h2>
    <p class="overlay-big">All ${scene.diffs.length} differences found in ${formatTime(seconds * 1000)}.</p>
    <p>Time bonus: <strong>+${timeBonus}</strong> · Mistakes: <strong>${state.mistakes}</strong> · Score: <strong>${state.score}</strong></p>
    <p class="overlay-next">Next: ${next.title}</p>
    <button id="overlay-next-btn" class="btn btn-primary">Next scene →</button>
  `);
  document.getElementById('overlay-next-btn').addEventListener('click', () => loadScene(state.sceneIndex + 1));
}

function starRating() {
  const totalDiffs = SCENES.reduce((n, s) => n + s.diffs.length, 0);
  const accuracy = state.clicks ? totalDiffs / state.clicks : 1;
  if (accuracy >= 0.9) return 3;
  if (accuracy >= 0.7) return 2;
  return 1;
}

function showFinalOverlay() {
  const stars = starRating();
  const starRow = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  const rows = state.sceneResults
    .map((r) => `<tr><td>${r.title}</td><td>${formatTime(r.seconds * 1000)}</td><td>${r.mistakes}</td><td>+${r.timeBonus}</td></tr>`)
    .join('');
  showOverlay(`
    <h2>Case closed, detective!</h2>
    <p class="overlay-stars">${starRow}</p>
    <p class="overlay-big">Final score: <strong>${state.score}</strong> · Total time: <strong>${formatTime(state.totalElapsedMs)}</strong></p>
    <table class="results">
      <thead><tr><th>Scene</th><th>Time</th><th>Mistakes</th><th>Bonus</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <button id="overlay-again-btn" class="btn btn-primary">Play again</button>
  `);
  document.getElementById('overlay-again-btn').addEventListener('click', () => loadScene(0, false));
}

// ---- input ---------------------------------------------------------------------

function panelCoords(event, panelEl) {
  const svg = panelEl.querySelector('svg');
  const box = svg.getBoundingClientRect();
  const x = ((event.clientX - box.left) / box.width) * VIEW_W;
  const y = ((event.clientY - box.top) / box.height) * VIEW_H;
  return { x, y };
}

function bindPanel(panelEl) {
  panelEl.addEventListener('click', (event) => {
    const { x, y } = panelCoords(event, panelEl);
    if (x < 0 || x > VIEW_W || y < 0 || y > VIEW_H) return;
    state.cursor.visible = false;
    guess(x, y, panelEl);
  });
}

function onKeydown(event) {
  const c = state.cursor;
  const step = event.shiftKey ? 4 : 14;
  const moves = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  };
  if (moves[event.key]) {
    event.preventDefault();
    c.visible = true;
    c.x = Math.min(VIEW_W, Math.max(0, c.x + moves[event.key][0]));
    c.y = Math.min(VIEW_H, Math.max(0, c.y + moves[event.key][1]));
    renderPanels();
  } else if (event.key === 'Tab') {
    event.preventDefault();
    c.visible = true;
    c.panel = c.panel === 0 ? 1 : 0;
    renderPanels();
  } else if (event.key === 'Enter' || event.key === ' ') {
    if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
    event.preventDefault();
    c.visible = true;
    guess(c.x, c.y, c.panel === 0 ? els.panelA : els.panelB);
  } else if (event.key === 'h' || event.key === 'H') {
    useHint();
  } else if (event.key === 'r' || event.key === 'R') {
    loadScene(state.sceneIndex);
  } else if (event.key === 'n' || event.key === 'N') {
    if (state.locked && state.sceneIndex < SCENES.length - 1) loadScene(state.sceneIndex + 1);
  } else if (event.key === 'm' || event.key === 'M') {
    els.muteBtn.textContent = toggleMute() ? '🔇 Sound off' : '🔊 Sound on';
  }
}

// ---- screenshot staging ----------------------------------------------------------
// ?shot=cover|tram|observatory|final stages a deterministic mid-game state so
// the maker's screenshots show real gameplay: markers, a hint ring, counters.

function stageShot(name) {
  if (name === 'cover') {
    loadScene(0, false);
    ['lantern', 'balloon', 'awning'].forEach((id) => state.found.add(id));
    state.score = 330;
    state.streak = 3;
    state.totalElapsedMs = 47000;
    state.sceneStartedAt = performance.now();
    renderPanels();
    renderHud();
    renderTimer();
    setMessage('Found it — a balloon floated away! +120 points.', 'good');
  } else if (name === 'tram') {
    loadScene(1, false);
    state.completed.add('market');
    ['clock', 'pigeon'].forEach((id) => state.found.add(id));
    state.score = 560;
    state.hintsLeft = 2;
    state.hintId = 'poster';
    state.totalElapsedMs = 96000;
    state.sceneStartedAt = performance.now();
    renderPanels();
    renderHud();
    renderTimer();
    setMessage('Hint: look inside the glowing ring. (-40 points)', 'hint');
  } else if (name === 'observatory') {
    loadScene(2, false);
    state.completed.add('market');
    state.completed.add('tram');
    ['planet', 'telescope', 'flower', 'domewindow'].forEach((id) => state.found.add(id));
    state.score = 1180;
    state.mistakes = 1;
    state.totalElapsedMs = 174000;
    state.sceneStartedAt = performance.now();
    renderPanels();
    renderHud();
    renderTimer();
    setMessage('Found it — the planet lost its ring! +110 points.', 'good');
  } else if (name === 'final') {
    loadScene(3, false);
    state.completed = new Set(SCENES.map((s) => s.id));
    SCENES[3].diffs.forEach((d) => state.found.add(d.id));
    state.score = 2310;
    state.clicks = 30;
    state.totalElapsedMs = 246000;
    state.sceneResults = [
      { title: SCENES[0].title, seconds: 47, mistakes: 1, timeBonus: 206 },
      { title: SCENES[1].title, seconds: 63, mistakes: 2, timeBonus: 174 },
      { title: SCENES[2].title, seconds: 71, mistakes: 1, timeBonus: 158 },
      { title: SCENES[3].title, seconds: 65, mistakes: 2, timeBonus: 170 },
    ];
    state.locked = true;
    stopTimer();
    renderPanels();
    renderHud();
    renderTimer();
    showFinalOverlay();
  }
}

// ---- boot -------------------------------------------------------------------------

bindPanel(els.panelA);
bindPanel(els.panelB);
els.hintBtn.addEventListener('click', useHint);
els.restartBtn.addEventListener('click', () => loadScene(state.sceneIndex));
els.muteBtn.addEventListener('click', () => {
  els.muteBtn.textContent = toggleMute() ? '🔇 Sound off' : '🔊 Sound on';
});
els.sceneTabs.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-scene]');
  if (btn) loadScene(Number(btn.dataset.scene));
});
document.addEventListener('keydown', onKeydown);

const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);
else loadScene(0, false);

// Signal for the maker's screenshot driver: the first frame has painted.
requestAnimationFrame(() => requestAnimationFrame(() => {
  window.__shotReady = true;
}));
