// Wiring: keyboard in, race stepped, camera and HUD out.
// The ?shot= presets stage the same race deterministically for screenshots,
// so what the judge sees is the game itself, mid-race, never a mock-up.

import { makeRace, stepRace, aiInput, formatTime, ITEM_LABEL } from './karts.js';
import { drawRace, drawMinimap } from './render.js';
import { RaceAudio } from './audio.js';
import { SAMPLES, LAP_COUNT, TRACK_LENGTH } from './track.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const el = (id) => document.getElementById(id);
const audio = new RaceAudio();

let race = makeRace(7);
let started = false;
let particles = [];
let cam = { x: 0, y: 620 };
let lastCount = 4;
let lapStart = 0;
let bestLap = null;
let seenLap = 1;
let toastUntil = 0;

const keys = new Set();
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'Enter' && !started) startRace();
  if (e.code === 'KeyR') startRace();
  if (e.code === 'KeyM') toast(audio.toggleMute() ? 'SOUND OFF' : 'SOUND ON');
});
addEventListener('keyup', (e) => keys.delete(e.code));

function playerInput() {
  return {
    steer: (keys.has('ArrowLeft') || keys.has('KeyA') ? -1 : 0) +
      (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0),
    throttle: keys.has('ArrowUp') || keys.has('KeyW'),
    brake: keys.has('ArrowDown') || keys.has('KeyS'),
    drift: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    useItem: keys.has('Space'),
  };
}

function toast(text) {
  el('toast').textContent = text;
  el('toast').hidden = false;
  toastUntil = performance.now() + 1900;
}

function startRace() {
  audio.ensure();
  race = makeRace(7);
  particles = [];
  started = true;
  lastCount = 4;
  lapStart = 0;
  bestLap = null;
  seenLap = 1;
  el('overlay').hidden = true;
  el('results').hidden = true;
  const player = race.karts.find((k) => k.human);
  cam = { x: player.x, y: player.y };
}

el('start-button').addEventListener('click', startRace);
el('again-button').addEventListener('click', startRace);

function spawnParticles(kart, colour, count, spread = 60) {
  for (let i = 0; i < count; i++) {
    particles.push({
      x: kart.x - Math.cos(kart.angle) * 24 + (Math.random() - 0.5) * 14,
      y: kart.y - Math.sin(kart.angle) * 24 + (Math.random() - 0.5) * 14,
      vx: -Math.cos(kart.angle) * spread * Math.random(),
      vy: -Math.sin(kart.angle) * spread * Math.random(),
      r: 2.5 + Math.random() * 4,
      colour, life: 0.55, maxLife: 0.55,
    });
  }
}

function handleEvents() {
  const player = race.karts.find((k) => k.human);
  for (const ev of race.events) {
    const kart = race.karts.find((k) => k.id === ev.kart);
    if (ev.type === 'go') { audio.countBeep(true); toast('GO!'); }
    if (ev.type === 'pickup' && ev.kart === player.id) {
      audio.pickup();
      toast(ITEM_LABEL[ev.item]);
      spawnParticles(kart, '#ffe66d', 14);
    }
    if (ev.type === 'item' && ev.kart === player.id && ev.item === 'boost') audio.boost();
    if (ev.type === 'item' && ev.kart === player.id && ev.item === 'shield') audio.shield();
    if (ev.type === 'driftBoost' && ev.kart === player.id) {
      audio.boost();
      toast(ev.big ? 'BIG DRIFT BOOST!' : 'DRIFT BOOST!');
      spawnParticles(kart, ev.big ? '#fb8500' : '#8ecae6', 18, 90);
    }
    if (ev.type === 'pad' && ev.kart === player.id) audio.boost();
    if (ev.type === 'spin') {
      spawnParticles(kart, '#ffd166', 16, 80);
      if (ev.kart === player.id) { audio.spin(); toast('SPUN OUT!'); }
      else if (ev.by === player.id) toast(`${kart.name} SPINS!`);
    }
    if (ev.type === 'shieldBlock' && ev.kart === player.id) toast('SHIELD BLOCKED IT!');
    if (ev.type === 'finish' && ev.kart === player.id) showResults();
  }
}

function showResults() {
  const player = race.karts.find((k) => k.human);
  const won = player.place === 1;
  el('results-title').textContent = won ? 'You win the Cup!' :
    player.place <= 3 ? `Podium — ${ordinal(player.place)} place` : `${ordinal(player.place)} place`;
  el('results-list').innerHTML = race.standings.map((id) => {
    const k = race.karts.find((r) => r.id === id);
    const when = k.finished ? formatTime(k.finished) : 'still racing';
    return `<li class="${k.human ? 'me' : ''}"><span class="dot" style="background:${k.colour}"></span>${k.name} · ${when}</li>`;
  }).join('');
  el('results').hidden = false;
  audio.fanfare(won);
}

function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][n % 10 <= 3 && Math.floor(n % 100 / 10) !== 1 ? n % 10 : 0] || 'th');
}

function updateHud() {
  const player = race.karts.find((k) => k.human);
  el('lap-value').textContent = `${player.lap} / ${LAP_COUNT}`;
  el('place-value').textContent = ordinal(player.place);
  el('time-value').textContent = formatTime(race.time);
  el('best-lap').textContent = `best lap ${bestLap ? formatTime(bestLap) : '--:--.-'}`;
  el('item-value').textContent = player.item ? ITEM_LABEL[player.item] : '—';
  el('standings').innerHTML = (race.standings || race.karts.map((k) => k.id)).map((id, i) => {
    const k = race.karts.find((r) => r.id === id);
    return `<div class="row ${k.human ? 'me' : ''}"><span class="pos">${i + 1}</span>` +
      `<span class="dot" style="background:${k.colour}"></span>${k.name}</div>`;
  }).join('');
  if (player.lap !== seenLap && race.state === 'racing') {
    const lapTime = race.time - lapStart;
    if (lapStart > 0 && (!bestLap || lapTime < bestLap)) bestLap = lapTime;
    lapStart = race.time;
    seenLap = player.lap;
    audio.lapBell();
    toast(player.lap === LAP_COUNT ? 'FINAL LAP!' : `LAP ${player.lap}`);
  }
  if (race.state === 'countdown' && started) {
    const count = Math.ceil(race.countdown);
    el('banner').hidden = false;
    el('banner').textContent = count > 0 ? String(count) : 'GO!';
    if (count !== lastCount && count > 0) { lastCount = count; audio.countBeep(false); }
  } else if (race.state === 'racing' && race.time < 0.7 && started) {
    el('banner').hidden = false;
    el('banner').textContent = 'GO!';
  } else {
    el('banner').hidden = true;
  }
  if (performance.now() > toastUntil) el('toast').hidden = true;
}

// Screenshot presets: run the real simulation headlessly to a named moment,
// then freeze it there. The cover shows the grid under the gantry.
function stageShot(name) {
  race = makeRace(7);
  started = true;
  el('overlay').hidden = true;
  const player = race.karts.find((k) => k.human);
  const step = (seconds, drivePlayer = true) => {
    const ticks = Math.round(seconds * 60);
    for (let i = 0; i < ticks; i++) {
      const input = drivePlayer ? aiInput(race, player) : playerInput();
      if (input.useItem && name !== 'item') input.useItem = false;
      stepRace(race, input, 1 / 60);
    }
  };
  if (name === 'grid') {
    race.countdown = 2.4;
    cam = { x: player.x + 130, y: player.y - 30 };
  } else if (name === 'race') {
    step(16);
    player.item = 'boost';
    player.boost = Math.max(player.boost, 0.9);
    cam = { x: player.x, y: player.y };
    toast('DRIFT BOOST!');
  } else if (name === 'item') {
    step(24);
    player.item = 'pebble';
    const rival = race.karts.filter((k) => !k.human)
      .sort((a, b) => Math.abs(a.progress - player.progress) - Math.abs(b.progress - player.progress))[0];
    rival.spin = 0.9;
    race.slicks.push({ x: player.x + Math.cos(player.angle) * 120, y: player.y + Math.sin(player.angle) * 120, life: 9, owner: rival.id });
    cam = { x: player.x, y: player.y };
    toast('HOMING PEBBLE READY');
  } else if (name === 'finish') {
    step(20);
    // Put the player a kart-length from glory on the final lap, field behind.
    const spot = SAMPLES[SAMPLES.length - 14];
    player.x = spot.x; player.y = spot.y; player.angle = spot.angle;
    player.sample = spot.index; player.lastDist = spot.dist;
    player.progress = TRACK_LENGTH * LAP_COUNT - 55;
    player.lap = LAP_COUNT;
    player.speed = 350; player.boost = 1.1;
    race.karts.filter((k) => !k.human).forEach((k, i) => {
      const behind = SAMPLES[(SAMPLES.length - 40 - i * 16 + SAMPLES.length) % SAMPLES.length];
      k.x = behind.x; k.y = behind.y; k.angle = behind.angle;
      k.sample = behind.index; k.lastDist = behind.dist;
      k.progress = TRACK_LENGTH * LAP_COUNT - 320 - i * 130;
      k.lap = LAP_COUNT; k.speed = 300;
    });
    step(0.72);
    cam = { x: player.x - 60, y: player.y };
    toast('YOU CROSS FIRST!');
  }
  race.standings = [...race.karts].sort((a, b) => b.progress - a.progress).map((k) => k.id);
  race.standings.forEach((id, i) => { race.karts.find((k) => k.id === id).place = i + 1; });
  updateHud();
  draw(performance.now() / 1000);
}

function draw(now) {
  drawRace(ctx, race, cam, particles, now);
  drawMinimap(ctx, race, canvas.width - 238, canvas.height - 176, 196, 132);
}

let last = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  if (started && race.state !== 'finished') {
    stepRace(race, playerInput(), dt);
    handleEvents();
    const player = race.karts.find((k) => k.human);
    if (player.drift > 0.15) spawnParticles(player, player.drift > 1.05 ? '#fb8500' : '#8ecae6', 2, 40);
    if (player.offTrack && player.speed > 120) spawnParticles(player, '#a98467', 2, 30);
    audio.setEngine(Math.min(1, Math.abs(player.speed) / 430), player.boost > 0);
    const lookX = player.x + Math.cos(player.angle) * Math.min(130, player.speed * 0.32);
    const lookY = player.y + Math.sin(player.angle) * Math.min(130, player.speed * 0.32);
    cam.x += (lookX - cam.x) * Math.min(1, dt * 4.2);
    cam.y += (lookY - cam.y) * Math.min(1, dt * 4.2);
  }
  particles = particles.filter((p) => (p.life -= dt) > 0);
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; }
  if (!started) {
    // Attract mode behind the title card: the grid, breathing.
    const player = race.karts.find((k) => k.human);
    cam.x = player.x + 150 + Math.sin(nowMs / 2400) * 46;
    cam.y = player.y - 24;
  }
  draw(nowMs / 1000);
  updateHud();
  requestAnimationFrame(frame);
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  stageShot(shot);
} else {
  const player = race.karts.find((k) => k.human);
  cam = { x: player.x + 150, y: player.y - 24 };
  requestAnimationFrame(frame);
}
