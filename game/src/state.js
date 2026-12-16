// state.js — one run of the mountain: the adventurer, the turn loop, the
// gear-gated hazards, the quest deed, and the changed pass on the way back.
// Death ends the run; the outcome is reported either way.

import { RNG } from './rng.js';
import { GEAR } from './gear.js';
import { makeQuest, clueText } from './quests.js';
import { generateWorld, regionAt, REGION_NAMES, COLD_REGIONS, DARK_REGIONS, MAP_W, MAP_H } from './world.js';
import { makeEnemy, decideIntent, executeIntent, playerAttack, throwStone, distance } from './combat.js';

const IMPASSABLE = new Set(['#', '^', 'T', 'B', '~']);

export function createRun(seed) {
  const rng = new RNG(seed);
  const quest = makeQuest(rng);
  const world = generateWorld(rng, quest);
  const state = {
    seed,
    rng,
    quest,
    tiles: world.tiles,
    items: world.items,
    gearSpots: world.gearSpots,
    clue: world.clue,
    target: world.target,
    exit: { x: 2, y: world.start.y },
    corridorTiles: world.corridorTiles,
    enemies: world.spawns.map((s) => makeEnemy(s.kind, s.x, s.y)),
    player: {
      x: world.start.x,
      y: world.start.y,
      hp: 20,
      maxHp: 20,
      stamina: 10,
      maxStamina: 10,
      stones: 3,
      poultices: 1,
      gear: new Set(),
      braced: false,
      movedLastTurn: false,
    },
    phase: 'out',
    turn: 0,
    visited: new Set([1]),
    log: [`The mountain calls. Seed ${seed}. ${quest.goal}`],
    outcome: null,
    pendingDeath: null,
    beastDrivenOut: false,
    stormNote: '',
  };
  if (world.beast) state.enemies.push(makeEnemy('beast', world.beast.x, world.beast.y));
  state.clueString = clueText(quest, world.gearSpots, REGION_NAMES);
  attachHelpers(state);
  refreshIntents(state);
  return state;
}

function attachHelpers(state) {
  state.tileAt = (x, y) => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? '#' : state.tiles[y][x]);
  state.enemyAt = (x, y) => state.enemies.find((e) => e.hp > 0 && e.x === x && e.y === y);
  state.isPassableForEnemy = (x, y) => {
    const t = state.tileAt(x, y);
    if (IMPASSABLE.has(t) || t === '%' || t === 'R' || t === 'c') return false;
    if (state.enemyAt(x, y)) return false;
    if (x === state.player.x && y === state.player.y) return false;
    return true;
  };
}

export function refreshIntents(state) {
  for (const e of state.enemies) {
    if (e.hp > 0) e.intent = decideIntent(state, e);
  }
}

function pickupAt(state) {
  const p = state.player;
  const idx = state.items.findIndex((i) => i.x === p.x && i.y === p.y);
  if (idx < 0) return;
  const item = state.items.splice(idx, 1)[0];
  const info = GEAR[item.gear];
  if (item.gear === 'poultice') {
    p.poultices++;
    state.log.push('Picked up a Herb Poultice (+). Press q to heal.');
  } else if (item.gear === 'pebbles') {
    p.stones += 3;
    state.log.push('Filled your pouch: +3 stones (f to throw).');
  } else {
    p.gear.add(item.gear);
    state.log.push(`Took the ${info.name} (${info.glyph}) — ${info.desc}.`);
  }
}

function passableForPlayer(state, x, y) {
  const t = state.tileAt(x, y);
  if (IMPASSABLE.has(t)) return false;
  if (t === '%') return state.player.gear.has('rope');
  if (t === 'c' || t === 'R') return state.player.gear.has('pickaxe');
  return true;
}

function slipOnIce(state, dx, dy) {
  const p = state.player;
  const nx = p.x + dx;
  const ny = p.y + dy;
  if (passableForPlayer(state, nx, ny) && !state.enemyAt(nx, ny)) {
    p.x = nx;
    p.y = ny;
    state.log.push('The ice takes your feet — you slide!');
  } else {
    p.hp -= 1;
    state.log.push('You slip on the ice and bark your shin (-1 HP). Crampons would grip.');
    if (p.hp <= 0) state.pendingDeath = 'A fall on the ice';
  }
}

/** One player step (or bump attack). Returns true when a turn was spent. */
export function tryMove(state, dx, dy) {
  if (state.outcome) return false;
  const p = state.player;
  const nx = p.x + dx;
  const ny = p.y + dy;
  const foe = state.enemyAt(nx, ny);
  p.braced = false;
  if (foe) {
    playerAttack(state, foe);
    p.movedLastTurn = false;
    return endTurn(state);
  }
  const t = state.tileAt(nx, ny);
  if (t === '%' && !p.gear.has('rope')) {
    state.log.push('A chasm (%) yawns here. You need a Rope (r) to cross.');
    return false;
  }
  if ((t === 'c' || t === 'R') && !p.gear.has('pickaxe')) {
    state.log.push(t === 'c' ? 'Cracked rock (c) bars the way. A Pickaxe (p) would break it.' : 'Storm rubble (R) blocks the path. A Pickaxe (p) would clear it.');
    return false;
  }
  if (!passableForPlayer(state, nx, ny)) return false;
  if (t === 'c' || t === 'R') {
    state.tiles[ny][nx] = '.';
    state.log.push(t === 'c' ? 'Your pickaxe shatters the cracked rock!' : 'Your pickaxe clears the rubble!');
  }
  p.x = nx;
  p.y = ny;
  p.movedLastTurn = true;
  if (t === ',' ) p.stamina = Math.max(0, p.stamina - 1);
  pickupAt(state);
  if (t === '=' && !p.gear.has('crampons') && state.rng.chance(0.55)) slipOnIce(state, dx, dy);
  pickupAt(state);
  return endTurn(state);
}

export function brace(state) {
  if (state.outcome) return false;
  const p = state.player;
  p.braced = true;
  p.movedLastTurn = false;
  p.stamina = Math.min(p.maxStamina, p.stamina + 4);
  state.log.push('You brace, shield up, and catch your breath (+4 stamina).');
  return endTurn(state);
}

export function usePoultice(state) {
  if (state.outcome) return false;
  const p = state.player;
  if (p.poultices <= 0) {
    state.log.push('No poultices left.');
    return false;
  }
  p.poultices--;
  p.hp = Math.min(p.maxHp, p.hp + 6);
  p.braced = false;
  p.movedLastTurn = false;
  state.log.push('The poultice knits your wounds (+6 HP).');
  return endTurn(state);
}

export function throwAction(state) {
  if (state.outcome) return false;
  state.player.braced = false;
  state.player.movedLastTurn = false;
  if (!throwStone(state)) return false;
  return endTurn(state);
}

/** Interact (e): read the clue, take the relic, break the curse, use the gate. */
export function interact(state) {
  if (state.outcome) return false;
  const p = state.player;
  const here = state.tileAt(p.x, p.y);
  const near = (x, y) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= 1;
  p.braced = false;
  p.movedLastTurn = false;

  if (near(state.clue.x, state.clue.y) && !state.quest.clueRead) {
    state.quest.clueRead = true;
    state.log.push(state.clueString);
    return endTurn(state);
  }
  if (state.quest.type === 'relic' && here === '*' && !state.quest.objectiveDone) {
    state.tiles[p.y][p.x] = '.';
    state.quest.objectiveDone = true;
    state.log.push('You lift the relic! It hums against your palm. Now — back to the gate!');
    triggerReturn(state);
    return endTurn(state);
  }
  if (state.quest.type === 'curse' && near(state.target.x, state.target.y) && !state.quest.objectiveDone) {
    if (p.gear.has('bell')) {
      state.quest.objectiveDone = true;
      state.tiles[state.target.y][state.target.x] = '.';
      state.log.push('The bronze bell peals — the curse shatters like ice!');
      triggerReturn(state);
    } else {
      state.quest.channel++;
      state.log.push(`You chant against the curse… ${state.quest.channel}/3. The shrine spirits stir!`);
      spawnSpirit(state);
      if (state.quest.channel >= 3) {
        state.quest.objectiveDone = true;
        state.tiles[state.target.y][state.target.x] = '.';
        state.log.push('The curse breaks! Cold light spills off the shrine.');
        triggerReturn(state);
      }
    }
    return endTurn(state);
  }
  if (here === 'E') {
    if (state.quest.objectiveDone) {
      finishRun(state, true, 'You came down from the mountain with the deed done.');
    } else {
      state.log.push('The gate wardens shake their heads: the quest is unfinished.');
    }
    return endTurn(state);
  }
  state.log.push('Nothing to do here. Clue stones (?), the relic (*), the shrine (X) and the gate (E) answer to e.');
  return false;
}

function spawnSpirit(state) {
  const p = state.player;
  for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2]]) {
    const x = p.x + dx;
    const y = p.y + dy;
    if (state.isPassableForEnemy(x, y)) {
      state.enemies.push(makeEnemy('bat', x, y));
      return;
    }
  }
}

/** Reachability check so a rockfall never seals the pass shut. */
function exitReachable(state, blocked) {
  const seen = new Set([`${state.player.x},${state.player.y}`]);
  const queue = [{ x: state.player.x, y: state.player.y }];
  while (queue.length) {
    const c = queue.pop();
    if (c.x === state.exit.x && c.y === state.exit.y) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = c.x + dx;
      const ny = c.y + dy;
      const key = `${nx},${ny}`;
      if (seen.has(key) || blocked.has(key)) continue;
      const t = state.tileAt(nx, ny);
      if (IMPASSABLE.has(t) || t === 'R' || t === 'c') continue;
      seen.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return false;
}

/**
 * The deed is done — and the pass answers. Backtracking shows it changed:
 * rockfalls seal two corridors, storm beasts prowl the road home, snow
 * grits the high paths, and the wind shoves at you on the exposed heights.
 */
export function triggerReturn(state) {
  if (state.phase === 'return') return;
  state.phase = 'return';
  state.stormNote = 'THE PASS HAS CHANGED — storm rising. Rockfalls and new beasts guard the road home.';
  state.log.push(state.stormNote);

  const blocked = new Set();
  const candidates = state.rng.shuffle(state.corridorTiles.slice());
  let placed = 0;
  for (const c of candidates) {
    if (placed >= 2) break;
    const key = `${c.x},${c.y}`;
    if (state.tileAt(c.x, c.y) === 'E') continue;
    blocked.add(key);
    if (exitReachable(state, blocked)) {
      state.tiles[c.y][c.x] = 'R';
      placed++;
    } else {
      blocked.delete(key);
    }
  }

  for (let y = 1; y < MAP_H - 1; y++) {
    for (let x = 1; x < MAP_W - 1; x++) {
      if (state.tiles[y][x] === '.' && regionAt(x, y) >= 7 && state.rng.chance(0.3)) state.tiles[y][x] = ',';
    }
  }

  for (const regionId of [5, 2]) {
    const spots = [];
    for (let y = 1; y < MAP_H - 1; y++) {
      for (let x = 1; x < MAP_W - 1; x++) {
        if (regionAt(x, y) === regionId && state.isPassableForEnemy(x, y) && distance({ x, y }, state.player) > 4) spots.push({ x, y });
      }
    }
    if (spots.length) {
      const s = state.rng.pick(spots);
      state.enemies.push(makeEnemy(regionId === 5 ? 'wolf' : 'goat', s.x, s.y));
    }
  }
}

function finishRun(state, won, line) {
  state.phase = 'done';
  const p = state.player;
  state.outcome = {
    won,
    line,
    quest: state.quest.label,
    questDone: state.quest.objectiveDone,
    seed: state.seed,
    turns: state.turn,
    regionsVisited: state.visited.size,
    gear: [...p.gear],
    hpLeft: Math.max(0, p.hp),
  };
}

function endTurn(state) {
  const p = state.player;
  state.turn++;
  state.visited.add(regionAt(p.x, p.y));

  // The beast, slain or driven out, completes its quest.
  const beast = state.enemies.find((e) => e.kind === 'beast');
  if (state.quest.type === 'beast' && !state.quest.objectiveDone && beast && (beast.hp <= 0 || state.beastDrivenOut)) {
    state.quest.objectiveDone = true;
    state.log.push(state.beastDrivenOut ? 'Driven out! The beast bounds through the gate and is gone.' : 'The beast falls. The pass breathes again.');
    triggerReturn(state);
  }

  state.enemies = state.enemies.filter((e) => e.hp > 0 || e.kind === 'beast');
  for (const e of state.enemies) {
    if (e.hp > 0) executeIntent(state, e);
    if (state.pendingDeath) break;
  }
  state.enemies = state.enemies.filter((e) => e.hp > 0);

  // The mountain's own hazards.
  const region = regionAt(p.x, p.y);
  if (COLD_REGIONS.has(region) && !p.gear.has('cloak') && state.turn % 3 === 0 && !state.pendingDeath) {
    p.hp -= 1;
    state.log.push('The cold gnaws you (-1 HP). A Warm Cloak (C) would stop it.');
    if (p.hp <= 0) state.pendingDeath = 'The killing cold';
  }
  if (state.phase === 'return' && region >= 7 && state.turn % 4 === 0 && !state.pendingDeath) {
    const nx = p.x + 1;
    if (state.isPassableForEnemy(nx, p.y)) {
      p.x = nx;
      state.log.push('A storm gust shoves you east!');
      pickupAt(state);
    }
  }

  if (state.pendingDeath) {
    finishRun(state, false, `Death ends the run: ${state.pendingDeath.toLowerCase()} in ${REGION_NAMES[regionAt(p.x, p.y) - 1]}.`);
    return true;
  }
  if (state.tileAt(p.x, p.y) === 'E' && state.quest.objectiveDone && state.phase === 'return') {
    finishRun(state, true, 'You came down from the mountain with the deed done.');
    return true;
  }
  refreshIntents(state);
  return true;
}

export { regionAt, REGION_NAMES, DARK_REGIONS };
