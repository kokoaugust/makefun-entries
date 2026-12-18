// ai.js — the Kestrel Dive opponent. A readable heuristic (so a human can
// learn to outplay it), softened by a difficulty-scaled chance of playing a
// random legal card instead. Pure functions, testable under Node.

import { legalMovesFor, trickWinner } from './deck.js';

/** Chance the AI plays a random legal card instead of its heuristic move. */
export const DIFFICULTY_MISTAKE_RATES = {
  easy: 0.3,
  normal: 0.15,
  hard: 0,
};

export const DIFFICULTY_NAMES = {
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
};

/** How much a trump's rank is discounted when valuing a lead, so high trumps are saved to win tricks. */
const TRUMP_LEAD_DISCOUNT = 3;

function highestCardOfSuit(hand, suit) {
  let best = null;
  for (const card of hand) {
    if (card.suit === suit && (best === null || card.rank > best.rank)) best = card;
  }
  return best;
}

function lowestCard(cards) {
  return cards.reduce((best, card) => (card.rank < best.rank ? card : best));
}

/**
 * Lead choice: the highest card of the longest suit in hand. Ties between
 * suits are broken by the discounted value of each suit's highest card
 * (trump counts 3 less), which keeps high trumps back for winning tricks.
 */
export function chooseAiLead(hand, trumpSuit) {
  const suitsInHand = [...new Set(hand.map((card) => card.suit))];
  let chosen = null;
  let chosenLength = -1;
  let chosenValue = -Infinity;
  for (const suit of suitsInHand) {
    const length = hand.filter((card) => card.suit === suit).length;
    const top = highestCardOfSuit(hand, suit);
    const value = top.rank - (suit === trumpSuit ? TRUMP_LEAD_DISCOUNT : 0);
    if (length > chosenLength || (length === chosenLength && value > chosenValue)) {
      chosen = top;
      chosenLength = length;
      chosenValue = value;
    }
  }
  return chosen;
}

/**
 * Follow choice: win as cheaply as possible (lowest winning non-trump first,
 * then lowest winning trump). When the trick cannot be won, shed the lowest
 * non-trump; with only trumps left, shed the lowest trump.
 */
export function chooseAiFollow(hand, ledCard, trumpSuit) {
  const legal = legalMovesFor(hand, ledCard);
  const winners = legal.filter(
    (card) => trickWinner(ledCard, card, trumpSuit) === 'follower',
  );
  if (winners.length > 0) {
    const nonTrumpWinners = winners.filter((card) => card.suit !== trumpSuit);
    return lowestCard(nonTrumpWinners.length > 0 ? nonTrumpWinners : winners);
  }
  const nonTrumps = legal.filter((card) => card.suit !== trumpSuit);
  return lowestCard(nonTrumps.length > 0 ? nonTrumps : legal);
}

/** The heuristic move with no mistakes — also used as the test "skilled player". */
export function chooseHeuristicCard(hand, ledCard, trumpSuit) {
  return ledCard
    ? chooseAiFollow(hand, ledCard, trumpSuit)
    : chooseAiLead(hand, trumpSuit);
}

/**
 * The AI's move for this turn: with probability `mistakeRate` a random legal
 * card, otherwise the heuristic move.
 */
export function chooseAiCard(hand, ledCard, trumpSuit, rng, mistakeRate) {
  const legal = legalMovesFor(hand, ledCard);
  if (legal.length === 0) return null;
  if (mistakeRate > 0 && rng() < mistakeRate) {
    return legal[Math.floor(rng() * legal.length)];
  }
  return chooseHeuristicCard(hand, ledCard, trumpSuit);
}
