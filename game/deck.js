// deck.js — pure card logic for Kestrel Dive: the 30-card deck, seeded
// shuffling, dealing, follow-suit legality, and trick resolution.
// No DOM access here, so this module can be unit-tested under Node.

export const SUITS = ['wind', 'stone', 'sun'];

export const SUIT_NAMES = {
  wind: 'Wind',
  stone: 'Stone',
  sun: 'Sun',
};

export const MIN_RANK = 1;
export const MAX_RANK = 10;
export const HAND_SIZE = 9;
export const TRICKS_PER_MATCH = 9;
export const DIVE_BONUS_MIN_RANK = 9;

/**
 * A small deterministic PRNG (mulberry32). The same seed always produces the
 * same match, which the screenshot staging and the automated tests rely on.
 */
export function createRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Build the full 30-card deck: 3 suits x ranks 1-10, in a fixed order. */
export function buildDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (let rank = MIN_RANK; rank <= MAX_RANK; rank++) {
      deck.push({ id: `${suit}-${rank}`, suit, rank });
    }
  }
  return deck;
}

/** Fisher-Yates shuffle driven by the supplied rng. Returns a new array. */
export function shuffleDeck(deck, rng) {
  const shuffled = deck.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/**
 * Deal a match from a shuffled deck: 9 cards to the player, 9 to the AI,
 * then one card flipped face up whose suit becomes trump. The remaining
 * 11 cards are the reserve used by Sudden Dive tie-breaks.
 */
export function dealMatch(rng) {
  const deck = shuffleDeck(buildDeck(), rng);
  const playerHand = deck.slice(0, HAND_SIZE);
  const aiHand = deck.slice(HAND_SIZE, HAND_SIZE * 2);
  const trumpCard = deck[HAND_SIZE * 2];
  const reserve = deck.slice(HAND_SIZE * 2 + 1);
  return { playerHand, aiHand, trumpCard, trumpSuit: trumpCard.suit, reserve };
}

/**
 * The cards `hand` may legally play. The leader may play anything; the
 * follower must follow the led suit when they hold it, otherwise any card.
 */
export function legalMovesFor(hand, ledCard) {
  if (!ledCard) return hand.slice();
  const following = hand.filter((card) => card.suit === ledCard.suit);
  return following.length > 0 ? following : hand.slice();
}

export function isLegalMove(hand, ledCard, card) {
  return legalMovesFor(hand, ledCard).some((legal) => legal.id === card.id);
}

/**
 * Decide a completed trick. The highest trump wins; with no trump played,
 * the highest card of the led suit wins (an off-suit non-trump never wins).
 * Returns 'leader' or 'follower'.
 */
export function trickWinner(ledCard, followCard, trumpSuit) {
  const ledIsTrump = ledCard.suit === trumpSuit;
  const followIsTrump = followCard.suit === trumpSuit;
  if (followIsTrump && !ledIsTrump) return 'follower';
  if (ledIsTrump && !followIsTrump) return 'leader';
  if (followCard.suit !== ledCard.suit) return 'leader';
  return followCard.rank > ledCard.rank ? 'follower' : 'leader';
}

/**
 * Points for winning a trick: 1 point, plus a 1-point Dive bonus when the
 * trick contains a rank 9 or 10.
 */
export function trickPoints(ledCard, followCard) {
  const hasDiveCard =
    ledCard.rank >= DIVE_BONUS_MIN_RANK || followCard.rank >= DIVE_BONUS_MIN_RANK;
  return { points: hasDiveCard ? 2 : 1, diveBonus: hasDiveCard };
}

/**
 * Compare two Sudden Dive cards. Trump beats non-trump; otherwise the
 * higher rank wins. Returns 'player', 'ai', or 'tie' for an exact tie
 * (same rank, both trump or both non-trump), which must be redrawn.
 */
export function suddenDiveWinner(playerCard, aiCard, trumpSuit) {
  const playerIsTrump = playerCard.suit === trumpSuit;
  const aiIsTrump = aiCard.suit === trumpSuit;
  if (playerIsTrump !== aiIsTrump) return playerIsTrump ? 'player' : 'ai';
  if (playerCard.rank === aiCard.rank) return 'tie';
  return playerCard.rank > aiCard.rank ? 'player' : 'ai';
}

/** Display order for a hand: non-trump suits first, trump last, ranks rising. */
export function sortHandForDisplay(hand, trumpSuit) {
  const suitOrder = SUITS.filter((suit) => suit !== trumpSuit).concat(trumpSuit);
  return hand.slice().sort((a, b) => {
    const bySuit = suitOrder.indexOf(a.suit) - suitOrder.indexOf(b.suit);
    return bySuit !== 0 ? bySuit : a.rank - b.rank;
  });
}

export function removeCardFromHand(hand, cardId) {
  const index = hand.findIndex((card) => card.id === cardId);
  if (index === -1) return null;
  return hand.splice(index, 1)[0];
}

export function describeCard(card) {
  return `${SUIT_NAMES[card.suit]} ${card.rank}`;
}
