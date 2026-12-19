// world.js — the Kestrel Ridge valley: course layout, terrain shape, and the
// pseudo-3D rendering of ground, river, fields, trees, rings and the runway.
// Everything here is deterministic: the same (x, z) always gives the same
// ground, so physics, rendering and the Node tests agree byte for byte.

// ---- small deterministic helpers -------------------------------------------

// Integer hash of two cell coordinates -> [0, 1). Used for field colours,
// tree placement and village houses so the valley never flickers.
export function cellHash(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Smoothstep easing for terrain blends.
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Seeded PRNG (mulberry32) for decorative scatter that must match a ?seed=.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- course layout ----------------------------------------------------------

// Twelve gold rings down the valley, then the runway. x is lateral offset
// from the valley centre line, y is altitude, z is distance along the course.
export const RING_RADIUS = 15;
export const CENTER_BONUS_RADIUS = 5.5;

export const RINGS = [
  { x: 0, y: 46, z: 420 },
  { x: -14, y: 52, z: 820 },
  { x: 12, y: 40, z: 1220 },
  { x: 22, y: 58, z: 1620 },
  { x: -6, y: 36, z: 2020 },
  { x: -24, y: 48, z: 2420 },
  { x: 4, y: 62, z: 2820 },
  { x: 18, y: 38, z: 3220 },
  { x: -16, y: 54, z: 3620 },
  { x: 0, y: 44, z: 4020 },
  { x: 14, y: 34, z: 4420 },
  { x: -4, y: 42, z: 4820 },
];

// The runway sits on the flat valley floor past the last ring.
export const RUNWAY = {
  x: 0,
  halfWidth: 9,
  startZ: 5400,
  endZ: 5980,
  thresholdZ: 5480,
};

export const COURSE_END_Z = 6400;

// ---- terrain shape ----------------------------------------------------------

// The river meanders down the valley floor.
export function riverCenterX(z) {
  return Math.sin(z * 0.0016) * 26 + Math.sin(z * 0.0041 + 1.7) * 9;
}

// Ridge walls rise on both sides of the valley; the floor stays gentle.
// Near the runway the floor is graded flat so landings read clearly.
export function terrainHeight(x, z) {
  const ax = Math.abs(x);
  const ridge = smoothstep(46, 120, ax);
  let h = ridge * (34 + 16 * Math.sin(z * 0.0011 + x * 0.01) + 10 * Math.sin(z * 0.0037));
  h += smoothstep(90, 170, ax) * 26;
  // Gentle rolling on the valley floor itself.
  h += (1 - ridge) * (1.6 * Math.sin(z * 0.006 + x * 0.05) + 1.1 * Math.sin(x * 0.11 - z * 0.002));
  // Carve the river channel a little below the fields.
  const riverDist = Math.abs(x - riverCenterX(z));
  h -= (1 - smoothstep(3.5, 9, riverDist)) * 1.4;
  // Flatten the airfield apron around the runway.
  const field = smoothstep(5200, 5450, z) * (1 - smoothstep(6000, 6250, z)) * (1 - smoothstep(16, 34, ax));
  h = lerp(h, 0, field);
  return Math.max(0, h);
}

// Tree groves: deterministic patches on the valley floor. The same function
// feeds rendering (draw a tree) and physics (a grove is solid up to its tops).
export function groveDensity(x, z) {
  const cell = 14;
  const ix = Math.floor(x / cell);
  const iz = Math.floor(z / cell);
  const h = cellHash(ix, iz);
  if (h < 0.62) return 0;
  const ax = Math.abs(x);
  if (ax > 52) return 0;
  if (Math.abs(x - riverCenterX(z)) < 8) return 0;
  if (z > 5150 && z < 6250 && ax < 30) return 0; // keep the airfield clear
  return (h - 0.62) / 0.38;
}

export const TREE_TOP = 6.5;

// Height the aircraft must stay above at (x, z): ground plus tree tops.
export function collisionHeight(x, z) {
  const ground = terrainHeight(x, z);
  return groveDensity(x, z) > 0.25 ? ground + TREE_TOP : ground;
}

export function isOnRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth && z >= RUNWAY.startZ && z <= RUNWAY.endZ;
}

// Terrain flavour for colouring one ground point.
export function terrainKind(x, z) {
  if (isOnRunway(x, z)) return 'runway';
  const ax = Math.abs(x);
  if (Math.abs(x - riverCenterX(z)) < 4.2) return 'river';
  if (ax > 58) return 'ridge';
  if (ax > 40) return 'slope';
  const cell = cellHash(Math.floor(x / 18), Math.floor(z / 18));
  if (cell < 0.3) return 'field-gold';
  if (cell < 0.55) return 'field-green';
  if (cell < 0.72) return 'field-plough';
  return 'meadow';
}

// A tiny village beside the river around z 2600-2950: house anchor points.
export function villageHouses() {
  const houses = [];
  const rng = makeRng(20261219);
  for (let i = 0; i < 16; i++) {
    const z = 2620 + rng() * 320;
    const side = rng() < 0.5 ? -1 : 1;
    const x = riverCenterX(z) + side * (10 + rng() * 14);
    houses.push({ x, z, w: 3 + rng() * 2.4, h: 2.6 + rng() * 1.6, tone: rng() });
  }
  return houses;
}

// ---- camera + projection ----------------------------------------------------

// Chase camera trailing the aircraft, looking along its heading.
export function makeCamera(flight) {
  const back = 15;
  const up = 5.2;
  return {
    x: flight.x - Math.sin(flight.heading) * back,
    y: flight.y + up,
    z: flight.z - Math.cos(flight.heading) * back,
    heading: flight.heading,
    pitch: flight.pitchVisual,
  };
}

// Project a world point to screen space. Returns null when behind the camera.
export function project(camera, view, px, py, pz) {
  const dx = px - camera.x;
  const dz = pz - camera.z;
  const sinH = Math.sin(camera.heading);
  const cosH = Math.cos(camera.heading);
  const right = dx * cosH - dz * sinH;
  const fwd = dx * sinH + dz * cosH;
  if (fwd < 1.2) return null;
  const f = view.height * 0.92;
  const sx = view.width / 2 + (right * f) / fwd;
  const horizon = view.height * 0.46 + camera.pitch * view.height * 0.10;
  const sy = horizon + ((camera.y - py) * f) / fwd;
  return { x: sx, y: sy, scale: f / fwd, depth: fwd };
}

// ---- world rendering --------------------------------------------------------

const KIND_COLOURS = {
  river: '#2e8fa3',
  ridge: '#7a5568',
  slope: '#8a6a54',
  'field-gold': '#d3ab52',
  'field-green': '#64954e',
  'field-plough': '#86643f',
  meadow: '#74a35a',
  runway: '#3c3f46',
};

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) + amount, 0, 255);
  const g = clamp(((n >> 8) & 255) + amount, 0, 255);
  const b = clamp((n & 255) + amount, 0, 255);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

// Draw the valley: ground strips far-to-near, each split into coloured
// segments, then trees, houses, the runway furniture and the rings.
export function drawWorld(ctx, view, flight, mission, timeMs) {
  const camera = makeCamera(flight);
  drawGroundStrips(ctx, view, camera, flight);
  drawRunwayFurniture(ctx, view, camera);
  drawVillage(ctx, view, camera);
  drawTrees(ctx, view, camera, flight);
  drawRings(ctx, view, camera, mission, timeMs);
  return camera;
}

function drawGroundStrips(ctx, view, camera, flight) {
  const nearZ = flight.z - 30;
  const farZ = flight.z + 2300;
  const stripCount = 54;
  const halfSpan = 210;
  const segments = 34;
  for (let i = stripCount - 1; i >= 0; i--) {
    // Exponential spacing: fine near the aircraft, coarse at the horizon.
    const t0 = i / stripCount;
    const t1 = (i + 1) / stripCount;
    const z0 = nearZ + (farZ - nearZ) * t0 * t0;
    const z1 = nearZ + (farZ - nearZ) * t1 * t1;
    for (let s = 0; s < segments; s++) {
      const x0 = flight.x - halfSpan + (2 * halfSpan * s) / segments;
      const x1 = flight.x - halfSpan + (2 * halfSpan * (s + 1)) / segments;
      const p00 = project(camera, view, x0, terrainHeight(x0, z0), z0);
      const p10 = project(camera, view, x1, terrainHeight(x1, z0), z0);
      const p11 = project(camera, view, x1, terrainHeight(x1, z1), z1);
      const p01 = project(camera, view, x0, terrainHeight(x0, z1), z1);
      if (!p00 || !p10 || !p11 || !p01) continue;
      const midX = (x0 + x1) / 2;
      const midZ = (z0 + z1) / 2;
      const kind = terrainKind(midX, midZ);
      const fog = clamp((midZ - flight.z) / 2300, 0, 1);
      // Sunset shading: high ground catches the light, low ground cools,
      // and a per-cell hash keeps big faces from reading as flat planes.
      const heightLift = clamp(terrainHeight(midX, midZ) * 0.55, 0, 22);
      const grain = (cellHash(Math.floor(midX / 9), Math.floor(midZ / 9)) - 0.5) * 13;
      const colour = shade(KIND_COLOURS[kind], -fog * 30 + 6 + heightLift + grain);
      ctx.fillStyle = colour;
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(p10.x, p10.y);
      ctx.lineTo(p11.x, p11.y);
      ctx.lineTo(p01.x, p01.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke(); // seal antialiasing seams between neighbouring quads
    }
  }
}

function drawRunwayFurniture(ctx, view, camera) {
  const corners = [
    project(camera, view, RUNWAY.x - RUNWAY.halfWidth, 0, RUNWAY.startZ),
    project(camera, view, RUNWAY.x + RUNWAY.halfWidth, 0, RUNWAY.startZ),
    project(camera, view, RUNWAY.x + RUNWAY.halfWidth, 0, RUNWAY.endZ),
    project(camera, view, RUNWAY.x - RUNWAY.halfWidth, 0, RUNWAY.endZ),
  ];
  if (corners.some((p) => !p)) return;
  ctx.fillStyle = '#43464e';
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
  ctx.closePath();
  ctx.fill();
  // Centreline dashes and threshold bars.
  ctx.strokeStyle = 'rgba(255,244,214,0.9)';
  for (let z = RUNWAY.startZ + 30; z < RUNWAY.endZ - 20; z += 46) {
    const a = project(camera, view, RUNWAY.x, 0, z);
    const b = project(camera, view, RUNWAY.x, 0, z + 22);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1, a.scale * 0.5);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // Edge lights: warm dots the pilot can pick out on final approach.
  ctx.fillStyle = '#ffd98a';
  for (let z = RUNWAY.startZ; z <= RUNWAY.endZ; z += 58) {
    for (const side of [-1, 1]) {
      const p = project(camera, view, RUNWAY.x + side * (RUNWAY.halfWidth + 1.2), 0.4, z);
      if (!p) continue;
      const r = clamp(p.scale * 0.55, 0.7, 4);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

const HOUSES = villageHouses();

function drawVillage(ctx, view, camera) {
  for (const house of HOUSES) {
    const base = project(camera, view, house.x, terrainHeight(house.x, house.z), house.z);
    if (!base || base.depth > 900) continue;
    const w = house.w * base.scale;
    const h = house.h * base.scale;
    ctx.fillStyle = house.tone < 0.5 ? '#e8dcc4' : '#d9c9a8';
    ctx.fillRect(base.x - w / 2, base.y - h, w, h);
    ctx.fillStyle = '#8a4b3a';
    ctx.beginPath();
    ctx.moveTo(base.x - w * 0.62, base.y - h);
    ctx.lineTo(base.x, base.y - h * 1.55);
    ctx.lineTo(base.x + w * 0.62, base.y - h);
    ctx.closePath();
    ctx.fill();
    // Lit window: the village is awake at dusk.
    ctx.fillStyle = '#ffca6a';
    ctx.fillRect(base.x - w * 0.12, base.y - h * 0.55, Math.max(1, w * 0.24), Math.max(1, h * 0.3));
  }
}

function drawTrees(ctx, view, camera, flight) {
  const cell = 14;
  const zStart = Math.floor((flight.z - 20) / cell);
  const zEnd = Math.floor((flight.z + 700) / cell);
  const trees = [];
  for (let iz = zEnd; iz >= zStart; iz--) {
    for (let ix = -5; ix <= 5; ix++) {
      const x = ix * cell + cellHash(ix * 3 + 11, iz) * 9;
      const z = iz * cell + cellHash(ix, iz * 5 + 7) * 9;
      if (groveDensity(x, z) <= 0.25) continue;
      trees.push({ x, z });
    }
  }
  trees.sort((a, b) => b.z - a.z);
  for (const tree of trees) {
    const groundY = terrainHeight(tree.x, tree.z);
    const base = project(camera, view, tree.x, groundY, tree.z);
    if (!base) continue;
    const top = project(camera, view, tree.x, groundY + TREE_TOP * 1.2, tree.z);
    if (!top) continue;
    const w = Math.max(1.5, base.scale * 3.4);
    // Trunk first, then two tiers of canopy catching the last light.
    ctx.strokeStyle = '#5a4030';
    ctx.lineWidth = Math.max(1, base.scale * 0.5);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(base.x, base.y - (base.y - top.y) * 0.3);
    ctx.stroke();
    ctx.fillStyle = '#2f5d3a';
    ctx.beginPath();
    ctx.moveTo(base.x - w, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.lineTo(base.x + w, base.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3d7449';
    ctx.beginPath();
    ctx.moveTo(base.x - w * 0.62, base.y - (base.y - top.y) * 0.34);
    ctx.lineTo(top.x, top.y - (base.y - top.y) * 0.12);
    ctx.lineTo(base.x + w * 0.62, base.y - (base.y - top.y) * 0.34);
    ctx.closePath();
    ctx.fill();
  }
}

function drawRings(ctx, view, camera, mission, timeMs) {
  const order = RINGS.map((ring, i) => ({ ring, i })).sort((a, b) => b.ring.z - a.ring.z);
  for (const { ring, i } of order) {
    const state = mission.ringStates[i];
    if (state === 'cleared' || state === 'missed') continue;
    const centre = project(camera, view, ring.x, ring.y, ring.z);
    if (!centre) continue;
    const radiusPx = RING_RADIUS * centre.scale;
    if (radiusPx < 2) continue;
    const active = i === mission.nextRing;
    const pulse = active ? 1 + 0.06 * Math.sin(timeMs / 160) : 1;
    ctx.lineWidth = clamp(radiusPx * 0.16, 2, 14);
    ctx.strokeStyle = active ? '#ffd24d' : 'rgba(255,190,70,0.45)';
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, radiusPx * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = clamp(radiusPx * 0.05, 1, 4);
    ctx.strokeStyle = active ? '#fff3c4' : 'rgba(255,230,160,0.4)';
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, radiusPx * pulse * 0.86, 0, Math.PI * 2);
    ctx.stroke();
    if (active) {
      // Centre-bonus marker: threading the small inner circle pays extra.
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(centre.x, centre.y, CENTER_BONUS_RADIUS * centre.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fff3c4';
      ctx.font = `bold ${clamp(radiusPx * 0.34, 11, 30)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), centre.x, centre.y - radiusPx - 8);
    }
  }
}

// Where the next ring sits relative to the screen, for the guide arrow.
export function nextRingScreenPos(camera, view, mission) {
  if (mission.nextRing >= RINGS.length) {
    const p = project(camera, view, RUNWAY.x, 6, RUNWAY.thresholdZ);
    return p ? { ...p, label: 'RWY' } : null;
  }
  const ring = RINGS[mission.nextRing];
  const p = project(camera, view, ring.x, ring.y, ring.z);
  return p ? { ...p, label: String(mission.nextRing + 1) } : null;
}
