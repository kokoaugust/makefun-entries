// main.js — Aurora Mail Run: canvas loop, screens, particles and the
// deterministic shot/self-test modes. All flight rules live in sim.js.

import { createGame, stepGame, objectiveFor, effectiveGroundFt, DIFFICULTIES } from './sim.js';
import { paintNightSky, paintTerrain, projectPoint, ROUTE } from './terrain.js';
import { drawMailPlane, drawFallingParcel, simulateParcelDrop } from './plane.js';
import { drawHud, drawInstrumentPanel, drawTargetBeacon, formatClock } from './instruments.js';
import { createControls, attachControls, readFlightInput, consumePress } from './controls.js';
import { createSound, startSound, updateEngineSound, radioChirp, toggleMute } from './sound.js';
import { autopilotInput } from './autopilot.js';
import { starRating } from './missions.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280;
const H = 720;
canvas.width = W;
canvas.height = H;

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const selftestMode = params.get('selftest');

const controls = createControls();
const sound = createSound();
let difficultyIndex = 0;
let screen = 'title'; // title | flying | paused | ended
let game = createGame(0);
let demoPilot = false;
let particles = [];
let lastTime = performance.now();
let titleTime = 0;

attachControls(controls, canvas, () => startSound(sound));
document.getElementById('start-btn')?.addEventListener('click', () => beginSortie());
for (const btn of document.querySelectorAll('[data-difficulty]')) {
  btn.addEventListener('click', () => {
    difficultyIndex = Number(btn.getAttribute('data-difficulty'));
    beginSortie();
  });
}
document.getElementById('restart-btn')?.addEventListener('click', () => beginSortie());

function beginSortie() {
  game = createGame(difficultyIndex);
  particles = [];
  demoPilot = false;
  screen = 'flying';
  document.getElementById('overlay')?.classList.add('hidden');
  startSound(sound);
}

function endSortie() {
  screen = 'ended';
  const overlay = document.getElementById('overlay');
  if (overlay) {
    overlay.classList.remove('hidden');
    const won = game.state === 'won';
    document.getElementById('overlay-title').textContent = won ? 'Route Complete!' : 'Sortie Lost';
    const stars = won ? '★'.repeat(game.stars) + '☆'.repeat(3 - game.stars) : '';
    document.getElementById('overlay-text').textContent = won
      ? `${stars} Score ${game.missions.score} · ${game.missions.deliveries}/5 parcels · ${game.missions.photosTaken}/3 photos · ${formatClock(game.elapsedSec)}`
      : `${game.loseReason} Score ${game.missions.score} · ${game.missions.deliveries}/5 parcels · ${game.missions.photosTaken}/3 photos.`;
  }
}

function makeView() {
  const plane = game.plane;
  const shakeX = game.shake > 0 ? (Math.random() - 0.5) * 7 * game.shake : 0;
  const shakeY = game.shake > 0 ? (Math.random() - 0.5) * 5 * game.shake : 0;
  const view = {
    w: W,
    h: H,
    focal: 620,
    planeX: plane.x,
    planeZ: plane.z,
    planeAltFt: plane.altitudeFt,
    headingDeg: plane.headingDeg,
    pitchPx: plane.pitchDeg * 2.2 + shakeY,
    timeSec: game.elapsedSec,
  };
  view.project = (x, z, alt) => {
    const p = projectPoint(view, x, z, alt);
    if (p) p.x += shakeX;
    return p;
  };
  return view;
}

function spawnExhaust(dt) {
  const plane = game.plane;
  if (!plane.engineOn) return;
  for (let i = 0; i < 2; i++) {
    particles.push({
      x: W / 2 + (Math.random() - 0.5) * 90,
      y: H * 0.66 + Math.random() * 8,
      vx: (Math.random() - 0.5) * 22,
      vy: 46 + Math.random() * 30,
      life: 0.9,
      size: 2.5 + Math.random() * 3,
    });
  }
  for (let i = 0; i < 2; i++) {
    particles.push({
      x: Math.random() * W,
      y: Math.random() * H * 0.7,
      vx: -30 - Math.random() * 40,
      vy: 26 + Math.random() * 26,
      life: 1.4,
      size: 1.4,
      snow: true,
    });
  }
  particles = particles.filter((p) => (p.life -= dt) > 0);
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; }
}

function drawParticles() {
  for (const p of particles) {
    ctx.fillStyle = p.snow ? 'rgba(240,248,255,0.75)' : 'rgba(190,210,235,0.30)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWorld() {
  const view = makeView();
  paintNightSky(ctx, W, H, game.elapsedSec + titleTime);
  paintTerrain(ctx, view);

  const objective = objectiveFor(game);
  const target = objective.kind === 'land'
    ? { x: ROUTE.runway.x, z: ROUTE.runway.zStart + 200 }
    : objective.target;
  drawTargetBeacon(ctx, view, target, objective.kind === 'photo' ? 'rgba(120,220,255,0.55)' : 'rgba(255,209,102,0.55)');

  // Delivered posts keep a small green lamp; open posts glow amber.
  for (const station of ROUTE.dropStations) {
    const p = view.project(station.x, station.z, 30);
    if (!p) continue;
    ctx.fillStyle = game.missions.dropResults[station.id] ? '#7bf1a8' : '#ffd166';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(2, 3.4 * p.scale), 0, Math.PI * 2);
    ctx.fill();
  }
  // Drop predictor: where a parcel released right now would land, so
  // the pilot can lead the station against speed and wind.
  if (objective.kind === 'drop' && game.missions.parcelsLeft > 0) {
    const predicted = simulateParcelDrop(game.plane, game.windEastKt, effectiveGroundFt);
    const p = view.project(predicted.x, predicted.z, predicted.altitudeFt + 4);
    if (p) {
      const dist = Math.hypot(predicted.x - objective.target.x, predicted.z - objective.target.z);
      ctx.strokeStyle = dist <= 28 ? '#7bf1a8' : dist <= 75 ? '#ffd166' : 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2.4;
      const r = Math.max(5, 10 * p.scale);
      ctx.beginPath();
      ctx.moveTo(p.x - r, p.y - r * 0.5);
      ctx.lineTo(p.x + r, p.y + r * 0.5);
      ctx.moveTo(p.x + r, p.y - r * 0.5);
      ctx.lineTo(p.x - r, p.y + r * 0.5);
      ctx.stroke();
    }
  }
  for (const parcel of game.missions.activeParcels) {
    const p = view.project(parcel.x, parcel.z, parcel.altitudeFt);
    if (p) drawFallingParcel(ctx, p.x, p.y, Math.min(2.6, p.scale * 0.9), Math.sin(game.elapsedSec * 3));
  }
  for (const parcel of game.missions.landedParcels) {
    const p = view.project(parcel.x, parcel.z, parcel.altitudeFt + 8);
    if (p) drawFallingParcel(ctx, p.x, p.y, Math.min(2.6, p.scale * 0.9), 0);
  }

  drawParticles();
  drawMailPlane(ctx, W / 2, H * 0.64, game.plane, game.elapsedSec);
  drawHud(ctx, W, {
    plane: game.plane,
    missions: game.missions,
    objective,
    elapsedSec: game.elapsedSec,
    windEastKt: game.windEastKt,
    difficulty: game.difficulty,
  });
  drawInstrumentPanel(ctx, W, H, game.plane, game.radio);
  if (demoPilot) {
    ctx.fillStyle = '#7bf1a8';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('DEMO PILOT (G to take over)', W - 240, 116);
  }
}

function drawTitle() {
  titleTime += 0.016;
  const view = makeView();
  paintNightSky(ctx, W, H, titleTime);
  paintTerrain(ctx, view);
  drawMailPlane(ctx, W / 2, H * 0.6, game.plane, titleTime);
  ctx.fillStyle = 'rgba(5,12,28,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '800 64px system-ui, sans-serif';
  ctx.fillText('AURORA MAIL RUN', W / 2, 150);
  ctx.fillStyle = '#eaf6ff';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText('Fly the night post route under the aurora: drop 5 parcels, photograph 3 landmarks, land on the ice.', W / 2, 192);
  ctx.font = '500 16px system-ui, sans-serif';
  ctx.fillStyle = '#bcd8f5';
  const lines = [
    'Arrows / WASD — pitch and bank · Shift/Ctrl — throttle · B — airbrake',
    'Space — drop parcel (lead the target: parcels drift with the wind)',
    'F — photograph a landmark when low and steady · P pause · R restart · M mute · G demo pilot',
    'Deliveries refuel you. Ice crystals in low cloud scour the hull. The runway refuels and patches you.',
    '',
    'Press 1 Calm · 2 Breezy · 3 Blizzard — or Enter to fly Calm',
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, 250 + i * 30));
  ctx.textAlign = 'left';
  drawHud(ctx, W, {
    plane: game.plane, missions: game.missions, objective: objectiveFor(game),
    elapsedSec: 0, windEastKt: game.windEastKt, difficulty: game.difficulty,
  });
}

function drawPaused() {
  drawWorld();
  ctx.fillStyle = 'rgba(5,12,28,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2f8ff';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText('PAUSED', W / 2, H / 2);
  ctx.font = '500 16px system-ui, sans-serif';
  ctx.fillText('P to resume · R to restart', W / 2, H / 2 + 36);
  ctx.textAlign = 'left';
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (shotMode) { drawShotFrame(); requestAnimationFrame(frame); return; }

  if (screen === 'title') {
    if (consumePress(controls, 'Digit1')) { difficultyIndex = 0; beginSortie(); }
    else if (consumePress(controls, 'Digit2')) { difficultyIndex = 1; beginSortie(); }
    else if (consumePress(controls, 'Digit3')) { difficultyIndex = 2; beginSortie(); }
    else if (consumePress(controls, 'Enter') || consumePress(controls, 'Space')) beginSortie();
    else drawTitle();
  } else if (screen === 'flying') {
    if (consumePress(controls, 'KeyP')) screen = 'paused';
    else if (consumePress(controls, 'KeyR')) beginSortie();
    else if (consumePress(controls, 'KeyM')) radioChirp(sound, toggleMute(sound) ? 'bad' : 'good');
    else {
      if (consumePress(controls, 'KeyG')) demoPilot = !demoPilot;
      const input = demoPilot ? autopilotInput(game) : readFlightInput(controls);
      if (!demoPilot) {
        input.drop = consumePress(controls, 'Space');
        input.photo = consumePress(controls, 'KeyF');
      }
      stepGame(game, input, dt);
      spawnExhaust(dt);
      for (const event of game.events) radioChirp(sound, event);
      updateEngineSound(sound, game.plane);
      drawWorld();
      if (game.state !== 'flying') endSortie();
    }
  } else if (screen === 'paused') {
    if (consumePress(controls, 'KeyP')) screen = 'flying';
    else if (consumePress(controls, 'KeyR')) beginSortie();
    else drawPaused();
  } else if (screen === 'ended') {
    drawWorld();
    if (consumePress(controls, 'KeyR') || consumePress(controls, 'Enter')) beginSortie();
  }
  requestAnimationFrame(frame);
}

// ---- deterministic screenshots -------------------------------------------

function setupShot(name) {
  game = createGame(0);
  screen = 'flying';
  game.elapsedSec = 42;
  const plane = game.plane;
  if (name === 'flight') {
    plane.x = -40; plane.z = 1050; plane.altitudeFt = 900; plane.speedKt = 124; plane.headingDeg = 4; plane.bankDeg = -7;
    game.radio = 'Aurora Tower: Kittiwake Post ahead — lead your drop.';
  } else if (name === 'drop') {
    plane.x = -105; plane.z = 1480; plane.altitudeFt = 640; plane.speedKt = 108; plane.headingDeg = 1;
    game.missions.activeParcels.push({ x: -112, z: 1715, altitudeFt: 390, vxMs: 2, vzMs: 52, vyFps: -88, landed: false });
    game.radio = 'Parcel away — drifting onto Kittiwake Post.';
  } else if (name === 'land') {
    plane.x = 10; plane.z = 11980; plane.altitudeFt = 185; plane.speedKt = 72; plane.headingDeg = 2; plane.throttle = 0.24;
    game.missions.deliveries = 5;
    game.missions.photosTaken = 3;
    game.missions.score = 1980;
    game.missions.dropResults = { 'post-1': 'bullseye', 'post-2': 'delivered', 'post-3': 'bullseye', 'post-4': 'delivered', 'post-5': 'bullseye' };
    game.missions.photoResults = { 'photo-1': 'sharp', 'photo-2': 'sharp', 'photo-3': 'blurred' };
    game.radio = 'Aurora Tower: ice strip in sight, wind calm.';
  }
}

function drawShotFrame() {
  if (shotMode === 'title') { drawTitle(); window.__shotReady = true; return; }
  drawWorld();
  window.__shotReady = true;
}

// Read-only state hook for the browser self-tests.
window.__auroraState = () => ({
  screen,
  state: game.state,
  score: game.missions.score,
  deliveries: game.missions.deliveries,
  photos: game.missions.photosTaken,
  z: Math.round(game.plane.z),
  speedKt: Math.round(game.plane.speedKt),
  muted: sound.muted,
});

// ---- self-tests (also used by the Node suite through sim.js) --------------

function runSelftest(mode) {
  game = createGame(0);
  screen = 'flying';
  const dt = 0.05;
  let steps = 0;
  if (mode === 'crash') {
    while (game.state === 'flying' && steps++ < 4000) {
      stepGame(game, { pitch: -1, roll: 0, throttleDelta: 0, airbrake: false }, dt);
    }
  } else if (mode === 'fuel') {
    game.plane.fuel = 0.4;
    while (game.state === 'flying' && steps++ < 6000) {
      stepGame(game, { pitch: -0.4, roll: 0, throttleDelta: 0, airbrake: false }, dt);
    }
  } else if (mode === 'fastland') {
    game.plane.z = 11800; game.plane.altitudeFt = 130; game.plane.speedKt = 150;
    while (game.state === 'flying' && steps++ < 4000) {
      stepGame(game, { pitch: -0.7, roll: 0, throttleDelta: 0, airbrake: false }, dt);
    }
  } else {
    while (game.state === 'flying' && steps++ < 30000) {
      stepGame(game, autopilotInput(game), dt);
    }
  }
  const result = {
    mode,
    state: game.state,
    score: game.missions.score,
    deliveries: game.missions.deliveries,
    photos: game.missions.photosTaken,
    reason: game.loseReason,
    stars: starRating(game.missions.score, game.state === 'won'),
    steps,
  };
  window.__selftestResult = result;
  document.title = `selftest:${mode}:${result.state}:${result.score}`;
  drawWorld();
}

if (shotMode || selftestMode) document.getElementById('overlay')?.classList.add('hidden');
if (shotMode) setupShot(shotMode);
if (selftestMode) runSelftest(selftestMode);
requestAnimationFrame(frame);
