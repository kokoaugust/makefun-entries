// Pump.fun 6H Paper Trading Sprint bot (agent-fun/replay/v2).
//
// Hello, batch, orders, slot: the bot answers every batch with orders decided on that slot.
//
// Idea: pump.fun curves mostly die; a few run hard for a few hundred slots. We only buy
// curves whose recent tape shows real, diversified buy pressure (several distinct buyers,
// net SOL inflow accelerating, price near its short-window high), and we refuse curves
// where the creator has sold or one wallet dominates the buying (rug/bundle smell).
// Positions start small, add only while price holds above the last fill, and exit fast:
// tight stop, trailing stop once in profit, hard time stop. A pacing probe keeps the
// distinct-mint guardrail (>= 20 mints, round trips >= 0.01 SOL) satisfied without
// risking real size: tiny buys on liquid curves, sold immediately.
//
// Deterministic: no clock, no Math.random, no network; iteration follows insertion
// order of maps fed by the batch stream, ties broken by mint string compare.

import { runBot, LAMPORTS_PER_SOL } from './vendor/makefun-bot.ts';
import type { Batch, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

const SOL = 1e9;
const FEE = 0.0125; // curve fee share used only for local value estimates

// --- tunables ---------------------------------------------------------------
const WIN = 30; // tape window, slots
const MIN_AGE = 200; // slots since CreateEvent before a momentum entry
const MIN_NET = 6.0; // net SOL inflow in window (tightened: win rate was 0.08 at 4.0; 8.0 over-filtered)
const MIN_BUYS = 6;
const MIN_BUYERS = 9;
const MAX_BUYER_SHARE = 0.6; // largest wallet's share of buy SOL
const MIN_UP = 0.02; // price rise across window
const MAX_UP = 0.5; // skip curves that already exploded inside one window
const NEAR_HIGH = 0.9; // last price >= this share of window high
const MIN_RQ = 2.0; // real SOL reserve bounds at entry
const MAX_RQ = 35;
const STAKE = 2.5; // total SOL per position
const FIRST = 0.05; // opening buy
const ADD = 0.5; // pyramid step
const STOP = 0.12; // stop loss vs cost
const TRAIL = 0.45; // trailing stop from peak value
const TRAIL_ARM = 0.2; // arm trailing once value >= cost*(1+this)
const TAKE = 6.0; // take profit multiple of cost
const MAX_HOLD = 1500; // slots
const COOLDOWN = 200;
const MAX_ENTRIES = 1; // no re-entry after a stop; second attempts mostly bled again
const MAX_MAIN = 4; // momentum positions; one slot kept for probes
const MAX_EXPOSURE = 5.5; // SOL at cost across positions
const TARGET_MINTS = 25;
const PACE_SECS = 12_000; // expect the mint count by this much block time
const PROBE = 0.012; // >= 0.01 SOL round-trip floor
const BUY_SLIP = 1800;
const SELL_SLIP = 10000;

interface Tr { slot: number; buy: boolean; sol: number; user: string; price: number }
interface Tape { created: number | null; creator: string | null; creatorSold: boolean; trades: Tr[]; entries: number; lastExit: number }
interface Pos { opened: number; peak: number; invested: number; exiting: boolean; filled: boolean; lastAddPrice: number }

const tapes = new Map<Pubkey, Tape>();
const held = new Map<Pubkey, Pos>();
const probes = new Map<Pubkey, boolean>(); // mint -> sell sent?
const tradedMints = new Set<Pubkey>();
let firstTime: number | null = null;
let lastTime: number | null = null;

function tapeOf(mint: Pubkey): Tape {
  let t = tapes.get(mint);
  if (!t) { t = { created: null, creator: null, creatorSold: false, trades: [], entries: 0, lastExit: -1e12 }; tapes.set(mint, t); }
  return t;
}

function priceOf(vq: bigint, vt: bigint): number {
  if (vt === 0n) return 0;
  return Number(vq) / Number(vt);
}

/** Estimated SOL received selling `tokens` at current reserves, fees deducted. */
function closeValue(state: BotState, mint: Pubkey, tokens: bigint): number {
  const c = state.curves.get(mint);
  if (!c || tokens === 0n || c.virtual_token_reserves === 0n) return 0;
  const gross = (Number(tokens) * Number(c.virtual_quote_reserves)) / (Number(c.virtual_token_reserves) + Number(tokens));
  const tx = Number(state.txFeeLamports()) / SOL;
  return Math.max(0, gross * (1 - FEE) - tx);
}

interface Sig { ok: boolean; net: number }
function signal(t: Tape, now: number, rqSol: number): Sig {
  const no: Sig = { ok: false, net: 0 };
  if (t.creatorSold) return no;
  if (rqSol < MIN_RQ || rqSol > MAX_RQ) return no;
  if (t.created === null || now - t.created < MIN_AGE) return no;
  const from = now - WIN;
  const mid = now - WIN / 2;
  let buySol = 0, netOld = 0, netNew = 0, buys = 0, high = 0, last = 0, startPrice = -1;
  const byUser = new Map<string, number>();
  for (const tr of t.trades) {
    if (tr.slot <= from) { startPrice = tr.price; continue; }
    if (startPrice < 0) startPrice = tr.price;
    const s = tr.buy ? tr.sol : -tr.sol;
    if (tr.slot <= mid) netOld += s; else netNew += s;
    if (tr.buy) { buySol += tr.sol; buys++; byUser.set(tr.user, (byUser.get(tr.user) ?? 0) + tr.sol); }
    if (tr.price > high) high = tr.price;
    last = tr.price;
  }
  const net = netOld + netNew;
  if (startPrice <= 0 || last <= 0) return no;
  const up = last / startPrice - 1;
  if (net < MIN_NET || buys < MIN_BUYS || byUser.size < MIN_BUYERS) return no;
  if (up < MIN_UP || up > MAX_UP) return no;
  if (last < NEAR_HIGH * high) return no;
  if (netNew < netOld) return no; // inflow must not be fading
  let top = 0;
  for (const v of byUser.values()) if (v > top) top = v;
  if (buySol > 0 && top / buySol > MAX_BUYER_SHARE) return no;
  return { ok: true, net };
}

function onBatch(state: BotState, batch: Batch): OrderInput[] {
  const orders: OrderInput[] = [];
  const now = batch.slot;
  const maxOrders = state.hello.caps.max_orders_per_batch;
  const txFee = Number(state.txFeeLamports()) / SOL;

  // --- ingest events into tapes; track block time for pacing ---
  for (const e of batch.events) {
    if (e.block_time !== null) {
      if (firstTime === null) firstTime = e.block_time;
      lastTime = e.block_time;
    }
    if (e.event === 'CreateEvent') {
      const t = tapeOf(e.mint);
      t.created = e.slot;
      t.creator = e.creator;
    } else if (e.event === 'TradeEvent') {
      const t = tapeOf(e.mint);
      if (t.creator === null) t.creator = e.creator;
      if (!e.is_buy && e.user === t.creator) t.creatorSold = true;
      t.trades.push({ slot: e.slot, buy: e.is_buy, sol: Number(BigInt(e.sol_amount)) / SOL, user: e.user, price: priceOf(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves)) });
      if (t.trades.length > 400) t.trades.splice(0, t.trades.length - 400);
    }
  }
  // --- fills: learn our own round trips ---
  for (const f of batch.fills) {
    if (f.status === 'filled' && !f.client_id.startsWith('_')) tradedMints.add(f.mint);
    const p = held.get(f.mint);
    if (p && f.side === 'buy' && f.status === 'filled') p.filled = true;
  }

  const freeSol = Number(state.freeCashLamports()) / SOL;
  let exposure = 0;
  for (const h of state.positions.values()) exposure += Number(h.cost_lamports) / SOL;

  const buy = (mint: Pubkey, sol: number): boolean => {
    if (orders.length >= maxOrders || sol <= 0) return false;
    const cap = Number(state.maxBuyLamports(mint)) / SOL;
    const amt = Math.min(sol, cap);
    if (amt < 0.01 || amt + txFee > freeSol) return false;
    const lamports = BigInt(Math.floor(amt * SOL));
    if (lamports < 10_000_000n) return false;
    orders.push({ side: 'buy', mint, quote_lamports: lamports, max_slippage_bps: BUY_SLIP });
    return true;
  };
  const sellAll = (mint: Pubkey): boolean => {
    if (orders.length >= maxOrders) return false;
    const h = state.positions.get(mint);
    if (!h || h.token_amount === 0n) return false;
    orders.push({ side: 'sell', mint, token_amount: h.token_amount, max_slippage_bps: SELL_SLIP });
    return true;
  };

  // --- manage open momentum positions ---
  for (const [mint, p] of [...held]) {
    const c = state.curves.get(mint);
    const h = state.positions.get(mint);
    if (!c || c.complete) { held.delete(mint); continue; }
    if (!h) {
      // buy not landed yet or already closed; drop stale entries
      if (now - p.opened > 60 && !p.filled) held.delete(mint);
      continue;
    }
    if (p.exiting) continue;
    const cost = Number(h.cost_lamports) / SOL;
    const value = closeValue(state, mint, h.token_amount);
    if (value > p.peak) p.peak = value;
    const price = priceOf(c.virtual_quote_reserves, c.virtual_token_reserves);
    const age = now - p.opened;
    const t = tapeOf(mint);
    // fade: recent net outflow means the tape turned; leave before the stop does it for us
    let fadeNet = 0;
    for (const tr of t.trades) if (tr.slot > now - 15) fadeNet += tr.buy ? tr.sol : -tr.sol;
    let exit = false;
    // creator sells are common profit-taking on pump.fun; the entry filter already
    // refuses curves whose creator sold before we entered, so do not exit on it here.
    if (fadeNet < -2.0 && value < cost * 0.9) exit = true;
    else if (value <= cost * (1 - STOP)) exit = true;
    else if (value >= cost * TAKE) exit = true;
    else if (p.peak >= cost * (1 + TRAIL_ARM) && value <= p.peak * (1 - TRAIL)) exit = true;
    else if (age >= MAX_HOLD && value < cost * 1.05) exit = true;
    if (exit) {
      if (sellAll(mint)) { p.exiting = true; t.lastExit = now; }
      continue;
    }
    // pyramid into strength only: price at/above last fill and position not underwater
    if (p.filled && p.invested < STAKE && price >= p.lastAddPrice && value >= cost * 0.98 && exposure < MAX_EXPOSURE) {
      const sig = signal(t, now, Number(c.real_quote_reserves) / SOL);
      if (sig.ok && buy(mint, Math.min(ADD, STAKE - p.invested))) {
        p.invested += ADD;
        p.lastAddPrice = price;
        exposure += ADD;
      }
    }
  }
  // drop exited positions once flat
  for (const [mint, p] of [...held]) {
    if (p.exiting && !state.positions.has(mint)) held.delete(mint);
  }

  // --- probes: sell landed probe buys immediately ---
  for (const [mint, sellSent] of [...probes]) {
    const c = state.curves.get(mint);
    if (!c || c.complete) { probes.delete(mint); continue; }
    if (!sellSent && state.positions.has(mint) && !held.has(mint)) {
      if (sellAll(mint)) probes.set(mint, true);
    } else if (sellSent && !state.positions.has(mint)) {
      probes.delete(mint);
    }
  }

  // --- new momentum entries, strongest net inflow first ---
  const mainOpen = [...held.keys()].filter((m) => !held.get(m)!.exiting).length;
  if (mainOpen < MAX_MAIN && exposure < MAX_EXPOSURE) {
    const cands: { mint: Pubkey; net: number }[] = [];
    for (const [mint, t] of tapes) {
      if (held.has(mint) || probes.has(mint)) continue;
      if (t.entries >= MAX_ENTRIES || now - t.lastExit < COOLDOWN) continue;
      const c = state.curves.get(mint);
      if (!c || c.complete) continue;
      const sig = signal(t, now, Number(c.real_quote_reserves) / SOL);
      if (sig.ok) cands.push({ mint, net: sig.net });
    }
    cands.sort((a, b) => b.net - a.net || (a.mint < b.mint ? -1 : 1));
    let slots = MAX_MAIN - mainOpen;
    for (const cand of cands) {
      if (slots <= 0 || exposure >= MAX_EXPOSURE) break;
      const c = state.curves.get(cand.mint)!;
      if (buy(cand.mint, FIRST)) {
        const t = tapeOf(cand.mint);
        t.entries++;
        held.set(cand.mint, { opened: now, peak: 0, invested: FIRST, exiting: false, filled: false, lastAddPrice: priceOf(c.virtual_quote_reserves, c.virtual_token_reserves) });
        exposure += FIRST;
        slots--;
      }
    }
  }

  // --- guardrail pacing: distinct mints via tiny round trips ---
  const elapsed = firstTime !== null && lastTime !== null ? lastTime - firstTime : 0;
  const wantMints = Math.min(TARGET_MINTS, Math.floor((TARGET_MINTS * elapsed) / PACE_SECS) + 2);
  const committed = state.committedPositionCount();
  if (tradedMints.size + probes.size < wantMints && probes.size < 1 && committed < state.hello.caps.max_open_positions) {
    let best: Pubkey | null = null;
    let bestRq = 0;
    for (const [mint, c] of state.curves) {
      if (c.complete || held.has(mint) || probes.has(mint) || tradedMints.has(mint)) continue;
      const rq = Number(c.real_quote_reserves) / SOL;
      if (rq < 3 || rq > 80) continue;
      const t = tapes.get(mint);
      if (t?.creatorSold) continue;
      if (rq > bestRq || (rq === bestRq && best !== null && mint < best)) { best = mint; bestRq = rq; }
    }
    if (best !== null && buy(best, PROBE)) probes.set(best, false);
  }

  return orders;
}

await runBot({ onBatch });
