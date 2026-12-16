// world.js — generates the seeded mountain pass: nine connected regions,
// their terrain, the gear caches, the clue stone and the quest's ground.
// The same seed always builds the same pass.

export const MAP_W = 57;
export const MAP_H = 21;
export const REGION_W = 19;
export const REGION_H = 7;

export const REGIONS = [
  { id: 1, name: 'Foothill Gate', theme: 'meadow' },
  { id: 2, name: 'Pine Steps', theme: 'pines' },
  { id: 3, name: 'Scree Slope', theme: 'scree' },
  { id: 4, name: 'Wind Shrine', theme: 'rocks' },
  { id: 5, name: 'Frozen Tarn', theme: 'ice' },
  { id: 6, name: 'Echo Caves', theme: 'caves' },
  { id: 7, name: 'Sun Terrace', theme: 'terrace' },
  { id: 8, name: 'Broken Stair', theme: 'stair' },
  { id: 9, name: 'Summit Crown', theme: 'summit' },
];

export const REGION_NAMES = REGIONS.map((r) => r.name);
export const COLD_REGIONS = new Set([5, 9]);
export const DARK_REGIONS = new Set([6]);

export function regionAt(x, y) {
  const rx = Math.min(2, Math.floor(x / REGION_W));
  const ry = Math.min(2, Math.floor(y / REGION_H));
  return ry * 3 + rx + 1;
}

export function regionCenter(id) {
  const rx = (id - 1) % 3;
  const ry = Math.floor((id - 1) / 3);
  return { x: rx * REGION_W + 9, y: ry * REGION_H + 3 };
}

const THEME_FLOOR = {
  meadow: ['.', '.', '.', ','],
  pines: ['.', '.', '.', '.', 'T'],
  scree: [',', ',', '.', ','],
  rocks: ['.', '.', '.', 'B', '^'],
  ice: ['=', '=', '.', '~'],
  caves: [':', ':', '.', '.', 'B'],
  terrace: ['.', '.', ',', '.', 'T'],
  stair: ['.', ',', '=', '.', 'B'],
  summit: ['=', '.', ',', '.', '^'],
};

const THEME_ENEMIES = {
  meadow: [],
  pines: ['goat'],
  scree: ['goat', 'sprite'],
  rocks: ['sprite', 'goat'],
  ice: ['wolf'],
  caves: ['bat', 'bat'],
  terrace: ['sprite', 'goat'],
  stair: ['wolf', 'sprite'],
  summit: ['wolf'],
};

function blankTiles() {
  return Array.from({ length: MAP_H }, () => Array(MAP_W).fill('#'));
}

function carve(tiles, x, y, glyph) {
  if (x > 0 && y > 0 && x < MAP_W - 1 && y < MAP_H - 1) tiles[y][x] = glyph;
}

function carveCorridor(tiles, a, b) {
  let { x, y } = a;
  while (x !== b.x) {
    carve(tiles, x, y, '.');
    x += Math.sign(b.x - x);
  }
  while (y !== b.y) {
    carve(tiles, x, y, '.');
    y += Math.sign(b.y - y);
  }
  carve(tiles, b.x, b.y, '.');
}

/** Mark the tile where a corridor crosses into a new region as a pass gate (+). */
function markGates(tiles) {
  for (let y = 1; y < MAP_H - 1; y++) {
    for (let x = 1; x < MAP_W - 1; x++) {
      if (tiles[y][x] !== '.') continue;
      const here = regionAt(x, y);
      const crosses =
        regionAt(x + 1, y) !== here || regionAt(x - 1, y) !== here ||
        regionAt(x, y + 1) !== here || regionAt(x, y - 1) !== here;
      if (crosses) tiles[y][x] = '+';
    }
  }
}

function freeTilesInRegion(tiles, regionId, rng) {
  const spots = [];
  for (let y = 1; y < MAP_H - 1; y++) {
    for (let x = 1; x < MAP_W - 1; x++) {
      if (regionAt(x, y) === regionId && '.=,:'.includes(tiles[y][x])) spots.push({ x, y });
    }
  }
  return rng.shuffle(spots);
}

/**
 * Build the pass for a seed. Returns tiles, item placements, enemy spawns,
 * the quest ground, and the corridor tiles a rockfall may later block.
 */
export function generateWorld(rng, quest) {
  const tiles = blankTiles();

  // Carve the nine regions, each with its own ground.
  for (const region of REGIONS) {
    const rx = (region.id - 1) % 3;
    const ry = Math.floor((region.id - 1) / 3);
    const floors = THEME_FLOOR[region.theme];
    for (let y = ry * REGION_H + 1; y < ry * REGION_H + REGION_H - 1; y++) {
      for (let x = rx * REGION_W + 1; x < rx * REGION_W + REGION_W - 1; x++) {
        tiles[y][x] = rng.pick(floors);
      }
    }
    const c = regionCenter(region.id);
    carve(tiles, c.x, c.y, '.');
    carve(tiles, c.x - 1, c.y, '.');
    carve(tiles, c.x + 1, c.y, '.');
  }

  // Connect the regions: a snake through all nine, plus two seeded side paths.
  const snake = [1, 2, 3, 6, 5, 4, 7, 8, 9];
  const corridorTiles = [];
  const link = (aId, bId) => {
    const a = regionCenter(aId);
    const b = regionCenter(bId);
    carveCorridor(tiles, a, b);
    corridorTiles.push({ x: Math.floor((a.x + b.x) / 2), y: Math.floor((a.y + b.y) / 2), from: aId, to: bId });
  };
  for (let i = 0; i < snake.length - 1; i++) link(snake[i], snake[i + 1]);
  const sidePaths = rng.shuffle([[2, 5], [4, 7], [5, 8], [1, 4], [3, 6], [4, 5], [7, 8]]);
  link(sidePaths[0][0], sidePaths[0][1]);
  link(sidePaths[1][0], sidePaths[1][1]);
  markGates(tiles);

  // The chasm cuts the Broken Stair (region 8) in two: only a rope crosses.
  const stair = regionCenter(8);
  for (let y = 2 * REGION_H + 1; y < 2 * REGION_H + REGION_H - 1; y++) {
    tiles[y][stair.x] = '%';
    tiles[y][stair.x + 1] = '%';
  }
  tiles[stair.y][stair.x] = '%';

  // A cracked rock blocks the 5–8 side path until a pickaxe breaks it.
  const c5 = regionCenter(5);
  tiles[c5.y + 3][c5.x] = 'c';

  // Exit gate and start in the Foothill Gate.
  const start = regionCenter(1);
  tiles[start.y][2] = 'E';
  carve(tiles, 3, start.y, '.');
  carve(tiles, 4, start.y, '.');

  const items = [];
  const gearSpots = {};
  const place = (gearId, regionId) => {
    const spots = freeTilesInRegion(tiles, regionId, rng);
    const spot = spots.find((s) => !items.some((i) => i.x === s.x && i.y === s.y));
    if (!spot) return;
    items.push({ gear: gearId, x: spot.x, y: spot.y, region: regionId });
    gearSpots[gearId] = { x: spot.x, y: spot.y, region: regionId };
  };

  // The gear the quest's gates demand, each waiting below its gate.
  place('rope', 4);
  const secondGear = { ice: 'crampons', cold: 'cloak', dark: 'lantern' }[quest.gates[1]];
  place(secondGear, rng.pick([2, 3]));
  // Helpful gear the seed scatters for the choosing.
  place('sword', 3);
  place('pickaxe', 4);
  place('bell', 7);
  place('shield', rng.pick([5, 7]));
  if (secondGear !== 'cloak') place('cloak', 2);
  if (secondGear !== 'lantern') place('lantern', 4);
  if (secondGear !== 'crampons') place('crampons', 5);
  place('poultice', 2);
  place('poultice', 6);
  place('poultice', 7);
  place('pebbles', 3);
  place('pebbles', 7);

  // The clue stone stands low in the pass, where the climb begins.
  const clueSpots = freeTilesInRegion(tiles, 2, rng);
  const clue = clueSpots[0] || regionCenter(2);
  tiles[clue.y][clue.x] = '?';

  // The quest's ground in the high pass.
  const targetSpots = freeTilesInRegion(tiles, quest.targetRegion, rng)
    .filter((s) => s.x > stair.x + 1 || quest.targetRegion !== 8);
  const target = targetSpots[0] || regionCenter(quest.targetRegion);
  let beast = null;
  if (quest.type === 'relic') tiles[target.y][target.x] = '*';
  if (quest.type === 'curse') tiles[target.y][target.x] = 'X';
  if (quest.type === 'beast') beast = { x: target.x, y: target.y };

  // Beasts and hazards of the ordinary road.
  const spawns = [];
  for (const region of REGIONS) {
    const pool = THEME_ENEMIES[region.theme];
    if (!pool.length) continue;
    const count = rng.int(1, 2);
    const spots = freeTilesInRegion(tiles, region.id, rng)
      .filter((s) => !items.some((i) => i.x === s.x && i.y === s.y) && !(s.x === target.x && s.y === target.y));
    for (let i = 0; i < count && i < spots.length; i++) {
      spawns.push({ kind: rng.pick(pool), x: spots[i].x, y: spots[i].y });
    }
  }

  // Connectivity repair: scattered rock and pine must never seal off a gear
  // cache, the clue, or the quest's ground. Anything unreachable (judged
  // with every gate's gear in hand) gets a path carved to its region centre.
  ensureReachable(tiles, [
    ...items.map((i) => ({ x: i.x, y: i.y })),
    clue,
    target,
  ], { x: 4, y: start.y });

  return { tiles, items, gearSpots, clue, target, beast, spawns, corridorTiles, start: { x: 4, y: start.y } };
}

const REPAIR_BLOCKERS = new Set(['#', '^', 'T', 'B', '~']);
const REPAIR_KEEP = new Set(['%', 'E', '?', '*', 'X', 'c', '+']);

function ensureReachable(tiles, points, from) {
  const passable = (x, y) => x > 0 && y > 0 && x < MAP_W - 1 && y < MAP_H - 1 && !REPAIR_BLOCKERS.has(tiles[y][x]);
  const flood = () => {
    const seen = new Set([`${from.x},${from.y}`]);
    const queue = [{ ...from }];
    while (queue.length) {
      const c = queue.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = c.x + dx;
        const ny = c.y + dy;
        const key = `${nx},${ny}`;
        if (!seen.has(key) && passable(nx, ny)) {
          seen.add(key);
          queue.push({ x: nx, y: ny });
        }
      }
    }
    return seen;
  };
  for (const point of points) {
    let seen = flood();
    if (seen.has(`${point.x},${point.y}`)) continue;
    const centre = regionCenter(regionAt(point.x, point.y));
    let { x, y } = point;
    while (x !== centre.x || y !== centre.y) {
      if (!REPAIR_KEEP.has(tiles[y][x])) tiles[y][x] = '.';
      if (x !== centre.x) x += Math.sign(centre.x - x);
      else y += Math.sign(centre.y - y);
    }
    seen = flood();
  }
}
