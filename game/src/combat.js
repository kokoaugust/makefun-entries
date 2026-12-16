// combat.js — ordinary encounters with a real tactical choice.
// Every beast telegraphs its intent a turn ahead, so the choice is yours:
// sidestep the goat's charge and let it crash, brace against the wolf's
// lunge and counter, break the sprite's line of sight behind a boulder,
// or spend a stone to startle a charge before it lands.

export const ENEMY_TYPES = {
  goat: { glyph: 'g', name: 'Rock Goat', hp: 5, dmg: 3 },
  wolf: { glyph: 'w', name: 'Frost Wolf', hp: 6, dmg: 3 },
  bat: { glyph: 'v', name: 'Cave Bat', hp: 3, dmg: 1 },
  sprite: { glyph: 's', name: 'Scree Sprite', hp: 4, dmg: 2 },
  beast: { glyph: 'M', name: 'Mountain Beast', hp: 14, dmg: 4 },
};

export function makeEnemy(kind, x, y) {
  const t = ENEMY_TYPES[kind];
  return { kind, glyph: t.glyph, name: t.name, x, y, hp: t.hp, maxHp: t.hp, dmg: t.dmg, stunned: 0, intent: null, fleeing: false };
}

export function distance(a, b) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

const BLOCKERS = new Set(['#', '^', 'T', 'B']);

/** Line of sight: boulders, pines and crags are cover — they break it. */
export function lineOfSight(tiles, a, b) {
  let x = a.x;
  let y = a.y;
  const dx = Math.sign(b.x - x);
  const dy = Math.sign(b.y - y);
  let guard = 0;
  while ((x !== b.x || y !== b.y) && guard++ < 40) {
    if (x !== b.x) x += dx;
    else if (y !== b.y) y += dy;
    if (x === b.x && y === b.y) break;
    if (BLOCKERS.has(tiles[y][x])) return false;
  }
  return true;
}

function aligned(e, p) {
  if (e.x === p.x) return { dx: 0, dy: Math.sign(p.y - e.y) };
  if (e.y === p.y) return { dx: Math.sign(p.x - e.x), dy: 0 };
  return null;
}

/**
 * Decide (and telegraph) what a beast will do next turn. The panel shows
 * this intent, so every ordinary encounter offers a readable choice.
 */
export function decideIntent(state, e) {
  const p = state.player;
  if (e.stunned > 0) return { kind: 'stunned', text: `${e.name} is stunned — strike it now!` };
  if (e.kind === 'beast' && e.fleeing) return { kind: 'flee', text: 'Beast fleeing for the gate — cut it off!' };
  const d = distance(e, p);
  if (e.kind === 'goat') {
    const line = aligned(e, p);
    if (line && d <= 4 && lineOfSight(state.tiles, e, p)) {
      const dir = line.dx === 1 ? 'east' : line.dx === -1 ? 'west' : line.dy === 1 ? 'south' : 'north';
      return { kind: 'charge', dx: line.dx, dy: line.dy, text: `Goat CHARGE ${dir}! Sidestep / brace (.) / stone (f).` };
    }
    return { kind: 'approach', text: 'Goat watches you, looking for a charge line.' };
  }
  if (e.kind === 'wolf') {
    if (d <= 2) return { kind: 'lunge', text: 'Wolf LUNGE! Brace (.) to counter, or move: take 3.' };
    return { kind: 'approach', text: 'Wolf circles closer, waiting for you to run.' };
  }
  if (e.kind === 'sprite') {
    if (d >= 2 && d <= 5 && lineOfSight(state.tiles, e, p)) {
      return { kind: 'throw', text: 'Sprite throws a rock! Break its line: cover (T/B/^).' };
    }
    return { kind: 'approach', text: 'Sprite hops for a clear shot.' };
  }
  if (e.kind === 'bat') {
    if (p.gear.has('lantern') && d <= 3) return { kind: 'flee', text: 'Bat shies from your lantern light.' };
    return { kind: 'approach', text: 'Bat flutters at your face.' };
  }
  if (e.kind === 'beast') {
    if (d <= 1) return { kind: 'maul', text: 'The Beast rears to MAUL — brace (.) or step away!' };
    return { kind: 'approach', text: 'The Beast stamps and snorts, guarding its lair.' };
  }
  return { kind: 'approach', text: '' };
}

function hurtPlayer(state, amount, source) {
  const p = state.player;
  let dmg = amount;
  if (p.braced) dmg = Math.max(1, dmg - 2);
  if (p.gear.has('shield')) dmg = Math.max(0, dmg - 1);
  p.hp -= dmg;
  state.log.push(`${source} hits you for ${dmg}.`);
  if (p.hp <= 0) state.pendingDeath = source;
}

function stepToward(state, e, tx, ty) {
  const options = [
    { x: e.x + Math.sign(tx - e.x), y: e.y },
    { x: e.x, y: e.y + Math.sign(ty - e.y) },
    { x: e.x + Math.sign(tx - e.x), y: e.y + Math.sign(ty - e.y) },
  ];
  for (const o of options) {
    if (state.isPassableForEnemy(o.x, o.y)) {
      e.x = o.x;
      e.y = o.y;
      return true;
    }
  }
  return false;
}

/** Run one beast's telegraphed intent. */
export function executeIntent(state, e) {
  const p = state.player;
  const intent = e.intent || { kind: 'approach' };
  if (e.stunned > 0) {
    e.stunned--;
    return;
  }
  if (intent.kind === 'charge') {
    for (let i = 0; i < 3; i++) {
      const nx = e.x + intent.dx;
      const ny = e.y + intent.dy;
      if (nx === p.x && ny === p.y) {
        hurtPlayer(state, 3, 'The charging goat');
        return;
      }
      if (!state.isPassableForEnemy(nx, ny)) {
        e.stunned = 2;
        state.log.push('The goat crashes into the rock — stunned! Strike it!');
        return;
      }
      e.x = nx;
      e.y = ny;
    }
    return;
  }
  if (intent.kind === 'lunge') {
    if (distance(e, p) <= 1) {
      if (p.braced) {
        hurtPlayer(state, 1, 'The lunging wolf');
        e.hp -= 2;
        state.log.push('Your brace turns the lunge — you counter for 2!');
      } else if (p.movedLastTurn) {
        hurtPlayer(state, 3, 'The lunging wolf');
      } else {
        hurtPlayer(state, 2, 'The lunging wolf');
      }
    } else {
      stepToward(state, e, p.x, p.y);
    }
    return;
  }
  if (intent.kind === 'throw') {
    if (lineOfSight(state.tiles, e, p) && distance(e, p) <= 5) {
      hurtPlayer(state, 2, "The sprite's rock");
    } else {
      state.log.push("The sprite's rock clatters off your cover.");
    }
    return;
  }
  if (intent.kind === 'maul') {
    if (distance(e, p) <= 1) hurtPlayer(state, 4, 'The Mountain Beast');
    return;
  }
  if (intent.kind === 'flee') {
    if (e.kind === 'beast') {
      stepToward(state, e, state.exit.x, state.exit.y);
      if (e.x === state.exit.x && e.y === state.exit.y) state.beastDrivenOut = true;
    } else {
      stepToward(state, e, e.x + (e.x - p.x), e.y + (e.y - p.y));
    }
    return;
  }
  // approach: close in, then bite.
  if (distance(e, p) <= 1) {
    hurtPlayer(state, e.dmg, `The ${e.name.toLowerCase()}`);
    return;
  }
  if (e.kind === 'bat' && state.rng.chance(0.4)) {
    const nx = e.x + state.rng.int(-1, 1);
    const ny = e.y + state.rng.int(-1, 1);
    if (state.isPassableForEnemy(nx, ny)) {
      e.x = nx;
      e.y = ny;
    }
    return;
  }
  stepToward(state, e, p.x, p.y);
}

/** The adventurer's bump attack. A stunned beast takes the worse of it. */
export function playerAttack(state, e) {
  const p = state.player;
  let dmg = p.gear.has('sword') ? 3 : 2;
  if (p.stamina <= 0) dmg = 1;
  if (e.stunned > 0) dmg += 2;
  p.stamina = Math.max(0, p.stamina - 2);
  e.hp -= dmg;
  state.log.push(`You hit the ${e.name.toLowerCase()} for ${dmg}.`);
  if (e.kind === 'beast' && e.hp <= 5 && e.hp > 0 && !e.fleeing) {
    e.fleeing = true;
    state.log.push('The Beast breaks and flees for the gate!');
  }
}

/** Throw a stone (f): 2 damage at range, and it startles a charging goat. */
export function throwStone(state) {
  const p = state.player;
  if (p.stones <= 0) {
    state.log.push('No stones left. Pebble piles (o) refill your pouch.');
    return false;
  }
  const targets = state.enemies
    .filter((e) => e.hp > 0 && distance(e, p) <= 4 && lineOfSight(state.tiles, p, e))
    .sort((a, b) => distance(a, p) - distance(b, p));
  if (!targets.length) {
    state.log.push('No beast in stone range with a clear line.');
    return false;
  }
  const e = targets[0];
  p.stones--;
  p.stamina = Math.max(0, p.stamina - 1);
  e.hp -= 2;
  state.log.push(`Your stone cracks the ${e.name.toLowerCase()} for 2.`);
  if (e.intent && e.intent.kind === 'charge') {
    e.intent = { kind: 'approach', text: 'Startled, the goat forgets its charge.' };
    state.log.push('Startled, the goat forgets its charge!');
  }
  if (e.kind === 'beast' && e.hp <= 5 && e.hp > 0 && !e.fleeing) {
    e.fleeing = true;
    state.log.push('The Beast breaks and flees for the gate!');
  }
  return true;
}
