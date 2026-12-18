// ui.js — Kestrel Dive presentation layer: renders match state to the DOM,
// forwards clicks and keys into the state machine (game.js), paces the AI
// turns with animation, and stages deterministic scenes for screenshots
// (?shot=title|table|win|loss&seed=N, then window.__shotReady = true).

import {
  SUITS,
  SUIT_NAMES,
  describeCard,
  legalMovesFor,
  sortHandForDisplay,
} from './deck.js';
import { DIFFICULTY_NAMES, chooseHeuristicCard } from './ai.js';
import {
  AI,
  PLAYER,
  createMatch,
  forceTieForTest,
  ledCardOf,
  playAiTurn,
  playCard,
  playSuddenDiveRound,
} from './game.js';

/* ---------------- suit artwork (colour + shape, readable small) ---------------- */

const SUIT_ICONS = {
  wind: `<svg viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"><path d="M6 17h22a6 6 0 1 0-6-6"/><path d="M4 27h30a6 6 0 1 1-6 6"/><path d="M8 37h14"/></g></svg>`,
  stone: `<svg viewBox="0 0 48 48" aria-hidden="true"><polygon points="24,5 41,15 41,33 24,43 7,33 7,15" fill="currentColor"/><polygon points="24,15 32,20 32,29 24,34 16,29 16,20" fill="#fdfcf7" opacity="0.85"/></svg>`,
  sun: `<svg viewBox="0 0 48 48" aria-hidden="true"><g stroke="currentColor" stroke-width="3.6" stroke-linecap="round"><line x1="24" y1="4" x2="24" y2="11"/><line x1="24" y1="37" x2="24" y2="44"/><line x1="4" y1="24" x2="11" y2="24"/><line x1="37" y1="24" x2="44" y2="24"/><line x1="10" y1="10" x2="15" y2="15"/><line x1="33" y1="33" x2="38" y2="38"/><line x1="38" y1="10" x2="33" y2="15"/><line x1="15" y1="33" x2="10" y2="38"/></g><circle cx="24" cy="24" r="8.5" fill="currentColor"/></svg>`,
};

function suitIcon(suit) {
  return SUIT_ICONS[suit];
}

/** Build the DOM element for one face-up card. */
function buildCardElement(card, trumpSuit) {
  const el = document.createElement('div');
  el.className = `card suit-${card.suit}${card.suit === trumpSuit ? ' is-trump' : ''}`;
  el.dataset.cardId = card.id;
  el.setAttribute('aria-label', describeCard(card));
  el.innerHTML =
    `<span class="corner tl"><span class="rank">${card.rank}</span>${suitIcon(card.suit)}</span>` +
    `<span class="center">${suitIcon(card.suit)}<span class="big-rank">${card.rank}</span></span>` +
    `<span class="corner br"><span class="rank">${card.rank}</span>${suitIcon(card.suit)}</span>`;
  return el;
}

function buildCardBackElement() {
  const el = document.createElement('div');
  el.className = 'card-back';
  el.setAttribute('aria-hidden', 'true');
  return el;
}

/* ---------------- page state ---------------- */

const params = new URLSearchParams(location.search);
const SHOT_MODE = params.get('shot');
const BASE_SEED = Number.parseInt(params.get('seed') ?? '', 10);

let chosenDifficulty = 'normal';
let state = null;
let matchToken = 0; // invalidates pending timers when a new match starts
let inputBusy = false; // true while animating / AI is moving
let resolvingTrick = false; // true while the completed trick is on display
let selectedLegalIndex = 0;
let matchCounter = 0;

const el = (id) => document.getElementById(id);

function showScreen(name) {
  for (const id of ['title-screen', 'game-screen', 'end-screen']) {
    el(id).classList.toggle('active', id === `${name}-screen`);
  }
}

function schedule(fn, ms) {
  const token = matchToken;
  setTimeout(() => {
    if (token === matchToken) fn();
  }, SHOT_MODE ? 0 : ms);
}

/* ---------------- rendering ---------------- */

function renderSuitLegend() {
  el('suit-legend').innerHTML = SUITS.map(
    (suit) =>
      `<span class="legend-item" style="color:var(--${suit})">${suitIcon(suit)}<span style="color:var(--ink)">${SUIT_NAMES[suit]}</span></span>`,
  ).join('');
}

function renderDifficultyRow() {
  const row = el('difficulty-row');
  row.innerHTML = '';
  for (const key of Object.keys(DIFFICULTY_NAMES)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `difficulty-btn${key === chosenDifficulty ? ' chosen' : ''}`;
    btn.textContent = DIFFICULTY_NAMES[key];
    btn.addEventListener('click', () => {
      chosenDifficulty = key;
      renderDifficultyRow();
    });
    row.appendChild(btn);
  }
}

function legalPlayerCards() {
  if (!state || state.phase !== 'playing' || state.turn !== PLAYER) return [];
  const legalIds = new Set(legalMovesFor(state.playerHand, ledCardOf(state)).map((c) => c.id));
  return sortHandForDisplay(state.playerHand, state.trumpSuit).filter((c) => legalIds.has(c.id));
}

function statusText() {
  if (!state) return '';
  if (state.phase === 'sudden') return 'Tie game — <span class="hint">Sudden Dive!</span> Drawing cards…';
  if (state.phase === 'finished') return '';
  if (resolvingTrick && state.lastTrick) {
    const last = state.lastTrick;
    const who = last.winner === PLAYER ? 'You win' : 'AI wins';
    return `${who} the trick! +${last.points}${last.diveBonus ? ' (Dive bonus)' : ''}`;
  }
  if (state.turn === AI) return 'AI is thinking…';
  const led = ledCardOf(state);
  if (!led) return 'Your turn — <span class="hint">lead a card</span>';
  const canFollow = state.playerHand.some((c) => c.suit === led.suit);
  return canFollow
    ? `Your turn — follow <span class="hint">${SUIT_NAMES[led.suit]}</span>`
    : `Your turn — no ${SUIT_NAMES[led.suit]}, play anything`;
}

function renderAll() {
  if (!state) return;
  el('score-player').textContent = state.scores.player;
  el('score-ai').textContent = state.scores.ai;
  el('trick-chip').textContent =
    state.phase === 'sudden' ? 'Sudden Dive' : `Trick ${Math.min(state.trickNumber, 9)}/9`;
  el('trump-chip').innerHTML =
    `<span style="color:var(--${state.trumpSuit})">${suitIcon(state.trumpSuit)}</span> Trump: ${SUIT_NAMES[state.trumpSuit]}`;
  el('status-line').innerHTML = statusText();

  el('ai-turn-flag').textContent = state.turn === AI ? '● to play' : '';
  el('player-turn-flag').textContent = state.turn === PLAYER ? '● your move' : '';
  el('ai-count').textContent = `${state.aiHand.length} cards`;
  el('player-count').textContent = `${state.playerHand.length} cards`;

  const aiHandEl = el('ai-hand');
  aiHandEl.innerHTML = '';
  for (let i = 0; i < state.aiHand.length; i++) aiHandEl.appendChild(buildCardBackElement());

  renderTrickSlots();

  const trumpSlot = el('trump-card-slot');
  trumpSlot.innerHTML = '';
  trumpSlot.appendChild(buildCardElement(state.trumpCard, state.trumpSuit));

  renderPlayerHand();
}

/** Cards currently shown in the trick area: the live trick, or the just-finished one while it is being swept. */
function trickDisplayCards() {
  if (state.phase === 'sudden' || (state.phase === 'finished' && state.endReason === 'sudden-dive')) {
    const rounds = state.sudden?.rounds ?? [];
    const last = rounds[rounds.length - 1];
    if (last) return { player: last.playerCard, ai: last.aiCard };
  }
  if (resolvingTrick && state.lastTrick) {
    const last = state.lastTrick;
    return last.ledBy === PLAYER
      ? { player: last.ledCard, ai: last.followCard }
      : { player: last.followCard, ai: last.ledCard };
  }
  const trick = state.currentTrick;
  if (!trick.ledCard) return { player: null, ai: null };
  return trick.ledBy === PLAYER
    ? { player: trick.ledCard, ai: trick.followCard }
    : { player: trick.followCard, ai: trick.ledCard };
}

function renderTrickSlots() {
  const shown = trickDisplayCards();
  for (const [slotId, card] of [['trick-player-slot', shown.player], ['trick-ai-slot', shown.ai]]) {
    const slot = el(slotId);
    slot.innerHTML = '';
    if (card) {
      const cardEl = buildCardElement(card, state.trumpSuit);
      cardEl.classList.add('just-played');
      slot.appendChild(cardEl);
    } else {
      const empty = document.createElement('div');
      empty.className = 'slot-empty';
      slot.appendChild(empty);
    }
  }
  const badge = el('dive-badge');
  badge.hidden = !(resolvingTrick && state.lastTrick?.diveBonus);
}

function renderPlayerHand() {
  const handEl = el('player-hand');
  handEl.innerHTML = '';
  const legalIds = new Set(legalPlayerCards().map((c) => c.id));
  const legalOrder = legalPlayerCards().map((c) => c.id);
  if (selectedLegalIndex >= legalOrder.length) selectedLegalIndex = Math.max(0, legalOrder.length - 1);

  for (const card of sortHandForDisplay(state.playerHand, state.trumpSuit)) {
    const cardEl = buildCardElement(card, state.trumpSuit);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = cardEl.className;
    btn.innerHTML = cardEl.innerHTML;
    btn.dataset.cardId = card.id;
    btn.setAttribute('aria-label', `Play ${describeCard(card)}`);
    const playable = legalIds.has(card.id) && !inputBusy;
    if (playable) {
      btn.classList.add('playable');
      if (legalOrder[selectedLegalIndex] === card.id) btn.classList.add('selected');
      btn.addEventListener('click', () => playPlayerCard(card.id));
    } else {
      btn.classList.add('illegal');
      btn.disabled = true;
    }
    handEl.appendChild(btn);
  }
}

function renderEndScreen() {
  const won = state.winner === PLAYER;
  const screen = el('end-screen');
  screen.className = `screen end-screen active ${won ? 'win' : 'loss'}`;
  el('end-title').textContent = won ? 'You Win!' : 'AI Wins';
  el('end-score').textContent = `You ${state.scores.player} — ${state.scores.ai} AI`;
  el('end-detail').textContent =
    `Tricks won: You ${state.tricksWon.player} · AI ${state.tricksWon.ai} · Difficulty: ${DIFFICULTY_NAMES[state.difficulty]}`;
  const note = el('end-sudden-note');
  if (state.endReason === 'sudden-dive') {
    const rounds = state.sudden.rounds;
    const last = rounds[rounds.length - 1];
    note.hidden = false;
    note.textContent =
      `Decided by Sudden Dive: your ${describeCard(last.playerCard)} vs AI ${describeCard(last.aiCard)}` +
      (rounds.length > 1 ? ` (${rounds.length} draws)` : '');
  } else {
    note.hidden = true;
  }
  screen.querySelectorAll('.feather').forEach((node) => node.remove());
  if (won) {
    const colors = ['#f2b63d', '#0e9594', '#d97706', '#eef4f7', '#35c26e'];
    for (let i = 0; i < 16; i++) {
      const feather = document.createElement('span');
      feather.className = 'feather';
      feather.style.left = `${4 + Math.random() * 92}%`;
      feather.style.background = colors[i % colors.length];
      feather.style.animationDelay = `${Math.random() * 0.7}s`;
      screen.appendChild(feather);
    }
  }
}

/* ---------------- match flow ---------------- */

function startMatch(difficulty = chosenDifficulty, seed) {
  matchToken += 1;
  matchCounter += 1;
  const useSeed = seed ?? (Number.isFinite(BASE_SEED) ? BASE_SEED + matchCounter - 1 : Math.floor(Math.random() * 1e9) + 1);
  state = createMatch({ seed: useSeed, difficulty });
  inputBusy = false;
  resolvingTrick = false;
  selectedLegalIndex = 0;
  el('trick-zone').className = 'trick-zone';
  showScreen('game');
  renderAll();
  advanceTurn();
}

function advanceTurn() {
  if (!state || state.phase !== 'playing') return;
  if (state.turn === AI) {
    inputBusy = true;
    renderAll();
    schedule(() => {
      const event = playAiTurn(state);
      handlePlayEvent(event);
    }, 650);
  } else {
    inputBusy = false;
    selectedLegalIndex = 0;
    renderAll();
  }
}

function playPlayerCard(cardId) {
  if (!state || inputBusy || state.turn !== PLAYER) return;
  const event = playCard(state, PLAYER, cardId);
  if (!event.ok) return;
  handlePlayEvent(event);
}

function handlePlayEvent(event) {
  if (!event || !event.ok) {
    inputBusy = false;
    renderAll();
    return;
  }
  if (event.type === 'led') {
    renderAll();
    advanceTurn();
    return;
  }
  // Trick complete: show both cards, celebrate the Dive bonus, sweep, continue.
  resolvingTrick = true;
  inputBusy = true;
  renderAll();
  schedule(() => {
    el('trick-zone').classList.add(event.winner === PLAYER ? 'sweep-to-player' : 'sweep-to-ai');
    schedule(() => {
      resolvingTrick = false;
      el('trick-zone').className = 'trick-zone';
      if (state.phase === 'sudden') {
        renderAll();
        runSuddenDive();
      } else if (state.phase === 'finished') {
        renderAll();
        showEndScreen();
      } else {
        advanceTurn();
      }
    }, 560);
  }, 950);
}

function runSuddenDive() {
  inputBusy = true;
  renderAll();
  schedule(() => {
    const round = playSuddenDiveRound(state);
    renderAll();
    if (!round) return;
    if (round.result === 'tie') {
      el('status-line').innerHTML =
        `Exact tie — ${describeCard(round.playerCard)} vs ${describeCard(round.aiCard)}. Drawing again…`;
      schedule(runSuddenDive, 1100);
    } else {
      schedule(showEndScreen, 1300);
    }
  }, 900);
}

function showEndScreen() {
  inputBusy = false;
  renderAll();
  showScreen('end');
  renderEndScreen();
}

/* ---------------- input ---------------- */

document.addEventListener('keydown', (event) => {
  if (!state || state.phase !== 'playing' || state.turn !== PLAYER || inputBusy) return;
  const legal = legalPlayerCards();
  if (legal.length === 0) return;
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    selectedLegalIndex = (selectedLegalIndex + step + legal.length) % legal.length;
    renderPlayerHand();
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    playPlayerCard(legal[selectedLegalIndex].id);
  } else if (/^[1-9]$/.test(event.key)) {
    const index = Number(event.key) - 1;
    if (index < legal.length) playPlayerCard(legal[index].id);
  }
});

el('start-btn').addEventListener('click', () => startMatch());
el('again-btn').addEventListener('click', () => startMatch(state?.difficulty ?? chosenDifficulty));
el('end-title-btn').addEventListener('click', () => showScreen('title'));
el('quit-btn').addEventListener('click', () => {
  matchToken += 1;
  showScreen('title');
});
el('howto-btn').addEventListener('click', () => el('howto-modal').classList.add('open'));
el('howto-close-btn').addEventListener('click', () => el('howto-modal').classList.remove('open'));
el('howto-modal').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) event.currentTarget.classList.remove('open');
});

/* ---------------- deterministic staging for screenshots & tests ---------------- */

function autoPlayOneTurn(playerStrategy) {
  if (state.turn === AI) return playAiTurn(state);
  const card = playerStrategy(state.playerHand, ledCardOf(state), state.trumpSuit);
  return playCard(state, PLAYER, card.id);
}

/** Stage a mid-match table: trick 4-5, AI has led, player to follow, score already moving. */
function stageTableShot(baseSeed) {
  for (let attempt = 0; attempt < 300; attempt++) {
    state = createMatch({ seed: baseSeed + attempt, difficulty: 'normal' });
    let staged = false;
    while (state.phase === 'playing') {
      autoPlayOneTurn(chooseHeuristicCard);
      const trick = state.currentTrick;
      if (
        state.trickNumber >= 4 &&
        trick.ledCard &&
        trick.ledBy === AI &&
        state.turn === PLAYER &&
        (state.scores.player > 0 || state.scores.ai > 0)
      ) {
        staged = true;
        break;
      }
    }
    if (staged) return;
  }
}

/** Stage a finished match with the requested winner by searching seeds; prefers a close, realistic scoreline. */
function stageEndShot(baseSeed, wantWinner) {
  let fallback = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const difficulty = wantWinner === PLAYER ? 'easy' : 'hard';
    state = createMatch({ seed: baseSeed + attempt, difficulty });
    const playerStrategy =
      wantWinner === PLAYER
        ? chooseHeuristicCard
        : (hand, led, trump) => {
            const legal = legalMovesFor(hand, led);
            return legal[Math.floor(state.rng() * legal.length)];
          };
    while (state.phase === 'playing') autoPlayOneTurn(playerStrategy);
    while (state.phase === 'sudden') playSuddenDiveRound(state);
    if (state.winner !== wantWinner) continue;
    const margin = Math.abs(state.scores.player - state.scores.ai);
    if (margin <= 4) return;
    fallback ??= state;
  }
  if (fallback) state = fallback;
}

function stageShot() {
  document.body.classList.add('shot-mode');
  const baseSeed = Number.isFinite(BASE_SEED) ? BASE_SEED : 20261218;
  matchToken += 1;
  inputBusy = false;
  resolvingTrick = false;
  if (SHOT_MODE === 'table') {
    stageTableShot(baseSeed);
    showScreen('game');
    renderAll();
  } else if (SHOT_MODE === 'start') {
    // Fresh match with the AI's opening lead on the table (full 9-card hand).
    state = createMatch({ seed: baseSeed, difficulty: 'normal' });
    playAiTurn(state);
    showScreen('game');
    renderAll();
  } else if (SHOT_MODE === 'win' || SHOT_MODE === 'loss') {
    stageEndShot(baseSeed, SHOT_MODE === 'win' ? PLAYER : AI);
    showScreen('game');
    renderAll();
    showScreen('end');
    renderEndScreen();
  } else {
    showScreen('title');
  }
  requestAnimationFrame(() => {
    window.__shotReady = true;
  });
}

/* ---------------- test hooks ---------------- */

window.__kestrel = {
  get state() {
    return state;
  },
  legalMoves() {
    return legalPlayerCards().map((card) => card.id);
  },
  playCard(cardId) {
    playPlayerCard(cardId);
  },
  startMatch(difficulty, seed) {
    startMatch(difficulty ?? chosenDifficulty, seed);
  },
  forceTieForTest() {
    if (state) {
      forceTieForTest(state);
      renderAll();
      runSuddenDive();
    }
  },
  suddenDiveRound() {
    return state ? playSuddenDiveRound(state) : null;
  },
};

/* ---------------- boot ---------------- */

renderSuitLegend();
renderDifficultyRow();
if (SHOT_MODE) {
  stageShot();
} else {
  showScreen('title');
}
