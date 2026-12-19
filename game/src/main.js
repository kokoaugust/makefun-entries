// main.js — Kestrel Ridge Run: game loop, sky and particles, screen state
// (title / flying / paused / ended), overlay wiring, and the deterministic
// screenshot and self-test modes used to verify the entry.

import {
  RINGS,
  RUNWAY,
  makeRng,
  clamp,
  drawWorld,
  nextRingScreenPos,
  project,
} from './world.js';
import {
  createFlight,
  createMission,
  stepFlight,
  autopilotInput,
  distanceToTarget,
  drawAircraft,
} from './aircraft.js';
import {
  drawCompassStrip,
  drawFlightReadouts,
  drawMissionReadouts,
  drawInstrumentPanel,
  drawRadioMessage,
  drawGuideArrow,
  drawApproachHint,
  formatTime,
} from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

// ---- setup ------------------------------------------------------------------

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const view = { width: canvas.width, height: canvas.height };

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || 1) || 1;
const shotMode = params.get('shot');
const selftestMode = params.get('selftest');

const audio = createAudio();
let rng = makeRng(seed * 7919 + 13);

let mode = 'title'; // title | flying | paused | ended
let difficulty = 'breezy';
let flight = createFlight(difficulty);
let mission = createMission();
let radioMessage = '';
let radioAt = -99;
let stallBeepAt = -99;
let particles = [];
let clouds = buildCloudField(seed);
let endShown = false;

const input = createInput({
  onPauseToggle: () => togglePause(),
  onRestart: () => {
    if (mode === 'flying' || mode === 'paused' || mode === 'ended') startSortie(difficulty);
  },
  onMuteToggle: () => toggleMute(),
  onConfirm: () => {
    audio.ensureStarted();
    if (mode === 'title') startSortie(difficulty);
    else if (mode === 'ended') startSortie(difficulty);
    else if (mode === 'paused') togglePause();
  },
  canvasRect: () => canvas.getBoundingClientRect(),
});

// ---- sky, clouds, particles -------------------------------------------------

function buildCloudField(fieldSeed) {
  const cloudRng = makeRng(fieldSeed * 104729 + 7);
  const list = [];
  for (let i = 0; i < 42; i++) {
    list.push({
      x: (cloudRng() - 0.5) * 520,
      y: 78 + cloudRng() * 55,
      z: cloudRng() * 1600,
      w: 26 + cloudRng() * 46,
      drift: 0.4 + cloudRng() * 0.8,
    });
  }
  return list;
}

function drawSky(timeMs) {
  const gradient = ctx.createLinearGradient(0, 0, 0, view.height);
  gradient.addColorStop(0, '#2c2350');
  gradient.addColorStop(0.34, '#6b3a63');
  gradient.addColorStop(0.52, '#c65f4e');
  gradient.addColorStop(0.62, '#f2a65a');
  gradient.addColorStop(0.66, '#f7c873');
  gradient.addColorStop(1, '#5d4a63');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, view.width, view.height);

  // Low sun ahead-left, its glow spilling over the ridge.
  const sunX = view.width * 0.36 - flight.heading * view.width * 0.22;
  const sunY = view.height * 0.44;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 190);
  glow.addColorStop(0, 'rgba(255,226,160,0.95)');
  glow.addColorStop(0.18, 'rgba(255,190,110,0.55)');
  glow.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 21, 0, Math.PI * 2);
  ctx.fill();

  // Distant ridge silhouette behind the valley walls.
  ctx.fillStyle = 'rgba(70,48,86,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, view.height * 0.52);
  for (let sx = 0; sx <= view.width; sx += 32) {
    const ridgeY = view.height * 0.52 - 26 - 30 * Math.abs(Math.sin(sx * 0.004 + flight.z * 0.0006));
    ctx.lineTo(sx, ridgeY);
  }
  ctx.lineTo(view.width, view.height * 0.52);
  ctx.closePath();
  ctx.fill();

  // Clouds drift with parallax against the aircraft's progress. Each cloud
  // is a small cluster of overlapping puffs so the sky reads soft, not tiled.
  const camera = { x: flight.x, y: flight.y + 5, z: flight.z - 15, heading: flight.heading, pitch: flight.pitchVisual };
  for (const cloud of clouds) {
    const wrappedZ = flight.z + ((cloud.z - flight.z * cloud.drift) % 1600 + 1600) % 1600;
    const p = project(camera, view, cloud.x + flight.x * 0.4, cloud.y, wrappedZ);
    if (!p) continue;
    const w = cloud.w * p.scale * 0.55;
    if (w < 5) continue;
    ctx.fillStyle = 'rgba(255,196,164,0.34)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, w, w * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,224,196,0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x - w * 0.34, p.y - w * 0.07, w * 0.52, w * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(p.x + w * 0.3, p.y - w * 0.04, w * 0.44, w * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  void timeMs;
}

function spawnWingtipParticles(dt) {
  if (mode !== 'flying' && mode !== 'title') return;
  const rate = flight.speed > 80 ? 26 : 10;
  const count = Math.max(1, Math.round(rate * dt));
  for (let i = 0; i < count; i++) {
    for (const side of [-1, 1]) {
      particles.push({
        x: flight.x + side * 7.5 * Math.cos(flight.heading),
        y: flight.y - 0.4,
        z: flight.z - side * 7.5 * Math.sin(flight.heading) - 2,
        life: 0,
        maxLife: 1.1 + rng() * 0.5,
      });
    }
  }
  if (particles.length > 420) particles.splice(0, particles.length - 420);
}

function updateAndDrawParticles(camera, dt) {
  particles = particles.filter((p) => (p.life += dt) < p.maxLife);
  for (const p of particles) {
    const s = project(camera, view, p.x, p.y, p.z);
    if (!s) continue;
    const fade = 1 - p.life / p.maxLife;
    ctx.fillStyle = `rgba(255,246,230,${(0.2 * fade).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, clamp(s.scale * (0.4 + p.life * 1.1), 0.5, 5), 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---- rendering --------------------------------------------------------------

function render(timeMs) {
  ctx.save();
  // Turbulence shake: the whole frame trembles while a gust is active.
  if (flight.gustActive > 0 && mode === 'flying') {
    const shake = 3.2;
    ctx.translate(Math.sin(timeMs / 31) * shake, Math.cos(timeMs / 27) * shake);
  }
  drawSky(timeMs);
  const camera = drawWorld(ctx, view, flight, mission, timeMs);
  updateAndDrawParticles(camera, 0);
  drawAircraft(ctx, view, flight, timeMs);
  ctx.restore();

  if (mode !== 'title' || shotMode === 'title') {
    drawCompassStrip(ctx, view, flight);
    drawFlightReadouts(ctx, view, flight);
    drawMissionReadouts(ctx, view, flight, mission);
    drawInstrumentPanel(ctx, view, flight, mission);
    drawApproachHint(ctx, view, flight, mission);
    const targetPos = nextRingScreenPos(camera, view, mission);
    const labelText = mission.nextRing < RINGS.length ? `RING ${mission.nextRing + 1}` : 'RUNWAY';
    drawGuideArrow(ctx, view, targetPos, distanceToTarget(flight, mission), labelText);
    drawRadioMessage(ctx, view, radioMessage, flight.time - radioAt);
  }
}

// ---- game flow --------------------------------------------------------------

function setOverlay(id, visible) {
  document.getElementById(id).classList.toggle('hidden', !visible);
}

function startSortie(difficultyKey) {
  difficulty = difficultyKey;
  rng = makeRng(seed * 7919 + 13);
  flight = createFlight(difficulty);
  mission = createMission();
  particles = [];
  radioMessage = 'Kestrel, you are cleared down the valley. Ring 1 ahead.';
  radioAt = 0;
  endShown = false;
  mode = 'flying';
  setOverlay('title-screen', false);
  setOverlay('pause-screen', false);
  setOverlay('end-screen', false);
  audio.ensureStarted();
}

function togglePause() {
  if (mode === 'flying') {
    mode = 'paused';
    setOverlay('pause-screen', true);
  } else if (mode === 'paused') {
    mode = 'flying';
    setOverlay('pause-screen', false);
  }
}

function toggleMute() {
  audio.ensureStarted();
  audio.setMuted(!audio.isMuted());
  document.getElementById('mute-btn').textContent = audio.isMuted() ? 'Sound: off' : 'Sound: on';
}

function showEndScreen() {
  if (endShown) return;
  endShown = true;
  mode = 'ended';
  const won = mission.outcome === 'won';
  document.getElementById('end-title').textContent = won ? 'Home safe!' : 'Sortie lost';
  document.getElementById('end-stars').textContent = won
    ? '★'.repeat(mission.stars) + '☆'.repeat(3 - mission.stars)
    : '';
  document.getElementById('end-reason').textContent = mission.outcomeReason;
  const stats = [
    ['Score', String(mission.score)],
    ['Rings', `${mission.ringsCleared} / ${RINGS.length}`],
    ['Centre bonuses', String(mission.centerBonuses)],
    ['Time', formatTime(flight.time)],
    ['Fuel left', `${Math.round(flight.fuel)}`],
    ['Difficulty', difficulty[0].toUpperCase() + difficulty.slice(1)],
  ];
  if (won) stats.push(['Landing', mission.landingGrade === 'smooth' ? 'Smooth (+500)' : 'Rough (+200)']);
  document.getElementById('end-stats').innerHTML = stats
    .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
    .join('');
  setOverlay('end-screen', true);
  if (won) audio.playWin();
  else audio.playCrash();
}

function drainMissionEvents() {
  for (const event of mission.events) {
    radioMessage = event.text;
    radioAt = flight.time;
    if (event.type === 'ring') audio.playRing(false);
    else if (event.type === 'ring-center') audio.playRing(true);
    else if (event.type === 'ring-missed') audio.playMissed();
    else if (event.type === 'radio') audio.playRadioBlip();
  }
  mission.events.length = 0;
  if (mission.outcome) showEndScreen();
}

// ---- main loop --------------------------------------------------------------

let lastTimestamp = performance.now();

function frame(timestamp) {
  const dt = clamp((timestamp - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = timestamp;
  const timeMs = shotMode ? 4200 : timestamp;

  if (!shotMode && !selftestMode) {
    if (mode === 'flying') {
      stepFlight(flight, mission, input.read(), dt, rng);
      drainMissionEvents();
      spawnWingtipParticles(dt);
      for (const p of particles) p.life += dt;
      if (flight.stalled && flight.time - stallBeepAt > 1.1) {
        stallBeepAt = flight.time;
        audio.playStallWarning();
      }
    } else if (mode === 'title') {
      // Attract flight behind the title card: the autopilot flies the valley.
      stepFlight(flight, mission, autopilotInput(flight, mission), dt, rng);
      mission.events.length = 0;
      spawnWingtipParticles(dt);
      for (const p of particles) p.life += dt;
      if (mission.outcome || flight.z > RUNWAY.endZ + 200) {
        flight = createFlight(difficulty);
        mission = createMission();
        particles = [];
      }
    }
    audio.updateEngine(flight.throttle, flight.speed, mode === 'flying');
  }

  render(timeMs);
  requestAnimationFrame(frame);
}

// ---- deterministic screenshot scenes ----------------------------------------

function poseForShot(kind) {
  flight = createFlight('breezy');
  mission = createMission();
  particles = [];
  radioMessage = '';
  radioAt = -99;

  if (kind === 'flight' || kind === 'title') {
    // Mid-valley, banking gently toward ring 3, two rings already banked.
    flight.x = 3;
    flight.y = 44;
    flight.z = 1015;
    flight.heading = 0.07;
    flight.bank = 0.22;
    flight.speed = 112;
    flight.throttle = 0.68;
    flight.vy = -1.2;
    flight.pitchVisual = -0.08;
    flight.fuel = 84;
    flight.time = 63;
    mission.ringStates[0] = 'cleared';
    mission.ringStates[1] = 'cleared';
    mission.ringsCleared = 2;
    mission.centerBonuses = 1;
    mission.score = 250;
    mission.nextRing = 2;
    radioMessage = 'Ring 2 cleared — dead centre! +150';
    radioAt = 61.5;
  } else if (kind === 'landing') {
    // On final approach: every ring banked, runway filling the windscreen.
    flight.x = 1.5;
    flight.y = 10.5;
    flight.z = 5170;
    flight.heading = -0.01;
    flight.bank = -0.05;
    flight.speed = 76;
    flight.throttle = 0.28;
    flight.vy = -1.5;
    flight.pitchVisual = -0.14;
    flight.fuel = 41;
    flight.time = 148;
    mission.ringStates = RINGS.map(() => 'cleared');
    mission.ringsCleared = 12;
    mission.centerBonuses = 3;
    mission.score = 1350;
    mission.nextRing = 12;
    mission.phase = 'landing';
    radioMessage = 'Runway in sight — you are cleared to land.';
    radioAt = 146.5;
  } else if (kind === 'win') {
    // Parked on the strip after a three-star arrival.
    flight.x = 0;
    flight.y = 0.6;
    flight.z = 5640;
    flight.heading = 0;
    flight.bank = 0;
    flight.speed = 0;
    flight.throttle = 0;
    flight.vy = 0;
    flight.fuel = 33;
    flight.time = 171;
    mission.ringStates = RINGS.map(() => 'cleared');
    mission.ringsCleared = 12;
    mission.centerBonuses = 4;
    mission.score = 1900;
    mission.nextRing = 12;
    mission.phase = 'done';
    mission.outcome = 'won';
    mission.landingGrade = 'smooth';
    mission.stars = 3;
    mission.outcomeReason = 'A greaser of a landing at 71 knots. +500';
  }

  // A short, seeded wingtip trail so the cover shot shows motion.
  const trailRng = makeRng(seed * 31 + 5);
  for (let i = 0; i < 46; i++) {
    const back = i * 1.9;
    for (const side of [-1, 1]) {
      particles.push({
        x: flight.x + side * 7.5 - Math.sin(flight.heading) * back + (trailRng() - 0.5) * 0.8,
        y: flight.y - 0.4 + back * 0.012,
        z: flight.z - Math.cos(flight.heading) * back,
        life: back / 95,
        maxLife: 1.4,
      });
    }
  }

  if (kind === 'title') {
    mode = 'title';
    setOverlay('title-screen', true);
  } else if (kind === 'win') {
    mode = 'ended';
    setOverlay('title-screen', false);
    showEndScreen();
  } else {
    mode = 'flying';
    setOverlay('title-screen', false);
  }
}

// ---- self-tests (headless verification) -------------------------------------

// Runs a whole sortie synchronously through the real stepFlight and writes
// the result into the DOM so a headless browser dump can assert on it.
function runSelftest(kind) {
  flight = createFlight('calm');
  mission = createMission();
  const testRng = makeRng(4242);
  const dt = 1 / 60;
  let steps = 0;
  if (kind === 'fuel') flight.fuel = 1.2;
  if (kind === 'fastland') {
    mission.phase = 'landing';
    mission.nextRing = RINGS.length;
    flight.z = 5280;
    flight.y = 9;
    flight.speed = 132;
    flight.throttle = 0.9;
  }
  while (!mission.outcome && steps < 60 * 420) {
    let controls;
    if (kind === 'crash') controls = { pitch: -1, roll: 0, throttleDelta: 0, airbrake: false };
    else if (kind === 'fastland') controls = { pitch: -0.45, roll: 0, throttleDelta: 1, airbrake: false };
    else controls = autopilotInput(flight, mission);
    stepFlight(flight, mission, controls, dt, testRng);
    mission.events.length = 0;
    steps++;
  }
  mode = 'ended';
  setOverlay('title-screen', false);
  showEndScreen();
  const result = {
    selftest: kind,
    outcome: mission.outcome,
    reason: mission.outcomeReason,
    score: mission.score,
    ringsCleared: mission.ringsCleared,
    centerBonuses: mission.centerBonuses,
    landingGrade: mission.landingGrade,
    stars: mission.stars,
    steps,
    simSeconds: Math.round(flight.time),
  };
  const node = document.createElement('pre');
  node.id = 'selftest-result';
  node.textContent = JSON.stringify(result);
  document.body.appendChild(node);
  document.title = `selftest-${kind}-${mission.outcome}`;
}

// ---- wiring -----------------------------------------------------------------

document.querySelectorAll('.difficulty-btn').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('.difficulty-btn').forEach((b) => b.classList.remove('selected'));
    button.classList.add('selected');
    difficulty = button.dataset.difficulty;
  });
});
document.getElementById('start-btn').addEventListener('click', () => startSortie(difficulty));
document.getElementById('resume-btn').addEventListener('click', () => togglePause());
document.getElementById('again-btn').addEventListener('click', () => startSortie(difficulty));
document.getElementById('pause-btn').addEventListener('click', () => togglePause());
document.getElementById('mute-btn').addEventListener('click', () => toggleMute());
window.addEventListener('pointerdown', () => audio.ensureStarted(), { once: true });
window.addEventListener('keydown', () => audio.ensureStarted(), { once: true });

input.bindTouchButton(document.getElementById('touch-left'), (t, on) => { t.roll = on ? -1 : 0; });
input.bindTouchButton(document.getElementById('touch-right'), (t, on) => { t.roll = on ? 1 : 0; });
input.bindTouchButton(document.getElementById('touch-up'), (t, on) => { t.pitch = on ? 1 : 0; });
input.bindTouchButton(document.getElementById('touch-down'), (t, on) => { t.pitch = on ? -1 : 0; });
input.bindTouchButton(document.getElementById('touch-brake'), (t, on) => { t.airbrake = on; });
input.bindTouchButton(document.getElementById('touch-throttle'), (t, on) => { t.throttleDelta = on ? 1 : 0; });

// A small inspection handle for automated browser tests.
window.__kestrel = {
  state: () => ({
    mode,
    outcome: mission.outcome,
    reason: mission.outcomeReason,
    score: mission.score,
    ringsCleared: mission.ringsCleared,
    phase: mission.phase,
    speed: Math.round(flight.speed),
    fuel: Math.round(flight.fuel),
    z: Math.round(flight.z),
    titleVisible: !document.getElementById('title-screen').classList.contains('hidden'),
    pauseVisible: !document.getElementById('pause-screen').classList.contains('hidden'),
    endVisible: !document.getElementById('end-screen').classList.contains('hidden'),
  }),
  start: () => startSortie(difficulty),
};

if (shotMode) poseForShot(shotMode);
else if (selftestMode) runSelftest(selftestMode);
requestAnimationFrame(frame);
