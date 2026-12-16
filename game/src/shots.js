// shots.js — stages the four screenshot scenes (?shot=cover|encounter|return|outcome).
// Each scene is a real run state, built with the game's own modules and
// rendered by the game's own renderer — nothing is drawn by hand.

import { createRun, refreshIntents, triggerReturn } from './state.js';
import { regionCenter } from './world.js';
import { makeEnemy } from './combat.js';

function runWithQuest(type) {
  for (let seed = 1; seed < 200; seed++) {
    const state = createRun(seed);
    if (state.quest.type === type) return state;
  }
  return createRun(7);
}

function placePlayer(state, regionId, dx = 0, dy = 0) {
  const c = regionCenter(regionId);
  state.player.x = c.x + dx;
  state.player.y = c.y + dy;
  state.visited.add(regionId);
}

function clearFoesNear(state, radius) {
  state.enemies = state.enemies.filter(
    (e) => Math.max(Math.abs(e.x - state.player.x), Math.abs(e.y - state.player.y)) > radius,
  );
}

/** Cover: the climb under way — clue read, first gear in hand, a goat sizing you up. */
function stageCover() {
  const state = runWithQuest('relic');
  state.quest.clueRead = true;
  placePlayer(state, 2, -2, 0);
  state.player.gear.add('rope');
  state.player.gear.add('cloak');
  state.player.stones = 4;
  state.turn = 23;
  state.visited = new Set([1, 2]);
  clearFoesNear(state, 6);
  state.enemies.push(makeEnemy('goat', state.player.x + 4, state.player.y));
  state.enemies.push(makeEnemy('sprite', state.player.x + 3, state.player.y + 2));
  state.log = [
    'Took the Rope (r) — Cross chasms (%).',
    state.clueString,
    'The Pine Steps smell of resin. Something paws the scree ahead…',
  ];
  refreshIntents(state);
  return state;
}

/** Encounter: an ordinary fight with a telegraphed choice — charge, lunge, or rock. */
function stageEncounter() {
  const state = runWithQuest('beast');
  state.quest.clueRead = true;
  placePlayer(state, 3, -1, 0);
  state.player.gear.add('sword');
  state.player.gear.add('crampons');
  state.player.hp = 14;
  state.player.stamina = 6;
  state.turn = 41;
  state.visited = new Set([1, 2, 3]);
  clearFoesNear(state, 7);
  const goat = makeEnemy('goat', state.player.x + 4, state.player.y);
  const wolf = makeEnemy('wolf', state.player.x - 2, state.player.y + 1);
  const sprite = makeEnemy('sprite', state.player.x + 2, state.player.y - 2);
  state.enemies.push(goat, wolf, sprite);
  state.log = [
    'You hit the rock goat for 3.',
    'The wolf circles to your flank.',
    'Three beasts, three answers. Choose well.',
  ];
  refreshIntents(state);
  return state;
}

/** Return: the deed is done and the pass has changed — rockfall, storm beasts, snow. */
function stageReturn() {
  const state = runWithQuest('relic');
  state.quest.clueRead = true;
  state.quest.objectiveDone = true;
  placePlayer(state, 5, 0, 0);
  state.player.gear.add('rope');
  state.player.gear.add('crampons');
  state.player.gear.add('cloak');
  state.player.gear.add('sword');
  state.player.hp = 11;
  state.player.stones = 2;
  state.turn = 96;
  state.visited = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  state.tiles[state.target.y][state.target.x] = '.';
  triggerReturn(state);
  clearFoesNear(state, 2);
  state.enemies.push(makeEnemy('wolf', state.player.x + 3, state.player.y - 1));
  state.log = [
    'You lift the relic! It hums against your palm. Now — back to the gate!',
    state.stormNote,
    'Rockfall seals the old road. The side path it is.',
  ];
  refreshIntents(state);
  return state;
}

/** Outcome: death ends the run, and the run reports how it went. */
function stageOutcome() {
  const state = runWithQuest('curse');
  state.quest.clueRead = true;
  placePlayer(state, 6, 1, 0);
  state.player.gear.add('rope');
  state.player.gear.add('lantern');
  state.player.gear.add('shield');
  state.player.hp = 0;
  state.turn = 67;
  state.visited = new Set([1, 2, 3, 4, 5, 6]);
  state.phase = 'done';
  state.outcome = {
    won: false,
    line: 'Death ends the run: the cave bats in Echo Caves.',
    quest: state.quest.label,
    questDone: false,
    seed: state.seed,
    turns: 67,
    regionsVisited: 6,
    gear: ['rope', 'lantern', 'shield'],
    hpLeft: 0,
  };
  state.log = ['The cave bats hit you for 1.', 'Darkness takes the lantern light.'];
  refreshIntents(state);
  return state;
}

const STAGES = { cover: stageCover, encounter: stageEncounter, return: stageReturn, outcome: stageOutcome };

/** Build the staged run for a screenshot name, or null for normal play. */
export function stageShot(name) {
  return STAGES[name] ? STAGES[name]() : null;
}
