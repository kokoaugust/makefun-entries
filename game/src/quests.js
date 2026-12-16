// quests.js — the one quest each seed sets, and the true clue that answers it.
// Every seed deals exactly one quest: recover a relic, break a curse, or
// drive out a beast. The clue stone always tells the truth about the gear
// the way demands and where that gear lies.

import { GATES, gearName } from './gear.js';

export const QUEST_TYPES = ['relic', 'curse', 'beast'];

export const QUEST_LABELS = {
  relic: 'Recover the Relic',
  curse: 'Break the Curse',
  beast: 'Drive Out the Beast',
};

export const QUEST_GOALS = {
  relic: 'Take the relic (*) and carry it back to the Foothill Gate (E).',
  curse: 'Reach the cursed shrine (X) and break the curse, then return to the gate (E).',
  beast: 'Drive the mountain beast (M) out of the pass, then return to the gate (E).',
};

/**
 * Deal the seed's quest: a type, a target region in the high pass, and the
 * two gates on the way — always the chasm, plus one seeded danger.
 */
export function makeQuest(rng) {
  const type = rng.pick(QUEST_TYPES);
  const targetRegion = type === 'beast' ? 9 : rng.pick([8, 9, 9]);
  const secondGate = rng.pick(['ice', 'cold', 'dark']);
  return {
    type,
    label: QUEST_LABELS[type],
    goal: QUEST_GOALS[type],
    targetRegion,
    gates: ['chasm', secondGate],
    objectiveDone: false,
    clueRead: false,
    channel: 0,
  };
}

/**
 * The true clue, carved on the clue stone. It names both gates, the gear
 * each demands, and the region where that gear waits. It never lies.
 */
export function clueText(quest, gearSpots, regionNames) {
  const parts = quest.gates.map((gateId) => {
    const gate = GATES[gateId];
    const spot = gearSpots[gate.gear];
    const where = spot ? `in ${regionNames[spot.region - 1]}` : 'somewhere below';
    return `${gate.hazard} — take the ${gearName(gate.gear)} ${where}`;
  });
  const deed = {
    relic: 'the relic sleeps',
    curse: 'the cursed shrine stands',
    beast: 'the beast lairs',
  }[quest.type];
  return `True clue: ${deed} in ${regionNames[quest.targetRegion - 1]}. The way is barred by ${parts.join('; and by ')}.`;
}

/** One-line quest status for the panel. */
export function questStatus(quest, phase) {
  if (phase === 'done') return quest.objectiveDone ? 'Quest complete — the deed is done.' : 'The quest died with you.';
  if (quest.objectiveDone) return 'Deed done — return to the Foothill Gate (E)!';
  if (quest.type === 'curse' && quest.channel > 0) return `Breaking the curse… ${quest.channel}/3`;
  return quest.goal;
}
