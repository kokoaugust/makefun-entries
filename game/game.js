// game.js — the Kestrel Dive match state machine: tricks, scoring, the
// Sudden Dive tie-break, and match end. Pure logic over plain state objects;
// the UI layer (ui.js) renders state and forwards player input here.

import {
  TRICKS_PER_MATCH,
  createRng,
  dealMatch,
  isLegalMove,
  removeCardFromHand,
  shuffleDeck,
  suddenDiveWinner,
  trickPoints,
  trickWinner,
} from './deck.js';
import { DIFFICULTY_MISTAKE_RATES, chooseAiCard } from './ai.js';

export const PLAYER = 'player';
export const AI = 'ai';

export function otherSide(side) {
  return side === PLAYER ? AI : PLAYER;
}

/**
 * Start a fresh match. The AI leads the first trick; after that, each
 * trick's winner leads the next. `seed` makes the whole match reproducible.
 */
export function createMatch({ seed = 1, difficulty = 'normal' } = {}) {
  const rng = createRng(seed);
  const dealt = dealMatch(rng);
  return {
    seed,
    difficulty,
    mistakeRate: DIFFICULTY_MISTAKE_RATES[difficulty] ?? DIFFICULTY_MISTAKE_RATES.normal,
    rng,
    phase: 'playing', // 'playing' | 'sudden' | 'finished'
    playerHand: dealt.playerHand,
    aiHand: dealt.aiHand,
    trumpCard: dealt.trumpCard,
    trumpSuit: dealt.trumpSuit,
    reserve: dealt.reserve,
    usedSuddenCards: [],
    scores: { player: 0, ai: 0 },
    tricksWon: { player: 0, ai: 0 },
    trickNumber: 1,
    leader: AI,
    turn: AI,
    currentTrick: { ledCard: null, ledBy: null, followCard: null },
    lastTrick: null, // { ledCard, followCard, ledBy, winner, points, diveBonus }
    sudden: null, // { rounds: [{ playerCard, aiCard, result }], winner }
    winner: null,
    endReason: null, // 'score' | 'sudden-dive'
  };
}

export function handOf(state, side) {
  return side === PLAYER ? state.playerHand : state.aiHand;
}

/** The card currently led in this trick, or null when the leader is to play. */
export function ledCardOf(state) {
  return state.currentTrick.ledCard;
}

/**
 * Play `cardId` for `side`. Validates turn order and follow-suit legality;
 * returns an event describing what happened so the UI can animate it.
 * Illegal plays return { ok: false, reason } and leave state untouched.
 */
export function playCard(state, side, cardId) {
  if (state.phase !== 'playing') return { ok: false, reason: 'match-not-playing' };
  if (state.turn !== side) return { ok: false, reason: 'not-your-turn' };
  const hand = handOf(state, side);
  const card = hand.find((candidate) => candidate.id === cardId);
  if (!card) return { ok: false, reason: 'card-not-in-hand' };
  if (!isLegalMove(hand, state.currentTrick.ledCard, card)) {
    return { ok: false, reason: 'must-follow-suit' };
  }

  removeCardFromHand(hand, cardId);

  if (state.currentTrick.ledCard === null) {
    state.currentTrick.ledCard = card;
    state.currentTrick.ledBy = side;
    state.turn = otherSide(side);
    return { ok: true, type: 'led', side, card };
  }

  state.currentTrick.followCard = card;
  return resolveTrick(state);
}

/** Score a completed trick, hand the lead to its winner, and advance the match. */
function resolveTrick(state) {
  const { ledCard, followCard, ledBy } = state.currentTrick;
  const winnerSide = trickWinner(ledCard, followCard, state.trumpSuit) === 'leader'
    ? ledBy
    : otherSide(ledBy);
  const { points, diveBonus } = trickPoints(ledCard, followCard);

  state.scores[winnerSide] += points;
  state.tricksWon[winnerSide] += 1;
  state.lastTrick = { ledCard, followCard, ledBy, winner: winnerSide, points, diveBonus };
  state.currentTrick = { ledCard: null, ledBy: null, followCard: null };

  if (state.trickNumber >= TRICKS_PER_MATCH) {
    finishRegulation(state);
  } else {
    state.trickNumber += 1;
    state.leader = winnerSide;
    state.turn = winnerSide;
  }
  return { ok: true, type: 'trick-complete', winner: winnerSide, points, diveBonus };
}

/** After 9 tricks: higher score wins; a tie goes to Sudden Dive. */
function finishRegulation(state) {
  if (state.scores.player === state.scores.ai) {
    state.phase = 'sudden';
    state.sudden = { rounds: [], winner: null };
    state.turn = null;
  } else {
    state.phase = 'finished';
    state.winner = state.scores.player > state.scores.ai ? PLAYER : AI;
    state.endReason = 'score';
    state.turn = null;
  }
}

function drawSuddenCard(state) {
  if (state.reserve.length === 0) {
    // Reserve exhausted mid-tie-break: reshuffle the spent Sudden Dive cards.
    state.reserve = shuffleDeck(state.usedSuddenCards, state.rng);
    state.usedSuddenCards = [];
  }
  const card = state.reserve.pop();
  state.usedSuddenCards.push(card);
  return card;
}

/**
 * One Sudden Dive round: each side draws a reserve card. Trump beats
 * non-trump, higher rank wins, an exact tie redraws. Sets the match winner
 * as soon as a round is decisive. Returns the round record.
 */
export function playSuddenDiveRound(state) {
  if (state.phase !== 'sudden') return null;
  const playerCard = drawSuddenCard(state);
  const aiCard = drawSuddenCard(state);
  const result = suddenDiveWinner(playerCard, aiCard, state.trumpSuit);
  const round = { playerCard, aiCard, result };
  state.sudden.rounds.push(round);
  if (result !== 'tie') {
    state.sudden.winner = result;
    state.winner = result;
    state.phase = 'finished';
    state.endReason = 'sudden-dive';
  }
  return round;
}

/** Let the AI take its turn (lead or follow) through the normal play path. */
export function playAiTurn(state) {
  if (state.phase !== 'playing' || state.turn !== AI) return { ok: false, reason: 'not-ai-turn' };
  const card = chooseAiCard(
    state.aiHand,
    state.currentTrick.ledCard,
    state.trumpSuit,
    state.rng,
    state.mistakeRate,
  );
  return playCard(state, AI, card.id);
}

/**
 * Test hook: force the match into a tied Sudden Dive so the tie-break path
 * can be exercised on demand (used by the automated tests and shot staging).
 */
export function forceTieForTest(state) {
  const tiedScore = Math.max(state.scores.player, state.scores.ai, 5);
  state.scores = { player: tiedScore, ai: tiedScore };
  state.trickNumber = TRICKS_PER_MATCH;
  state.currentTrick = { ledCard: null, ledBy: null, followCard: null };
  state.phase = 'sudden';
  state.sudden = { rounds: [], winner: null };
  state.turn = null;
  state.winner = null;
  state.endReason = null;
  return state;
}
