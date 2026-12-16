// render.js — draws the pass as ASCII and the panel that makes it legible
// at a glance: seed, region, quest, the true clue, gear, and each beast's
// telegraphed intent. Pure text glyphs — the art is the alphabet.

import { GEAR, GATES, gearName } from './gear.js';
import { questStatus } from './quests.js';
import { regionAt, REGION_NAMES, DARK_REGIONS } from './state.js';

const GLYPH_CLASS = {
  '@': 'player', '#': 'wall', '^': 'crag', T: 'pine', B: 'boulder',
  '.': 'floor', ',': 'scree', ':': 'cave', '=': 'ice', '~': 'water',
  '%': 'chasm', '+': 'gate', '?': 'clue', '*': 'relic', X: 'shrine',
  E: 'exit', c: 'cracked', R: 'rubble',
  g: 'goat', w: 'wolf', v: 'bat', s: 'sprite', M: 'beast',
  r: 'gear', k: 'gear', C: 'gear', L: 'gear', p: 'gear', b: 'gear',
  '/': 'gear', ')': 'gear', '+': 'gate',
};

function esc(ch) {
  return ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch;
}

function bar(value, max, width) {
  const filled = Math.max(0, Math.min(width, Math.round((value / max) * width)));
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

/** The ASCII map: one glyph per tile, the adventurer as @, gear and beasts in place. */
export function renderMap(state) {
  const p = state.player;
  const region = regionAt(p.x, p.y);
  const dark = DARK_REGIONS.has(region) && !p.gear.has('lantern');
  const itemGlyph = new Map(state.items.map((i) => [`${i.x},${i.y}`, GEAR[i.gear].glyph]));
  const foeGlyph = new Map(state.enemies.filter((e) => e.hp > 0).map((e) => [`${e.x},${e.y}`, e]));
  const lines = [];
  for (let y = 0; y < state.tiles.length; y++) {
    let line = '';
    for (let x = 0; x < state.tiles[y].length; x++) {
      let glyph = state.tiles[y][x];
      let cls = GLYPH_CLASS[glyph] || 'floor';
      const key = `${x},${y}`;
      if (itemGlyph.has(key)) {
        glyph = itemGlyph.get(key);
        cls = glyph === '+' ? 'poultice' : glyph === 'o' ? 'pebbles' : 'gear';
      }
      if (foeGlyph.has(key)) {
        const foe = foeGlyph.get(key);
        glyph = foe.glyph;
        cls = GLYPH_CLASS[glyph] || 'beast';
        if (foe.stunned > 0) cls += ' stunned';
      }
      if (x === p.x && y === p.y) {
        glyph = '@';
        cls = 'player';
      }
      if (dark && Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) > 2 && regionAt(x, y) === region) {
        glyph = ' ';
        cls = 'dark';
      }
      line += `<span class="${cls}">${esc(glyph)}</span>`;
    }
    lines.push(line);
  }
  return lines.join('\n');
}

function gearLines(state) {
  const p = state.player;
  const needed = state.quest.gates.map((g) => GATES[g].gear);
  const rows = needed.map((id) => {
    const have = p.gear.has(id);
    return `<div class="gear-row ${have ? 'have' : 'need'}">${have ? '[x]' : '[ ]'} ${gearName(id)} — ${GEAR[id].desc}</div>`;
  });
  const extras = [...p.gear].filter((id) => !needed.includes(id));
  if (extras.length) rows.push(`<div class="gear-row have">Also carried: ${extras.map(gearName).join(', ')}</div>`);
  return rows.join('');
}

function intentLines(state) {
  const dist = (e) => Math.max(Math.abs(e.x - state.player.x), Math.abs(e.y - state.player.y));
  const near = state.enemies
    .filter((e) => e.hp > 0 && e.intent && dist(e) <= 6)
    .sort((a, b) => dist(a) - dist(b))
    .slice(0, 2);
  if (!near.length) return '<div class="intent calm">No beast near. The pass is quiet — for now.</div>';
  return near.map((e) => `<div class="intent warn">⚠ ${e.intent.text} <span class="hp">[${e.name} ${e.hp}/${e.maxHp}]</span></div>`).join('');
}

/** The side panel: everything a glance needs — seed, region, quest, clue, gear, intent. */
export function renderPanel(state) {
  const p = state.player;
  const region = regionAt(p.x, p.y);
  const clue = state.quest.clueRead
    ? `<div class="clue">${state.clueString}</div>`
    : '<div class="clue unread">Clue: unread — find the clue stone (?) low in the pass and press e. It always tells the truth.</div>';
  const storm = state.phase === 'return' ? `<div class="storm">${state.stormNote}</div>` : '';
  return `
    <div class="panel-title">WHEN THE MOUNTAIN CALLS</div>
    <div class="row"><span>Seed</span><b>${state.seed}</b><span>Turn</span><b>${state.turn}</b><span>Region</span><b>${region}/9 ${REGION_NAMES[region - 1]}</b></div>
    <div class="row"><span>HP</span><b class="hpbar">${bar(p.hp, p.maxHp, 10)} ${Math.max(0, p.hp)}/${p.maxHp}</b><span>Stam</span><b class="stbar">${bar(p.stamina, p.maxStamina, 8)} ${p.stamina}</b></div>
    <div class="row"><span>Stones (f)</span><b>${p.stones}</b><span>Poultices (q)</span><b>${p.poultices}</b><span>Seen</span><b>${state.visited.size}/9 regions</b></div>
    <div class="quest"><span>QUEST — ${state.quest.label}</span><div>${questStatus(state.quest, state.phase)}</div></div>
    ${clue}
    <div class="gear-head">GEAR — the pass is crossed by what you carry</div>
    ${gearLines(state)}
    ${storm}
    <div class="intent-head">BEAST INTENT — choose your answer</div>
    ${intentLines(state)}
  `;
}

/** The run's outcome report, shown when death or victory ends the run. */
export function renderOutcome(state) {
  const o = state.outcome;
  if (!o) return '';
  const gear = o.gear.length ? o.gear.map(gearName).join(', ') : 'none';
  return `
    <div class="outcome-box">
      <div class="outcome-title">${o.won ? '★ RUN COMPLETE — THE MOUNTAIN LETS YOU GO' : '☠ RUN ENDED — THE MOUNTAIN KEEPS ITS OWN'}</div>
      <div class="outcome-line">${o.line}</div>
      <div class="outcome-grid">
        <div>Outcome</div><b>${o.won ? 'Victory — deed done, home safe' : 'Death — the run is over'}</b>
        <div>Quest</div><b>${o.quest} — ${o.questDone ? 'completed' : 'unfinished'}</b>
        <div>Seed</div><b>${o.seed}</b>
        <div>Turns taken</div><b>${o.turns}</b>
        <div>Regions visited</div><b>${o.regionsVisited}/9</b>
        <div>Gear carried</div><b>${gear}</b>
        <div>HP remaining</div><b>${o.hpLeft}</b>
      </div>
      <div class="outcome-next">Press <b>N</b> for the next seed · <b>R</b> to retry this seed</div>
    </div>`;
}

/** Paint the whole screen: map, panel, log, outcome. */
export function render(state, els) {
  els.map.innerHTML = renderMap(state);
  els.panel.innerHTML = renderPanel(state);
  els.log.innerHTML = state.log.slice(-3).map((l) => `<div>${l}</div>`).join('');
  els.outcome.innerHTML = renderOutcome(state);
  els.outcome.style.display = state.outcome ? 'flex' : 'none';
  const region = regionAt(state.player.x, state.player.y);
  els.status.textContent = `Region ${region} of 9, ${REGION_NAMES[region - 1]}. HP ${Math.max(0, state.player.hp)}. Quest: ${state.quest.label}.`;
}
