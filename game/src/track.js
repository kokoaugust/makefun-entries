// Ember Coast circuit: a closed spline the whole race is measured against.
// Progress, off-track grip and the AI racing line all read from these samples,
// so the track the player sees is exactly the track the rules use.

export const TRACK_WIDTH = 168;
export const LAP_COUNT = 3;

// Control points of the coast road, clockwise from the start straight.
// The hairpin at the top and the S-bend on the east side are where races
// are won; the infield between them hides the shortcut.
const CONTROL = [
  [0, 620], [420, 620], [760, 560], [980, 380], [1010, 120],
  [880, -120], [600, -180], [430, -60], [300, -300], [60, -430],
  [-260, -420], [-520, -260], [-560, 40], [-430, 300], [-260, 520],
].map(([x, y]) => [x * 1.45, y * 1.45]);

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) =>
    0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

export const SAMPLES = (() => {
  const pts = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < 24; s++) pts.push(catmullRom(p0, p1, p2, p3, s / 24));
  }
  // Cumulative length so progress can be spoken of in metres, not samples.
  let len = 0;
  return pts.map(([x, y], i) => {
    const [nx, ny] = pts[(i + 1) % pts.length];
    const seg = Math.hypot(nx - x, ny - y);
    const sample = { x, y, seg, dist: len, angle: Math.atan2(ny - y, nx - x) };
    len += seg;
    return sample;
  }).map((s, i, all) => ({ ...s, total: len, index: i, count: all.length }));
})();

export const TRACK_LENGTH = SAMPLES[0].total;

// Nearest centreline sample, searching outward from a hint so a kart that
// cuts a corner is still measured against the bend it is actually on.
export function nearestSample(x, y, hint = 0) {
  const n = SAMPLES.length;
  let best = hint, bestD = Infinity;
  for (let off = -40; off <= 40; off++) {
    const i = ((hint + off) % n + n) % n;
    const s = SAMPLES[i];
    const d = (s.x - x) ** 2 + (s.y - y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  if (bestD > 400 * 400) { // teleported or respawned: full search
    for (let i = 0; i < n; i++) {
      const s = SAMPLES[i];
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return { index: best, sample: SAMPLES[best], dist: Math.sqrt(bestD) };
}

export function sampleAhead(index, metres) {
  const n = SAMPLES.length;
  let i = index, left = metres;
  while (left > 0) { left -= SAMPLES[i].seg; i = (i + 1) % n; }
  return SAMPLES[i];
}

// Item boxes sit in two rows the field must choose between; boost pads mark
// the racing line out of the hairpin and the mouth of the shortcut.
export const ITEM_BOX_SPOTS = [0.06, 0.34, 0.58, 0.86].flatMap((frac) => {
  const i = Math.floor(frac * SAMPLES.length);
  const s = SAMPLES[i];
  const px = Math.cos(s.angle + Math.PI / 2), py = Math.sin(s.angle + Math.PI / 2);
  return [-38, 0, 38].map((off) => ({ x: s.x + px * off, y: s.y + py * off, taken: 0 }));
});

export const BOOST_PADS = [0.155, 0.47, 0.72].map((frac) => {
  const s = SAMPLES[Math.floor(frac * SAMPLES.length)];
  return { x: s.x, y: s.y, angle: s.angle };
});

// The shortcut: a gravel chute across the infield of the north hairpin.
// It is shorter than the road and slower per metre, so it only pays with
// a boost in hand — trying it is how you find that out.
export const SHORTCUT = (() => {
  const a = SAMPLES[Math.floor(0.40 * SAMPLES.length)];
  const b = SAMPLES[Math.floor(0.52 * SAMPLES.length)];
  return { ax: a.x, ay: a.y, bx: b.x, by: b.y, width: 64 };
})();

export function onShortcut(x, y) {
  const { ax, ay, bx, by, width } = SHORTCUT;
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t)) < width / 2;
}

export const START_LINE = SAMPLES[0];
