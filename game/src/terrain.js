// terrain.js — the night fjord the mail route crosses: layout data,
// ground heights for the physics, and the pseudo-3D scenery painting.

export const ROUTE = {
  lengthM: 14000,
  runway: { zStart: 12200, zEnd: 13300, x: 0, halfWidthM: 55, headingDeg: 0 },
  dropStations: [
    { id: 'post-1', name: 'Kittiwake Post', x: -120, z: 1900 },
    { id: 'post-2', name: 'Skerries Post', x: 170, z: 3800 },
    { id: 'post-3', name: 'Ember Bay Post', x: -190, z: 5700 },
    { id: 'post-4', name: 'Lowfield Post', x: 130, z: 7600 },
    { id: 'post-5', name: 'Northlight Post', x: -60, z: 9500 },
  ],
  photoLandmarks: [
    { id: 'photo-1', name: 'Gullrock Lighthouse', x: 240, z: 2850, maxAltitudeFt: 950 },
    { id: 'photo-2', name: 'Ice Bridge', x: -260, z: 6650, maxAltitudeFt: 950 },
    { id: 'photo-3', name: 'Ember Village', x: 210, z: 10200, maxAltitudeFt: 950 },
  ],
  villages: [
    { x: -320, z: 2400, size: 5 },
    { x: 340, z: 4600, size: 7 },
    { x: -300, z: 8300, size: 6 },
    { x: 260, z: 10600, size: 8 },
  ],
  lighthouses: [
    { x: 240, z: 2850 },
    { x: -380, z: 9100 },
  ],
  cloudBands: [
    { zStart: 4200, zEnd: 5000, altLowFt: 1150, altHighFt: 1850 },
    { zStart: 8600, zEnd: 9400, altLowFt: 1150, altHighFt: 1850 },
  ],
};

// Ground height in feet: the fjord floor sits near sea level, snowfields
// rise gently, and the valley walls climb steeply past |x| = 420 m.
export function groundHeightFt(x, z) {
  const ax = Math.abs(x);
  const wall = ax > 420 ? (ax - 420) * 4.2 : 0;
  const rolling = 26 + 18 * Math.sin(z * 0.0016 + x * 0.004) + 12 * Math.sin(z * 0.0051);
  const fjord = fjordCentreX(z);
  const waterDip = Math.max(0, 90 - Math.abs(x - fjord)) * 0.25;
  return Math.max(2, rolling + wall - waterDip);
}

export function fjordCentreX(z) {
  return Math.sin(z * 0.00045) * 180 + Math.sin(z * 0.0013) * 60;
}

export function isOnRunway(x, z) {
  const r = ROUTE.runway;
  return z >= r.zStart && z <= r.zEnd && Math.abs(x - r.x) <= r.halfWidthM;
}

export function inCloudBand(altitudeFt, z) {
  return ROUTE.cloudBands.some(
    (band) => z >= band.zStart && z <= band.zEnd && altitudeFt >= band.altLowFt && altitudeFt <= band.altHighFt,
  );
}

// Deterministic scenery scatter: a small integer hash so every render and
// every test agrees on where the pines stand.
export function scatterHash(n) {
  let h = (n * 2654435761) >>> 0;
  h ^= h >> 13;
  h = (h * 2246822519) >>> 0;
  h ^= h >> 15;
  return (h >>> 0) / 4294967295;
}

export function pinePositions(segmentIndex) {
  const pines = [];
  for (let i = 0; i < 10; i++) {
    const seed = segmentIndex * 31 + i * 7;
    const side = scatterHash(seed) < 0.5 ? -1 : 1;
    pines.push({
      x: side * (120 + scatterHash(seed + 1) * 400),
      z: segmentIndex * 200 + scatterHash(seed + 2) * 200,
      heightFt: 55 + scatterHash(seed + 3) * 45,
    });
  }
  return pines;
}

export function nearestPineHeightFt(x, z) {
  const segment = Math.floor(z / 200);
  let tallest = 0;
  for (let s = segment - 1; s <= segment + 1; s++) {
    for (const pine of pinePositions(s)) {
      if (Math.abs(pine.x - x) < 26 && Math.abs(pine.z - z) < 26) {
        tallest = Math.max(tallest, groundHeightFt(pine.x, pine.z) + pine.heightFt);
      }
    }
  }
  return tallest;
}

// ---- painting -----------------------------------------------------------

export function paintNightSky(ctx, w, h, timeSec) {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#060d24');
  sky.addColorStop(0.55, '#0b1e3d');
  sky.addColorStop(1, '#173a5e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.62);
  paintStars(ctx, w, h);
  paintMoon(ctx, w, h);
  paintAurora(ctx, w, h, timeSec);
}

function paintStars(ctx, w, h) {
  ctx.fillStyle = 'rgba(220,235,255,0.85)';
  for (let i = 0; i < 140; i++) {
    const x = scatterHash(i * 3 + 11) * w;
    const y = scatterHash(i * 5 + 7) * h * 0.42;
    const r = scatterHash(i * 7 + 3) < 0.12 ? 1.8 : 1;
    ctx.fillRect(x, y, r, r);
  }
}

function paintMoon(ctx, w, h) {
  const x = w * 0.82;
  const y = h * 0.14;
  const glow = ctx.createRadialGradient(x, y, 4, x, y, 70);
  glow.addColorStop(0, 'rgba(230,240,255,0.5)');
  glow.addColorStop(1, 'rgba(230,240,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 70, y - 70, 140, 140);
  ctx.fillStyle = '#e8f1ff';
  ctx.beginPath();
  ctx.arc(x, y, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0b1e3d';
  ctx.beginPath();
  ctx.arc(x + 8, y - 4, 14, 0, Math.PI * 2);
  ctx.fill();
}

function paintAurora(ctx, w, h, timeSec) {
  const bands = [
    { base: 0.1, amp: 26, colour: 'rgba(64,255,170,0.20)', phase: 0 },
    { base: 0.17, amp: 34, colour: 'rgba(80,200,255,0.14)', phase: 2.1 },
    { base: 0.24, amp: 22, colour: 'rgba(170,110,255,0.12)', phase: 4.4 },
  ];
  for (const band of bands) {
    ctx.fillStyle = band.colour;
    ctx.beginPath();
    ctx.moveTo(0, h * band.base);
    for (let x = 0; x <= w; x += 24) {
      const y = h * band.base + Math.sin(x * 0.006 + timeSec * 0.35 + band.phase) * band.amp
        + Math.sin(x * 0.017 - timeSec * 0.2 + band.phase) * band.amp * 0.4;
      ctx.lineTo(x, y);
    }
    for (let x = w; x >= 0; x -= 24) {
      const y = h * band.base + 46 + Math.sin(x * 0.006 + timeSec * 0.35 + band.phase) * band.amp;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
}

// Project a world point into the chase view. Camera sits behind and above
// the plane looking along its heading; northbound scenes stay simple
// because the route runs north and turns are gentle.
export function projectPoint(view, x, z, altitudeFt) {
  const dz = z - view.planeZ;
  if (dz < 12) return null;
  const scale = view.focal / dz;
  const sx = view.w / 2 + (x - view.planeX) * scale;
  const horizon = view.h * 0.52 - view.pitchPx;
  // Altitude is feet, distances metres: 0.32 converts the height gap
  // into the same units as the ground plane's perspective.
  const sy = horizon + (view.planeAltFt - altitudeFt) * scale * 0.32;
  return { x: sx, y: sy, scale, dz };
}

export function paintTerrain(ctx, view) {
  const { w, h } = view;
  const horizon = h * 0.52 - view.pitchPx;
  // Snow ground base.
  const ground = ctx.createLinearGradient(0, horizon, 0, h);
  ground.addColorStop(0, '#5d7ea6');
  ground.addColorStop(0.35, '#8fb0d4');
  ground.addColorStop(1, '#c9dcf2');
  ctx.fillStyle = ground;
  ctx.fillRect(0, horizon, w, h - horizon);
  paintMountainSilhouette(ctx, view, horizon);
  paintFjordWater(ctx, view, horizon);
  paintSnowPatches(ctx, view);
  paintGroundGrid(ctx, view, horizon);
  paintPines(ctx, view);
  paintVillages(ctx, view);
  paintLighthouses(ctx, view);
  paintRunway(ctx, view);
}

function paintMountainSilhouette(ctx, view, horizon) {
  ctx.fillStyle = '#274b73';
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  for (let x = 0; x <= view.w; x += 32) {
    const peak = 26 + scatterHash(Math.floor(x / 32) + Math.floor(view.planeZ / 900)) * 52;
    ctx.lineTo(x, horizon - peak);
  }
  ctx.lineTo(view.w, horizon);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(230,242,255,0.75)';
  for (let x = 16; x <= view.w; x += 64) {
    const peak = 26 + scatterHash(Math.floor(x / 32) + Math.floor(view.planeZ / 900)) * 52;
    ctx.beginPath();
    ctx.moveTo(x - 9, horizon - peak + 10);
    ctx.lineTo(x, horizon - peak);
    ctx.lineTo(x + 9, horizon - peak + 10);
    ctx.closePath();
    ctx.fill();
  }
}

function paintFjordWater(ctx, view, horizon) {
  ctx.fillStyle = '#123a5c';
  ctx.beginPath();
  let started = false;
  for (let dz = 2600; dz >= 60; dz -= 120) {
    const z = view.planeZ + dz;
    const c = fjordCentreX(z);
    const left = projectPoint(view, c - 85, z, 4);
    if (!left) continue;
    if (!started) { ctx.moveTo(left.x, Math.max(horizon, left.y)); started = true; }
    else ctx.lineTo(left.x, left.y);
  }
  for (let dz = 60; dz <= 2600; dz += 120) {
    const z = view.planeZ + dz;
    const c = fjordCentreX(z);
    const right = projectPoint(view, c + 85, z, 4);
    if (right) ctx.lineTo(right.x, right.y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,210,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

// Wind-polished snow patches and pressure ridges scattered over the
// fjord ice and fields, placed by the same deterministic hash as the
// pines so the ground reads as terrain rather than a blank sheet.
function paintSnowPatches(ctx, view) {
  const segFrom = Math.floor(view.planeZ / 200);
  for (let s = segFrom + 12; s >= segFrom; s--) {
    for (let i = 0; i < 5; i++) {
      const seed = s * 53 + i * 11;
      const x = (scatterHash(seed) - 0.5) * 1100;
      const z = s * 200 + scatterHash(seed + 1) * 200;
      const p = projectPoint(view, x, z, groundHeightFt(x, z));
      if (!p || p.x < -80 || p.x > view.w + 80 || p.y > view.h) continue;
      const rx = Math.max(4, 60 * p.scale * (0.5 + scatterHash(seed + 2)));
      const ry = rx * 0.16;
      ctx.fillStyle = scatterHash(seed + 3) < 0.5 ? 'rgba(235,245,255,0.35)' : 'rgba(90,130,180,0.28)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function paintGroundGrid(ctx, view, horizon) {
  ctx.strokeStyle = 'rgba(70,110,160,0.35)';
  ctx.lineWidth = 1;
  const step = 200;
  const first = Math.ceil((view.planeZ + 40) / step) * step;
  for (let z = first; z < view.planeZ + 2600; z += step) {
    const a = projectPoint(view, view.planeX - 700, z, groundHeightFt(view.planeX - 700, z));
    const b = projectPoint(view, view.planeX + 700, z, groundHeightFt(view.planeX + 700, z));
    if (a && b) {
      ctx.beginPath();
      ctx.moveTo(a.x, Math.max(horizon, a.y));
      ctx.lineTo(b.x, Math.max(horizon, b.y));
      ctx.stroke();
    }
  }
}

function paintPines(ctx, view) {
  const segFrom = Math.floor(view.planeZ / 200);
  for (let s = segFrom + 13; s >= segFrom; s--) {
    for (const pine of pinePositions(s)) {
      const base = projectPoint(view, pine.x, pine.z, groundHeightFt(pine.x, pine.z));
      if (!base || base.x < -40 || base.x > view.w + 40) continue;
      const top = projectPoint(view, pine.x, pine.z, groundHeightFt(pine.x, pine.z) + pine.heightFt);
      if (!top) continue;
      const halfW = Math.max(1.5, (top.y - base.y) * -0.22);
      ctx.fillStyle = '#173d33';
      ctx.beginPath();
      ctx.moveTo(base.x - halfW, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.lineTo(base.x + halfW, base.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(240,248,255,0.8)';
      ctx.beginPath();
      ctx.moveTo(top.x - halfW * 0.35, top.y + (base.y - top.y) * 0.3);
      ctx.lineTo(top.x, top.y);
      ctx.lineTo(top.x + halfW * 0.35, top.y + (base.y - top.y) * 0.3);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function paintVillages(ctx, view) {
  for (const village of ROUTE.villages) {
    const base = projectPoint(view, village.x, village.z, groundHeightFt(village.x, village.z));
    if (!base || base.dz > 2600) continue;
    const s = Math.max(1, base.scale);
    for (let i = 0; i < village.size; i++) {
      const hx = base.x + (scatterHash(village.z + i) - 0.5) * 46 * s;
      const hy = base.y - scatterHash(village.z + i * 3) * 5 * s;
      const hw = 5 * s;
      const hh = 4 * s;
      ctx.fillStyle = '#2b3d5c';
      ctx.fillRect(hx - hw / 2, hy - hh, hw, hh);
      ctx.fillStyle = '#ffd98a';
      ctx.fillRect(hx - hw * 0.22, hy - hh * 0.62, hw * 0.2, hh * 0.3);
      ctx.fillRect(hx + hw * 0.08, hy - hh * 0.62, hw * 0.2, hh * 0.3);
    }
  }
}

function paintLighthouses(ctx, view) {
  for (const lh of ROUTE.lighthouses) {
    const base = projectPoint(view, lh.x, lh.z, groundHeightFt(lh.x, lh.z));
    if (!base || base.dz > 3000) continue;
    const s = Math.max(1, base.scale);
    const topY = base.y - 26 * s;
    ctx.fillStyle = '#e8ecf4';
    ctx.fillRect(base.x - 3 * s, topY, 6 * s, 26 * s);
    ctx.fillStyle = '#c33d4e';
    ctx.fillRect(base.x - 3 * s, topY + 6 * s, 6 * s, 5 * s);
    ctx.fillRect(base.x - 3 * s, topY + 16 * s, 6 * s, 5 * s);
    const sweep = Math.sin(view.timeSec * 0.7 + lh.z) * 0.9;
    const beam = ctx.createLinearGradient(base.x, topY, base.x + Math.sin(sweep) * 260 * s, topY + 30 * s);
    beam.addColorStop(0, 'rgba(255,240,170,0.5)');
    beam.addColorStop(1, 'rgba(255,240,170,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(base.x, topY);
    ctx.lineTo(base.x + Math.sin(sweep) * 260 * s, topY + 8 * s);
    ctx.lineTo(base.x + Math.sin(sweep) * 260 * s, topY + 46 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(base.x, topY, 3.2 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintRunway(ctx, view) {
  const r = ROUTE.runway;
  const near = projectPoint(view, r.x - r.halfWidthM, r.zStart, 6);
  const nearR = projectPoint(view, r.x + r.halfWidthM, r.zStart, 6);
  const far = projectPoint(view, r.x - r.halfWidthM, r.zEnd, 6);
  const farR = projectPoint(view, r.x + r.halfWidthM, r.zEnd, 6);
  if (!near || !nearR || !far || !farR) return;
  ctx.fillStyle = '#46617f';
  ctx.beginPath();
  ctx.moveTo(near.x, near.y);
  ctx.lineTo(nearR.x, nearR.y);
  ctx.lineTo(farR.x, farR.y);
  ctx.lineTo(far.x, far.y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#f4f8ff';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Centreline dashes down the strip.
  ctx.strokeStyle = 'rgba(255,233,163,0.9)';
  for (let z = r.zStart + 90; z < r.zEnd - 60; z += 170) {
    const a = projectPoint(view, r.x, z, 6);
    const b = projectPoint(view, r.x, z + 80, 6);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1.5, a.scale * 2.4);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // Edge lights and threshold stripes.
  for (let z = r.zStart; z <= r.zEnd; z += 110) {
    for (const side of [-1, 1]) {
      const p = projectPoint(view, r.x + side * r.halfWidthM, z, 6);
      if (!p) continue;
      ctx.fillStyle = '#ffe9a3';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.2, p.scale * 1.6), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const t1 = projectPoint(view, r.x - 30, r.zStart + 60, 6);
  const t2 = projectPoint(view, r.x + 30, r.zStart + 60, 6);
  if (t1 && t2) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, t1.scale * 3);
    ctx.beginPath();
    ctx.moveTo(t1.x, t1.y);
    ctx.lineTo(t2.x, t2.y);
    ctx.stroke();
  }
}
