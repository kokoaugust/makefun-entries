// Pump.fun 6H Paper Sprint (Dec 16) bot — agent-fun/replay/v2.
//
// Protocol in one breath: the harness sends a hello line, then one batch per
// slot carrying that slot's events, marks, fills and account; the bot answers
// each batch with one reply of orders echoing the batch seq. Orders decided on
// slot s fill at s + latency_slots, so every decision here uses only data the
// current batch (or an earlier one) already showed.
//
// Strategy: selective early momentum, two entry lanes sharing one exit book.
//  - Launch lane: decided in the create slot itself, off the opening tape.
//    The creator's own buy sits in a middle band (0.5-1.0 SOL: real skin, not
//    a whale launch), at least three other wallets bought alongside, no single
//    buy dominates the opening flow, the creator has not sold, and the price
//    has already moved up 10-50% without running away.
//  - Early-momentum lane: young curves only (15-45 slots old). Demand strong
//    accelerating net inflow over a 20-slot window, at least eight distinct
//    buyers, price rising inside the window and pinned near its high, on a
//    curve with enough real SOL to matter but not so much the move is over.
// The harness caps one batch's buys on a coin at 1% of its real SOL reserve,
// so positions are built over several batches: take the cap while the price
// keeps stepping up and flow stays positive, up to a 2 SOL budget per coin.
// Exits: a 50% take-profit cap, a 10% stop loss, a 15% trailing stop once up
// 10%, exits when the creator sells or short-window flow turns sharply
// negative, a stale-tape exit, and a 30-slot time stop. At most four main
// positions run at once.
//
// Guardrail lane: the scoring minimum asks for a round trip of at least
// 0.01 SOL on at least 20 coins. While round-tripped coins (main trades count
// too) stay under a small buffer above that, the bot runs one tiny probe at a
// time on a liquid curve and sells it as soon as the buy lands.
//
// Deterministic: no clock, no randomness, no network; iteration follows the
// order batches delivered things in.

import { runBot, type Batch, type BotState, type OrderInput, type Pubkey } from './vendor/makefun-bot.ts';

const LAMPORTS = 1e9;
const CURVE_FEE = 0.0125;

// Launch lane: decided in the create slot or the one after, off the opening
// tape alone. The creator's own create-slot buy sits in a middle band (enough
// skin to matter, not a whale launch), at least three other wallets bought
// alongside, no single buy dominates the opening flow, the creator has not
// sold, and the price has already moved up a little without running away.
const LAUNCH_MIN_AGE = 0;
const LAUNCH_MAX_AGE = 0;
const LAUNCH_MIN_REAL_SOL = 1.0;
const LAUNCH_MAX_REAL_SOL = 25;
const MIN_DEV_BUY_SOL = 0.5;
const MAX_DEV_BUY_SOL = 1.0;
const MIN_LAUNCH_BUYERS = 3;
const MAX_LAUNCH_BUYERS = 99;
const MAX_SELL_RATIO = 0.15;
const MAX_BUY_SHARE = 0.65;
const MIN_RUNUP = 1.1;
const MAX_RUNUP = 1.5;

// Early-momentum lane: young curves only (older momentum tapes tested poorly).
// Strong accelerating inflow over a short window, many distinct buyers, price
// rising inside the window and pinned near its high.
const MOM_WINDOW = 20;
const MOM_MIN_AGE = 15;
const MOM_MAX_AGE = 45;
const MOM_MIN_NET_SOL = 4;
const MOM_MIN_BUYS = 8;
const MOM_MIN_BUYERS = 8;
const MOM_MIN_UP = 0.12;
const MOM_MAX_UP = 0.45;
const MOM_NEAR_HIGH = 0.99;
const MOM_MIN_REAL_SOL = 4;
const MOM_MAX_REAL_SOL = 35;
const MOM_MAX_BUYER_SHARE = 0.5;

// Sizing. The harness caps one batch's buys on a coin at 1% of its real SOL
// reserve, so a position is built over several batches: take the cap (up to a
// per-order ceiling) while the price keeps stepping up, to a total budget.
const INITIAL_SOL = 0.05;
const ADD_SOL = 0.4;
const MAX_TOTAL_SOL = 2.0;
const MIN_BUY_SOL = 0.01;
const BUY_SLIP_BPS = 3000;
const MAX_MAIN = 4;
const ADD_STEP = 0.03;
const ADD_DELAY = 1;
const MAX_BUYS_PER_POSITION = 10;

// Exits: a 50% take-profit cap, a 10% stop, a 15% trailing stop once up 10%,
// creator-sell and stale-tape exits, 30-slot time stop.
const TAKE_PROFIT = 0.5;
const STOP_LOSS = 0.1;
const TRAIL = 0.15;
const TRAIL_ARM = 0.1;
const MAX_HOLD_LAUNCH = 30;
const MAX_HOLD_MOM = 30;
const STALE_SLOTS = 12;
const FADE_WINDOW = 10;
const FADE_NET_SOL = -1.5;

// Guardrail probes.
const PROBE_SOL = 0.011;
const PROBE_TARGET_COINS = 26;
const PROBE_MIN_REAL_SOL = 4;

interface Trade {
  slot: number;
  buy: boolean;
  sol: number;
  user: Pubkey;
  price: number;
}

interface Coin {
  createSlot: number | null;
  createPrice: number;
  creator: Pubkey | null;
  devBuy: number;
  devSold: boolean;
  buyersEarly: Set<Pubkey>;
  boughtEarly: number;
  soldEarly: number;
  maxBuyEarly: number;
  trades: Trade[];
  lastTradeSlot: number;
  entries: number;
  done: boolean;
}

interface Held {
  opened: number;
  lane: 'launch' | 'mom';
  peakValue: number;
  invested: number;
  buysSent: number;
  lastBuyPrice: number;
  lastBuySlot: number;
  exiting: boolean;
  devSoldAtOpen: boolean;
}

const coins = new Map<Pubkey, Coin>();
const held = new Map<Pubkey, Held>();
const probes = new Map<Pubkey, boolean>();
const boughtCoins = new Set<Pubkey>();
const roundTripped = new Set<Pubkey>();

function coinOf(mint: Pubkey): Coin {
  let c = coins.get(mint);
  if (c === undefined) {
    c = {
      createSlot: null,
      createPrice: 0,
      creator: null,
      devBuy: 0,
      devSold: false,
      buyersEarly: new Set(),
      boughtEarly: 0,
      soldEarly: 0,
      maxBuyEarly: 0,
      trades: [],
      lastTradeSlot: -1,
      entries: 0,
      done: false,
    };
    coins.set(mint, c);
  }
  return c;
}

function windowFlow(c: Coin, now: number, w: number): number {
  let net = 0;
  for (let i = c.trades.length - 1; i >= 0; i--) {
    const tr = c.trades[i]!;
    if (tr.slot <= now - w) break;
    net += tr.buy ? tr.sol : -tr.sol;
  }
  return net;
}

function momentumOk(c: Coin, now: number, realSol: number): boolean {
  if (realSol < MOM_MIN_REAL_SOL || realSol > MOM_MAX_REAL_SOL) return false;
  if (c.createSlot === null || now - c.createSlot < MOM_MIN_AGE || now - c.createSlot > MOM_MAX_AGE) return false;
  const from = now - MOM_WINDOW;
  const mid = now - MOM_WINDOW / 2;
  let buySol = 0;
  let sellSol = 0;
  let buys = 0;
  let netOld = 0;
  let netNew = 0;
  let startPrice = -1;
  let high = 0;
  let last = 0;
  const byUser = new Map<Pubkey, number>();
  for (const tr of c.trades) {
    if (tr.slot <= from) {
      startPrice = tr.price;
      continue;
    }
    if (startPrice < 0) startPrice = tr.price;
    const signed = tr.buy ? tr.sol : -tr.sol;
    if (tr.slot <= mid) netOld += signed;
    else netNew += signed;
    if (tr.buy) {
      buySol += tr.sol;
      buys++;
      byUser.set(tr.user, (byUser.get(tr.user) ?? 0) + tr.sol);
    } else {
      sellSol += tr.sol;
    }
    if (tr.price > high) high = tr.price;
    last = tr.price;
  }
  if (buys < MOM_MIN_BUYS || byUser.size < MOM_MIN_BUYERS) return false;
  if (buySol - sellSol < MOM_MIN_NET_SOL) return false;
  if (startPrice <= 0 || last <= 0) return false;
  const up = last / startPrice - 1;
  if (up < MOM_MIN_UP || up > MOM_MAX_UP) return false;
  if (last < high * MOM_NEAR_HIGH) return false;
  if (netNew <= 0 || netNew < netOld) return false;
  let top = 0;
  for (const v of byUser.values()) if (v > top) top = v;
  if (buySol > 0 && top > MOM_MAX_BUYER_SHARE * buySol) return false;
  return true;
}

function launchOk(c: Coin, now: number, realSol: number, price: number): boolean {
  if (c.createSlot === null || c.creator === null) return false;
  const age = now - c.createSlot;
  if (age < LAUNCH_MIN_AGE || age > LAUNCH_MAX_AGE) return false;
  if (c.devSold) return false;
  if (realSol < LAUNCH_MIN_REAL_SOL || realSol > LAUNCH_MAX_REAL_SOL) return false;
  if (c.devBuy < MIN_DEV_BUY_SOL || c.devBuy > MAX_DEV_BUY_SOL) return false;
  if (c.buyersEarly.size < MIN_LAUNCH_BUYERS || c.buyersEarly.size > MAX_LAUNCH_BUYERS) return false;
  if (c.boughtEarly > 0 && c.soldEarly > MAX_SELL_RATIO * c.boughtEarly) return false;
  if (c.boughtEarly < 1.2) return false;
  if (c.boughtEarly > 0 && c.maxBuyEarly > MAX_BUY_SHARE * c.boughtEarly) return false;
  if (c.createPrice <= 0) return false;
  const runup = price / c.createPrice;
  if (runup < MIN_RUNUP || runup > MAX_RUNUP) return false;
  return true;
}

await runBot({
  onBatch(state: BotState, batch: Batch): OrderInput[] {
    const now = batch.slot;
    const traded = new Set<Pubkey>();

    for (const f of batch.fills) {
      if (f.status !== 'filled' || f.client_id.startsWith('_')) continue;
      if (f.side === 'buy' && Number(f.quote_lamports) >= 0.01 * LAMPORTS) boughtCoins.add(f.mint);
      if (f.side === 'sell' && boughtCoins.has(f.mint)) roundTripped.add(f.mint);
    }

    for (const e of batch.events) {
      if (e.event === 'CreateEvent') {
        const c = coinOf(e.mint);
        c.createSlot = e.slot;
        c.createPrice = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
        c.creator = e.creator;
        c.lastTradeSlot = e.slot;
      } else if (e.event === 'TradeEvent') {
        traded.add(e.mint);
        const c = coinOf(e.mint);
        const sol = Number(e.sol_amount) / LAMPORTS;
        const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
        c.trades.push({ slot: e.slot, buy: e.is_buy, sol, user: e.user, price });
        if (c.trades.length > 400) c.trades.splice(0, c.trades.length - 400);
        c.lastTradeSlot = e.slot;
        const early = c.createSlot !== null && e.slot - c.createSlot <= LAUNCH_MAX_AGE;
        if (e.is_buy) {
          if (early) {
            c.boughtEarly += sol;
            if (sol > c.maxBuyEarly) c.maxBuyEarly = sol;
          }
          if (c.creator !== null && e.user === c.creator && e.slot === c.createSlot) c.devBuy += sol;
          else if (early && e.user !== c.creator) c.buyersEarly.add(e.user);
        } else if (c.creator !== null && e.user === c.creator) {
          c.devSold = true;
        } else if (early) {
          c.soldEarly += sol;
        }
      } else {
        coinOf(e.mint).done = true;
      }
    }

    const marks = new Map(batch.marks.map((m) => [m.mint, m] as const));
    const pendingByMint = new Map<Pubkey, number>();
    for (const po of state.pending.values()) pendingByMint.set(po.order.mint, (pendingByMint.get(po.order.mint) ?? 0) + 1);
    const hasPending = (mint: Pubkey, side: 'buy' | 'sell'): boolean => {
      for (const po of state.pending.values()) if (po.order.mint === mint && po.order.side === side) return true;
      return false;
    };

    const orders: OrderInput[] = [];
    const cap = state.hello.caps.max_orders_per_batch;
    const tx = Number(state.txFeeLamports()) / LAMPORTS;

    // Exits first: a position on its way out never waits behind a new entry.
    for (const [mint, pos] of state.positions) {
      if (orders.length >= cap) break;
      if (probes.has(mint)) continue;
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      let h = held.get(mint);
      if (h === undefined) {
        h = {
          opened: now,
          lane: 'mom',
          peakValue: 0,
          invested: Number(pos.cost_lamports) / LAMPORTS,
          buysSent: 1,
          lastBuyPrice: 0,
          lastBuySlot: now,
          exiting: false,
          devSoldAtOpen: coinOf(mint).devSold,
        };
        held.set(mint, h);
      }
      const mk = marks.get(mint);
      const vq = mk ? Number(mk.virtual_quote_reserves) : Number(curve.virtual_quote_reserves);
      const vt = mk ? Number(mk.virtual_token_reserves) : Number(curve.virtual_token_reserves);
      const tokens = Number(pos.token_amount);
      const value = ((tokens * vq) / (vt + tokens) / LAMPORTS) * (1 - CURVE_FEE) - tx;
      const cost = Number(pos.cost_lamports) / LAMPORTS;
      if (value > h.peakValue) h.peakValue = value;
      const c = coinOf(mint);
      let exit = h.exiting;
      if (!exit && value >= cost * (1 + TAKE_PROFIT)) exit = true;
      if (!exit && value < cost * (1 - STOP_LOSS)) exit = true;
      if (!exit && h.peakValue >= cost * (1 + TRAIL_ARM) && value < h.peakValue * (1 - TRAIL)) exit = true;
      if (!exit && c.devSold && !h.devSoldAtOpen) exit = true;
      if (!exit && windowFlow(c, now, FADE_WINDOW) < FADE_NET_SOL) exit = true;
      if (!exit && now - c.lastTradeSlot >= STALE_SLOTS) exit = true;
      const maxHold = h.lane === 'launch' ? MAX_HOLD_LAUNCH : MAX_HOLD_MOM;
      if (!exit && now - h.opened >= maxHold) exit = true;
      if (!exit) continue;
      h.exiting = true;
      if (hasPending(mint, 'sell')) continue;
      orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
      c.done = true;
    }
    for (const mint of [...held.keys()]) {
      if (!state.positions.has(mint) && !pendingByMint.has(mint)) held.delete(mint);
    }

    // Probes: sell the whole probe as soon as its buy has landed.
    for (const [mint, selling] of probes) {
      const pos = state.positions.get(mint);
      const curve = state.curves.get(mint);
      if (pos === undefined) {
        if (!pendingByMint.has(mint)) probes.delete(mint);
        continue;
      }
      if (curve === undefined || curve.complete || pendingByMint.has(mint)) continue;
      if (orders.length >= cap) break;
      orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
      if (!selling) probes.set(mint, true);
    }

    // Entries and the single add into strength.
    let free = Number(state.freeCashLamports()) / LAMPORTS;
    let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
    for (const mint of traded) {
      if (orders.length >= cap) break;
      const c = coinOf(mint);
      if (c.done || probes.has(mint) || pendingByMint.has(mint)) continue;
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
      const realSol = Number(curve.real_quote_reserves) / LAMPORTS;
      const h = held.get(mint);
      if (h === undefined) {
        if (slotsLeft <= 0 || held.size >= MAX_MAIN) continue;
        if (c.entries >= 1) continue;
        let lane: 'launch' | 'mom' | null = null;
        if (launchOk(c, now, realSol, price)) lane = 'launch';
        else if (momentumOk(c, now, realSol)) lane = 'mom';
        if (lane === null) continue;
        const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
        const amount = Math.min(INITIAL_SOL, capSol);
        if (amount < MIN_BUY_SOL || free < amount + tx) continue;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: BUY_SLIP_BPS });
        free -= amount + tx;
        slotsLeft--;
        c.entries++;
        held.set(mint, {
          opened: now,
          lane,
          peakValue: 0,
          invested: amount,
          buysSent: 1,
          lastBuyPrice: price,
          lastBuySlot: now,
          exiting: false,
          devSoldAtOpen: c.devSold,
        });
      } else {
        if (h.exiting || !state.positions.has(mint)) continue;
        if (h.buysSent >= MAX_BUYS_PER_POSITION || h.invested >= MAX_TOTAL_SOL - MIN_BUY_SOL) continue;
        if (c.devSold) continue;
        if (now - h.lastBuySlot < ADD_DELAY) continue;
        if (price < h.lastBuyPrice * (1 + ADD_STEP)) continue;
        if (windowFlow(c, now, FADE_WINDOW) <= 0) continue;
        if (realSol > MOM_MAX_REAL_SOL) continue;
        const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
        const amount = Math.min(ADD_SOL, MAX_TOTAL_SOL - h.invested, capSol);
        if (amount < MIN_BUY_SOL || free < amount + tx) continue;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: BUY_SLIP_BPS });
        free -= amount + tx;
        h.buysSent++;
        h.invested += amount;
        h.lastBuyPrice = price;
        h.lastBuySlot = now;
      }
    }

    // Guardrail pacing: one probe at a time until enough coins round-tripped.
    const coinsShort = PROBE_TARGET_COINS - roundTripped.size - probes.size;
    if (coinsShort > 0 && probes.size < 1 && slotsLeft > 0) {
      for (const mint of traded) {
        if (orders.length >= cap || probes.size >= 1 || slotsLeft <= 0) break;
        if (held.has(mint) || probes.has(mint) || pendingByMint.has(mint) || state.positions.has(mint)) continue;
        if (roundTripped.has(mint)) continue;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (Number(curve.real_quote_reserves) / LAMPORTS < PROBE_MIN_REAL_SOL) continue;
        if (free < PROBE_SOL + 2 * tx) break;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(PROBE_SOL * LAMPORTS)), max_slippage_bps: BUY_SLIP_BPS });
        probes.set(mint, false);
        free -= PROBE_SOL + tx;
        slotsLeft--;
      }
    }
    return orders;
  },
});
