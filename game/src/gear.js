// gear.js — the gear catalogue and the dangers each piece gates.
// The pass is crossed by what you carry: rope for chasms, crampons for ice,
// a warm cloak against the cold, a lantern for the dark.

export const GEAR = {
  rope: { glyph: 'r', name: 'Rope', desc: 'Cross chasms (%)' },
  crampons: { glyph: 'k', name: 'Crampons', desc: 'Walk ice (=) safely' },
  cloak: { glyph: 'C', name: 'Warm Cloak', desc: 'No cold damage' },
  lantern: { glyph: 'L', name: 'Lantern', desc: 'Light the caves; bats keep back' },
  pickaxe: { glyph: 'p', name: 'Pickaxe', desc: 'Break cracked rock (c) and rubble (R)' },
  bell: { glyph: 'b', name: 'Bronze Bell', desc: 'Break a curse at once; startles beasts' },
  sword: { glyph: '/', name: 'Short Sword', desc: 'Attacks deal 3 damage' },
  shield: { glyph: ')', name: 'Round Shield', desc: 'Take 1 less damage' },
  poultice: { glyph: '+', name: 'Herb Poultice', desc: 'Press q: heal 6 HP' },
  pebbles: { glyph: 'o', name: 'Pebble Pile', desc: '+3 stones to throw (f)' },
};

// Each danger in the pass names the gear that answers it. A seed's quest is
// gated by the chasm plus one of these, and the true clue names both.
export const GATES = {
  chasm: { gear: 'rope', hazard: 'a chasm (%)', tile: '%' },
  ice: { gear: 'crampons', hazard: 'glare ice (=)', tile: '=' },
  cold: { gear: 'cloak', hazard: 'killing cold', tile: null },
  dark: { gear: 'lantern', hazard: 'the dark caves', tile: null },
};

/** True when the adventurer carries the gear a gate demands. */
export function hasGear(player, gearId) {
  return player.gear.has(gearId);
}

/** Display name for a gear id, for panels and the clue. */
export function gearName(gearId) {
  return GEAR[gearId] ? GEAR[gearId].name : gearId;
}
