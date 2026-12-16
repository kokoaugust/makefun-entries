// Pump.fun 6H Paper Sprint bot (agent-fun/replay/v2, pumpfun-replay).
//
// Launch-flip strategy. Every coin is watched from its CreateEvent. Within its first few
// slots the bot reads the opening tape: the creator's own buy in the create slot, how many
// other wallets bought alongside (a launch bundled by many wallets is usually a cluster
// waiting to dump), how much of the buying has already been sold back, the price run-up
// since creation, and whether the creator has sold. Launches that pass the filter are
// bought small (capped at 1% of the curve's real SOL reserve by the harness), topped up
// while the price keeps stepping up, and flipped fast: take profit at +15%, stop loss at
// -8%, a tight trailing stop once up 8%, out at once when the creator sells, and never
// held past 10 slots.
//
// A guardrail lane backs the scoring minimum (a round trip of at least 0.01 SOL on at
// least 20 coins): while fewer than 30 distinct coins have round-tripped and a position
// slot is free, the bot buys 0.011 SOL of a liquid curve and sells it as soon as it lands.
//
// Deterministic: no clock, no randomness, no network; iteration follows batch order only.

import { runBot, type Batch, type BotState, type OrderInput, type Pubkey } from './vendor/makefun-bot.ts';

const LAMPORTS = 1e9;
const CURVE_FEE = 0.0125;

// Launch filter, read in the coin's first slots.
const MAX_AGE = 3;
const MIN_REAL_SOL = 0.5;
const MAX_REAL_SOL = 30;
const MIN_DEV_BUY_SOL = 0.1;
const MAX_DEV_BUY_SOL = 2.0;
const MIN_BUYERS = 2;
const MAX_BUYERS = 3;
const MAX_SELL_RATIO = 0.15;
const MIN_RUNUP = 1.02;
const MAX_RUNUP = 1.8;

// Sizing.
const STAKE_SOL = 0.1;
const ADD_SOL = 0.2;
const MAX_ADDS = 3;
const MIN_BUY_SOL = 0.01;
const BUY_SLIP_BPS = 10_000;
const ADD_DELAY = 2;

// Exits.
const TAKE_PROFIT = 0.15;
const STOP_LOSS = 0.08;
const TRAIL = 0.06;
const TRAIL_ARM = 0.08;
const MAX_HOLD = 10;
const STALE_SLOTS = 10;

// Guardrail probes.
const PROBE_SOL = 0.011;
const PROBE_TARGET_COINS = 30;
const PROBE_MIN_REAL_SOL = 5;
const MAX_PROBES = 2;

interface Coin {
  createSlot: number;
  createPrice: number;
  creator: Pubkey;
  devBuy: number;
  buyers: Set<Pubkey>;
  bought: number;
  soldByOthers: number;
  devSold: boolean;
  lastTradeSlot: number;
  buysSent: number;
  lastBuyPrice: number;
  lastBuySlot: number;
  done: boolean;
}

interface Held {
  opened: number;
  peakValue: number;
  exiting: boolean;
  devSoldAtOpen: boolean;
}

const coins = new Map<Pubkey, Coin>();
const held = new Map<Pubkey, Held>();
/** Probe round trips in flight: false while the buy is out, true once the sell is sent. */
const probes = new Map<Pubkey, boolean>();
/** Coins with a filled buy of at least 0.01 SOL, and coins that also sold afterwards. */
const boughtCoins = new Set<Pubkey>();
const roundTripped = new Set<Pubkey>();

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
        coins.set(e.mint, {
          createSlot: e.slot,
          createPrice: Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves),
          creator: e.creator,
          devBuy: 0,
          buyers: new Set(),
          bought: 0,
          soldByOthers: 0,
          devSold: false,
          lastTradeSlot: e.slot,
          buysSent: 0,
          lastBuyPrice: 0,
          lastBuySlot: -1e12,
          done: false,
        });
      } else if (e.event === 'TradeEvent') {
        traded.add(e.mint);
        const c = coins.get(e.mint);
        if (c === undefined) continue;
        const sol = Number(e.sol_amount) / LAMPORTS;
        c.lastTradeSlot = e.slot;
        if (e.is_buy) {
          c.bought += sol;
          if (e.user === c.creator && e.slot === c.createSlot) c.devBuy += sol;
          else if (e.user !== c.creator) c.buyers.add(e.user);
        } else if (e.user === c.creator) {
          c.devSold = true;
        } else {
          c.soldByOthers += sol;
        }
      } else {
        const c = coins.get(e.mint);
        if (c !== undefined) c.done = true;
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

    // Exits first.
    for (const [mint, pos] of state.positions) {
      if (orders.length >= cap) break;
      if (probes.has(mint)) continue;
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      let h = held.get(mint);
      if (h === undefined) {
        h = { opened: now, peakValue: 0, exiting: false, devSoldAtOpen: coins.get(mint)?.devSold ?? false };
        held.set(mint, h);
      }
      const mk = marks.get(mint);
      const vq = mk ? Number(mk.virtual_quote_reserves) : Number(curve.virtual_quote_reserves);
      const vt = mk ? Number(mk.virtual_token_reserves) : Number(curve.virtual_token_reserves);
      const tokens = Number(pos.token_amount);
      const value = ((tokens * vq) / (vt + tokens) / LAMPORTS) * (1 - CURVE_FEE) - tx;
      const cost = Number(pos.cost_lamports) / LAMPORTS;
      if (value > h.peakValue) h.peakValue = value;
      const c = coins.get(mint);
      let exit = h.exiting;
      if (!exit && value >= cost * (1 + TAKE_PROFIT)) exit = true;
      if (!exit && value < cost * (1 - STOP_LOSS)) exit = true;
      if (!exit && h.peakValue >= cost * (1 + TRAIL_ARM) && value < h.peakValue * (1 - TRAIL)) exit = true;
      if (!exit && now - h.opened >= MAX_HOLD) exit = true;
      if (!exit && c !== undefined && c.devSold && !h.devSoldAtOpen) exit = true;
      if (!exit && c !== undefined && now - c.lastTradeSlot >= STALE_SLOTS) exit = true;
      if (!exit) continue;
      h.exiting = true;
      if (hasPending(mint, 'sell')) continue;
      orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
      if (c !== undefined) c.done = true;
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

    // Launch entries and one top-up.
    let free = Number(state.freeCashLamports()) / LAMPORTS;
    let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
    for (const [mint, c] of coins) {
      if (orders.length >= cap) break;
      if (c.done) continue;
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      const age = now - c.createSlot;
      const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
      const realSol = Number(curve.real_quote_reserves) / LAMPORTS;
      if (c.buysSent === 0) {
        if (age > MAX_AGE) {
          c.done = true;
          continue;
        }
        if (slotsLeft <= 0 || probes.has(mint) || pendingByMint.has(mint)) continue;
        if (c.devSold) {
          c.done = true;
          continue;
        }
        if (realSol < MIN_REAL_SOL || realSol > MAX_REAL_SOL) continue;
        if (c.devBuy < MIN_DEV_BUY_SOL || c.devBuy > MAX_DEV_BUY_SOL) continue;
        if (c.buyers.size < MIN_BUYERS || c.buyers.size > MAX_BUYERS) continue;
        if (c.bought > 0 && c.soldByOthers > MAX_SELL_RATIO * c.bought) continue;
        const runup = c.createPrice > 0 ? price / c.createPrice : 0;
        if (runup < MIN_RUNUP || runup > MAX_RUNUP) continue;
        const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
        const amount = Math.min(STAKE_SOL, capSol);
        if (amount < MIN_BUY_SOL || free < amount + tx) continue;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: BUY_SLIP_BPS });
        free -= amount + tx;
        slotsLeft--;
        c.buysSent = 1;
        c.lastBuyPrice = price;
        c.lastBuySlot = now;
      } else if (c.buysSent <= MAX_ADDS) {
        // Top-ups while the launch still looks alive: price held, creator still in,
        // and the position is not already on its way out.
        const h = held.get(mint);
        if (h === undefined || h.exiting || !state.positions.has(mint)) continue;
        if (pendingByMint.has(mint) || c.devSold) continue;
        if (now - c.lastBuySlot < ADD_DELAY) continue;
        if (price < c.lastBuyPrice * 1.03) continue;
        if (realSol > MAX_REAL_SOL) continue;
        const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
        const amount = Math.min(ADD_SOL, capSol);
        if (amount < MIN_BUY_SOL || free < amount + tx) continue;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: BUY_SLIP_BPS });
        free -= amount + tx;
        c.buysSent += 1;
        c.lastBuyPrice = price;
        c.lastBuySlot = now;
      }
    }

    // Guardrail pacing: probes until 30 distinct coins have round-tripped.
    const coinsShort = PROBE_TARGET_COINS - roundTripped.size - probes.size;
    if (coinsShort > 0 && probes.size < MAX_PROBES && slotsLeft > 0) {
      for (const mint of traded) {
        if (orders.length >= cap || probes.size >= MAX_PROBES || slotsLeft <= 0) break;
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
