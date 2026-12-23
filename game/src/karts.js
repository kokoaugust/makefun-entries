// Kart physics, the seven rivals, and the items that let a race turn around.
// Pure logic with no canvas in it: the tests drive whole races through here.

import { SAMPLES, TRACK_WIDTH, TRACK_LENGTH, LAP_COUNT, nearestSample, sampleAhead, onShortcut, ITEM_BOX_SPOTS, BOOST_PADS } from './track.js';

export const RACERS = [
  { name: 'YOU', colour: '#f5b301', trim: '#26324a', skill: 1.0, human: true },
  { name: 'MIRA', colour: '#e5484d', trim: '#ffffff', skill: 0.945 },
  { name: 'TOMO', colour: '#3e8ef7', trim: '#10233f', skill: 0.93 },
  { name: 'PIP', colour: '#46a758', trim: '#eaffea', skill: 0.918 },
  { name: 'SABLE', colour: '#8e4ec6', trim: '#f3e8ff', skill: 0.905 },
  { name: 'JUNO', colour: '#f76b15', trim: '#2b1503', skill: 0.892 },
  { name: 'WREN', colour: '#12a594', trim: '#e6fffa', skill: 0.878 },
  { name: 'OTTO', colour: '#697177', trim: '#f1f3f5', skill: 0.862 },
];

const ITEMS = ['boost', 'slick', 'pebble', 'shield'];
export const ITEM_LABEL = { boost: 'EMBER BOOST', slick: 'TAR SLICK', pebble: 'HOMING PEBBLE', shield: 'SHELL SHIELD' };

export function makeRace(seed = 7) {
  let rngState = seed >>> 0 || 1;
  const rng = () => { // mulberry32: same seed, same race, every screenshot
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const karts = RACERS.map((r, i) => {
    // Two-by-two grid behind the line, player last: the comeback is the game.
    const row = Math.floor(i / 2), col = i % 2;
    const back = SAMPLES[(SAMPLES.length - 6 - row * 7) % SAMPLES.length];
    const px = Math.cos(back.angle + Math.PI / 2), py = Math.sin(back.angle + Math.PI / 2);
    const off = col === 0 ? -34 : 34;
    return {
      ...r, id: i,
      x: back.x + px * off, y: back.y + py * off, angle: back.angle,
      vx: 0, vy: 0, speed: 0, sample: back.index,
      progress: -60 - row * 46, lap: 1, finished: 0, place: i + 1,
      item: null, boost: 0, spin: 0, shield: 0, immune: 0, drift: 0, driftDir: 0,
      offTrack: false, wobble: rng() * Math.PI * 2, itemTimer: 2 + rng() * 3,
    };
  });
  // Player starts at the back of the grid on purpose.
  const order = [1, 2, 3, 4, 5, 6, 7, 0];
  const grid = order.map((id, slot) => ({ ...karts[id], gridSlot: slot }));
  const placed = grid.map((k, slot) => {
    const row = Math.floor(slot / 2), col = slot % 2;
    const back = SAMPLES[(SAMPLES.length - 6 - row * 7) % SAMPLES.length];
    const px = Math.cos(back.angle + Math.PI / 2), py = Math.sin(back.angle + Math.PI / 2);
    const off = col === 0 ? -34 : 34;
    return { ...k, x: back.x + px * off, y: back.y + py * off, angle: back.angle, sample: back.index, progress: -60 - row * 46, place: slot + 1 };
  });
  return {
    karts: placed, rng, time: 0, countdown: 3.999, state: 'countdown',
    boxes: ITEM_BOX_SPOTS.map((b) => ({ ...b })),
    slicks: [], pebbles: [], events: [], winner: null,
  };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// What the driver wants this tick: steer -1..1, throttle, brake, drift, item.
export function aiInput(race, kart) {
  const look = 90 + kart.speed * 0.55;
  const target = sampleAhead(kart.sample, look);
  // Each rival holds its own line offset and weaves a little, so the field
  // spreads instead of running nose-to-tail on one rail.
  const px = Math.cos(target.angle + Math.PI / 2), py = Math.sin(target.angle + Math.PI / 2);
  const lineOff = Math.sin(kart.wobble + race.time * 0.35) * 30;
  const want = Math.atan2(target.y + py * lineOff - kart.y, target.x + px * lineOff - kart.x);
  const diff = wrapAngle(want - kart.angle);
  const bend = Math.abs(wrapAngle(sampleAhead(kart.sample, 240).angle - target.angle));
  const useItem = kart.item && race.time > kart.itemTimer &&
    (kart.item !== 'pebble' || kart.place > 1);
  return {
    steer: Math.max(-1, Math.min(1, diff * 2.4)),
    throttle: !(bend > 0.7 && kart.speed > 255 * kart.skill),
    brake: bend > 0.95 && kart.speed > 265 * kart.skill,
    drift: Math.abs(diff) > 0.5 && kart.speed > 205,
    useItem,
  };
}

export function stepKart(race, kart, input, dt) {
  const near = nearestSample(kart.x, kart.y, kart.sample);
  kart.sample = near.index;
  kart.offTrack = near.dist > TRACK_WIDTH / 2 && !onShortcut(kart.x, kart.y);
  const onGravel = onShortcut(kart.x, kart.y) && near.dist > TRACK_WIDTH / 2;

  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.angle += dt * 9;
    kart.speed = Math.max(0, kart.speed - 420 * dt);
  } else if (race.state === 'racing' || race.state === 'finished' || kart.finished) {
    const topSpeed = (kart.human ? 330 : 330 * kart.skill) *
      (kart.boost > 0 ? 1.38 : 1) * (kart.offTrack ? (onGravel ? 0.62 : 0.45) : 1);
    if (input.throttle) kart.speed += (kart.boost > 0 ? 310 : 200) * dt;
    if (input.brake) kart.speed -= 380 * dt;
    kart.speed -= kart.speed * (input.throttle ? 0.22 : 0.85) * dt;
    kart.speed = Math.max(input.brake ? -70 : 0, Math.min(topSpeed, kart.speed));

    const grip = kart.offTrack ? 0.72 : 1;
    const turnRate = 2.35 * grip * Math.min(1, Math.abs(kart.speed) / 150 + 0.25);
    // Drift: hold it through a bend, release for the boost you banked.
    if (input.drift && Math.abs(input.steer) > 0.25 && kart.speed > 210) {
      if (kart.drift === 0) kart.driftDir = Math.sign(input.steer);
      kart.drift = Math.min(1.6, kart.drift + dt);
      kart.angle += kart.driftDir * turnRate * 1.28 * dt;
    } else {
      if (kart.drift > 0.45) {
        kart.boost = Math.max(kart.boost, kart.drift > 1.05 ? 1.15 : 0.6);
        race.events.push({ type: 'driftBoost', kart: kart.id, big: kart.drift > 1.05 });
      }
      kart.drift = 0;
      kart.angle += input.steer * turnRate * dt * (kart.speed < 0 ? -1 : 1);
    }
  }
  kart.boost = Math.max(0, kart.boost - dt);
  kart.shield = Math.max(0, kart.shield - dt);
  kart.immune = Math.max(0, kart.immune - dt);

  // Velocity chases the nose; the lag is the slide you feel in a drift.
  const slide = kart.drift > 0 ? 2.6 : 7.5;
  kart.vx += (Math.cos(kart.angle) * kart.speed - kart.vx) * Math.min(1, slide * dt);
  kart.vy += (Math.sin(kart.angle) * kart.speed - kart.vy) * Math.min(1, slide * dt);
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;

  for (const pad of BOOST_PADS) {
    if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 46 && kart.boost < 0.5) {
      kart.boost = 0.85;
      race.events.push({ type: 'pad', kart: kart.id });
    }
  }

  // Progress in metres around the loop, unwrapped across the start line.
  const now = nearestSample(kart.x, kart.y, kart.sample);
  kart.sample = now.index;
  let delta = now.sample.dist - (kart.lastDist ?? now.sample.dist);
  if (delta > TRACK_LENGTH / 2) delta -= TRACK_LENGTH;
  if (delta < -TRACK_LENGTH / 2) delta += TRACK_LENGTH;
  // A shortcut must not teleport progress: cap what one tick can claim.
  kart.progress += Math.max(-30, Math.min(30, delta));
  kart.lastDist = now.sample.dist;
  kart.lap = Math.max(1, Math.min(LAP_COUNT, Math.floor(kart.progress / TRACK_LENGTH) + 1));
  if (!kart.finished && kart.progress >= TRACK_LENGTH * LAP_COUNT) {
    kart.finished = race.time;
    race.events.push({ type: 'finish', kart: kart.id });
    if (!race.winner) race.winner = kart.id;
  }
}

export function useItem(race, kart) {
  if (!kart.item || kart.spin > 0) return;
  const item = kart.item;
  kart.item = null;
  kart.itemTimer = race.time + 5 + race.rng() * 6;
  if (item === 'boost') kart.boost = Math.max(kart.boost, 1.5);
  if (item === 'shield') kart.shield = 6;
  if (item === 'slick') {
    race.slicks.push({
      x: kart.x - Math.cos(kart.angle) * 44, y: kart.y - Math.sin(kart.angle) * 44,
      life: 14, owner: kart.id,
    });
  }
  if (item === 'pebble') {
    const ahead = race.karts.filter((k) => k.id !== kart.id && !k.finished && k.progress > kart.progress)
      .sort((a, b) => a.progress - b.progress)[0];
    race.pebbles.push({
      x: kart.x + Math.cos(kart.angle) * 30, y: kart.y + Math.sin(kart.angle) * 30,
      angle: kart.angle, speed: 560, target: ahead ? ahead.id : null, owner: kart.id, life: 5,
    });
  }
  race.events.push({ type: 'item', kart: kart.id, item });
}

function hitKart(race, kart, by) {
  if (kart.immune > 0) return; // one spin, then a breath to drive away
  if (kart.shield > 0) {
    kart.shield = 0;
    race.events.push({ type: 'shieldBlock', kart: kart.id, by });
    return;
  }
  if (kart.spin > 0) return;
  kart.spin = 1.15; // exactly one spin, then you are driving again
  kart.immune = 2.6;
  kart.boost = 0;
  kart.drift = 0;
  race.events.push({ type: 'spin', kart: kart.id, by });
}

export function stepRace(race, playerInput, dt) {
  race.events.length = 0;
  if (race.state === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) { race.state = 'racing'; race.events.push({ type: 'go' }); }
    return race;
  }
  race.time += dt;
  for (const kart of race.karts) {
    const input = kart.human ? playerInput : aiInput(race, kart);
    if (input.useItem) useItem(race, kart);
    stepKart(race, kart, input, dt);
  }
  // Kart-to-kart bumps: soft shoves, never a launch.
  for (let i = 0; i < race.karts.length; i++) {
    for (let j = i + 1; j < race.karts.length; j++) {
      const a = race.karts[i], b = race.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 40) {
        const push = (40 - d) / 2;
        a.x -= (dx / d) * push; a.y -= (dy / d) * push;
        b.x += (dx / d) * push; b.y += (dy / d) * push;
        const slower = a.speed < b.speed ? a : b;
        slower.speed *= 0.985;
      }
    }
  }
  for (const box of race.boxes) {
    box.taken = Math.max(0, box.taken - dt);
    if (box.taken > 0) continue;
    for (const kart of race.karts) {
      if (!kart.item && Math.hypot(kart.x - box.x, kart.y - box.y) < 34) {
        // Comeback weighting: the back of the field draws the strong items.
        const pool = kart.place >= 6 ? ['boost', 'pebble', 'boost', 'shield']
          : kart.place >= 3 ? ITEMS : ['slick', 'shield', 'boost', 'slick'];
        kart.item = pool[Math.floor(race.rng() * pool.length)];
        box.taken = 6;
        race.events.push({ type: 'pickup', kart: kart.id, item: kart.item });
        break;
      }
    }
  }
  race.slicks = race.slicks.filter((s) => (s.life -= dt) > 0);
  for (const slick of race.slicks) {
    for (const kart of race.karts) {
      if (kart.id !== slick.owner && kart.immune <= 0 &&
          Math.hypot(kart.x - slick.x, kart.y - slick.y) < 30) {
        hitKart(race, kart, slick.owner);
        slick.life = 0; // the tar is spent on the kart it caught
        break;
      }
    }
  }
  race.slicks = race.slicks.filter((s) => s.life > 0);
  race.pebbles = race.pebbles.filter((p) => (p.life -= dt) > 0);
  for (const p of race.pebbles) {
    const target = race.karts.find((k) => k.id === p.target);
    if (target) {
      const want = Math.atan2(target.y - p.y, target.x - p.x);
      p.angle += Math.max(-3.4 * dt, Math.min(3.4 * dt, wrapAngle(want - p.angle)));
      if (Math.hypot(target.x - p.x, target.y - p.y) < 30) {
        hitKart(race, target, p.owner);
        p.life = 0;
      }
    }
    p.x += Math.cos(p.angle) * p.speed * dt;
    p.y += Math.sin(p.angle) * p.speed * dt;
  }
  const ranked = [...race.karts].sort((a, b) =>
    (b.finished ? 1e9 - b.finished : b.progress) - (a.finished ? 1e9 - a.finished : a.progress));
  ranked.forEach((k, i) => { k.place = i + 1; });
  race.standings = ranked.map((k) => k.id);
  const player = race.karts.find((k) => k.human);
  if (player.finished && race.state === 'racing') race.state = 'finished';
  return race;
}

export function formatTime(seconds) {
  if (!seconds && seconds !== 0) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
