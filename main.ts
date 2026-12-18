// Kestrel survivor-momentum bot for the pump.fun 6-hour paper sprint.
//
// Idea in one line: most fresh pump.fun coins are bundled launches that get
// dumped within a minute, so this bot only buys coins that have already
// survived their first minutes with broad, accelerating buying, sizes in
// stages (small first, more only while the position is winning), and exits
// fast on a stop, a trailing stop, a flow fade, or a whale dump. A separate
// pacing lane opens tiny buy-and-sell probes on liquid coins whenever the
// count of completed round trips lags the pace needed for the 20-coin
// guardrail, so the guardrail is met by construction rather than by luck.
//
// Market facts the sizing is built around (hello.caps / hello.fees):
//   - 10 SOL paper capital, at most 5 open positions at once;
//   - one reply may buy at most 1% of a coin's real SOL reserve, so a
//     0.02 SOL buy needs >= 2 SOL of real reserve and big size only exists
//     on coins that already attracted real money;
//   - orders fill 2 slots after the decision, curve fees are ~1.25% a side
//     and every order pays ~0.000105 SOL of transaction fees, so a round
//     trip must clear roughly 2.6% before it makes a lamport;
//   - ~2% of transactions fail (fees paid, nothing traded), so every exit
//     is retried until the position is actually gone.
//
// Determinism: no clock, no randomness, no network, no environment reads.
// Time comes only from batch slots and event block_times; every iteration
// follows insertion order or an explicit sort with a mint tiebreak, so two
// executions of the same stream produce byte-identical replies.
//
// Run by the grader as `node /bot/main.ts`; the protocol shim is vendored
// beside this file at vendor/makefun-bot.ts.

import { runBot, type Batch, type BotState, type OrderInput, type Pubkey } from './vendor/makefun-bot.ts';

const LAMPORTS = 1e9;
const CURVE_FEE_KEEP = 0.9875; // 1 - (95 + 30) bps of curve fees, for close-value estimates
const BUY_SLIPPAGE_BPS = 700; // a rejected buy costs nothing; a chased fill does
const SELL_SLIPPAGE_BPS = 10_000;

// ---- entry signal -----------------------------------------------------------
const WINDOW_SLOTS = 30; // tape window the signal reads
const MIN_AGE_SLOTS = 350; // ~140 s: skip the bundled-launch dump zone
const MAX_AGE_SLOTS = 25_000; // stale curves rarely start a fresh run
const MIN_RQ_SOL = 2; // real reserve floor: also makes the 1% cap >= 0.02 SOL
const MAX_RQ_SOL = 50; // past this the curve is nearly done; upside is thin
const MIN_BUYS = 8;
const MIN_BUYERS = 8;
const MIN_NET_SOL = 4.0; // net SOL inflow over the window
const MIN_BUY_SHARE = 0.62; // buys as a share of gross window flow
const MIN_PRICE_UP = 0.05; // price vs window start
const MAX_PRICE_UP = 1.2; // already ran too far inside one window: skip
const NEAR_HIGH = 0.95; // price must sit near the window high
const MAX_BUYER_SHARE = 0.55; // one wallet dominating buys is a bundle smell
const MAX_SELL_SHARE = 0.45; // largest single sell vs window buy SOL
const MAX_CREATOR_SELL_SOL = 0.3; // creator dumping into the window: skip
const MAX_PRICE_VS_FIRST = 6; // price vs the coin's first traded price
const MIN_RQ_VS_PEAK = 0.65; // real reserve must not have collapsed from its peak
const MAX_DROP_10_SLOTS = 0.15; // falling-knife guard over the last 10 slots
const MIN_LIFETIME_TRADES = 8;

// ---- sizing -----------------------------------------------------------------
const FIRST_BUY_SOL = 0.05;
const ADD_BUY_SOL = 0.12;
const MAX_STAKE_SOL = 0.6; // per coin, reached only by pyramiding winners
const MIN_BUY_SOL = 0.02; // comfortably above the 0.01 SOL round-trip floor
const MAX_ADDS = 3;
const ADD_MIN_GAP_SLOTS = 20;
const ADD_MIN_GAIN = 1.2; // add only while close value >= cost * this
const ADD_MIN_STEP = 1.05; // ... and price stepped up this far from the last add
const MAX_EXPOSURE_SOL = 2.5; // total cost at risk: drawdown guard
const MAX_MAIN_POSITIONS = 4; // one of the 5 slots stays free for probes

// ---- exits ------------------------------------------------------------------
const STOP_LOSS_KEEP = 0.9; // exit at -10% vs cost
const PARTIAL_TP_MULT = 1.45; // sell half here, trail the rest
const TRAIL_ARM_MULT = 1.2; // trailing stop arms at +20%
const TRAIL_KEEP = 0.84; // ... and exits 16% below the peak close value
const TRAIL_KEEP_AFTER_PARTIAL = 0.88; // tighter once half is banked
const BREAKEVEN_ARM_MULT = 1.3; // once peak value reached +30% ...
const BREAKEVEN_FLOOR_MULT = 1.03; // ... never give the trade back below +3%
const QUICK_CHECK_SLOTS = 180; // momentum that has not moved in ~72 s is dead
const QUICK_MIN_GAIN = 1.03; // ... exit unless already up this much
const FADE_WINDOW_SLOTS = 20;
const FADE_NET_SOL = -0.4; // net outflow over the fade window ...
const FADE_MAX_GAIN = 1.08; // ... exits only while the gain is still small
const WHALE_SELL_SOL = 2; // a single recorded sell this big ...
const WHALE_MAX_VS_PEAK = 0.92; // ... exits when value already slipped off peak
const TIME_STOP_SLOTS = 1200; // ~8 min without a real gain: leave
const TIME_STOP_MAX_GAIN = 1.15;
const HARD_HOLD_SLOTS = 3600; // ~24 min absolute cap unless riding to completion
const RIDE_RQ_SOL = 68; // near completion: fade/time exits off, trail stays

// ---- re-entry + guardrail pacing --------------------------------------------
const COOLDOWN_SLOTS = 250;
const MAX_ENTRIES_PER_COIN = 2;
const PROBE_SOL = 0.02;
const PROBE_MIN_RQ_SOL = 2.5;
const TARGET_ROUND_TRIPS = 26; // guardrail is 20; aim above it
const PACE_SECS = 18_000; // reach the target by 5 h of block time

interface TapeTrade {
  slot: number;
  buy: boolean;
  sol: number;
  user: string;
  price: number;
}

interface Tape {
  created: number | null;
  creator: string | null;
  firstPrice: number;
  peakRqSol: number;
  trades: TapeTrade[];
  entries: number;
  lastExitSlot: number;
}

interface Held {
  openedSlot: number;
  peakValueSol: number;
  lastValueSol: number;
  lastAddSlot: number;
  lastAddPrice: number;
  adds: number;
  filled: boolean;
  exiting: boolean;
  partialTaken: boolean;
  /** A partial take-profit sell was sent and has not resolved yet. */
  partialSent: boolean;
}

interface Signal {
  ok: boolean;
  netSol: number;
}

const tapes = new Map<Pubkey, Tape>();
const held = new Map<Pubkey, Held>();
const probes = new Set<Pubkey>();
const boughtCoins = new Set<Pubkey>();
const roundTripCoins = new Set<Pubkey>();
let firstBlockTime: number | null = null;
let lastBlockTime: number | null = null;
let firstSlotSeen: number | null = null;

function tapeOf(mint: Pubkey): Tape {
  let t = tapes.get(mint);
  if (t === undefined) {
    t = { created: null, creator: null, firstPrice: 0, peakRqSol: 0, trades: [], entries: 0, lastExitSlot: -1e12 };
    tapes.set(mint, t);
  }
  return t;
}

/** Close value of a position in SOL: curve proceeds after fees, minus the sell's tx fee. */
function closeValueSol(state: BotState, batch: Batch, mint: Pubkey): number {
  const pos = state.positions.get(mint);
  const curve = state.curves.get(mint);
  if (pos === undefined || curve === undefined) return 0;
  let vq = Number(curve.virtual_quote_reserves);
  let vt = Number(curve.virtual_token_reserves);
  for (const m of batch.marks) {
    if (m.mint === mint) {
      vq = Number(m.virtual_quote_reserves);
      vt = Number(m.virtual_token_reserves);
      break;
    }
  }
  const tokens = Number(pos.token_amount);
  if (vt <= 0 || tokens <= 0) return 0;
  const gross = (tokens / (vt + tokens)) * vq;
  return (gross / LAMPORTS) * CURVE_FEE_KEEP - Number(state.txFeeLamports()) / LAMPORTS;
}

/** Net recorded SOL flow (buys minus sells) over the last `slots` slots of a tape. */
function flowSol(t: Tape, now: number, slots: number): number {
  let net = 0;
  for (let i = t.trades.length - 1; i >= 0; i--) {
    const tr = t.trades[i]!;
    if (tr.slot <= now - slots) break;
    net += tr.buy ? tr.sol : -tr.sol;
  }
  return net;
}

function entrySignal(t: Tape, now: number, rqSol: number, price: number): Signal {
  const no: Signal = { ok: false, netSol: 0 };
  if (t.created === null) return no;
  const age = now - t.created;
  if (age < MIN_AGE_SLOTS || age > MAX_AGE_SLOTS) return no;
  if (rqSol < MIN_RQ_SOL || rqSol > MAX_RQ_SOL) return no;
  if (rqSol < t.peakRqSol * MIN_RQ_VS_PEAK) return no;
  if (t.firstPrice > 0 && price > t.firstPrice * MAX_PRICE_VS_FIRST) return no;

  const from = now - WINDOW_SLOTS;
  const mid = now - WINDOW_SLOTS / 2;
  let buySol = 0;
  let sellSol = 0;
  let buys = 0;
  let netOld = 0;
  let netNew = 0;
  let startPrice = -1;
  let high = 0;
  let last = 0;
  let biggestSell = 0;
  let creatorSellSol = 0;
  let price10Ago = -1;
  const byBuyer = new Map<string, number>();
  for (const tr of t.trades) {
    if (tr.slot <= now - 10) price10Ago = tr.price;
    if (tr.slot <= from) {
      startPrice = tr.price;
      continue;
    }
    if (startPrice < 0) startPrice = tr.price;
    // Acceleration: flow must be speeding up, not fading. A window whose
    // buying happened early and has since stalled is a top, not a launchpad.
    if (tr.slot <= mid) netOld += tr.buy ? tr.sol : -tr.sol;
    else netNew += tr.buy ? tr.sol : -tr.sol;
    if (tr.buy) {
      buySol += tr.sol;
      buys++;
      byBuyer.set(tr.user, (byBuyer.get(tr.user) ?? 0) + tr.sol);
    } else {
      sellSol += tr.sol;
      if (tr.sol > biggestSell) biggestSell = tr.sol;
      if (t.creator !== null && tr.user === t.creator) creatorSellSol += tr.sol;
    }
    if (tr.price > high) high = tr.price;
    last = tr.price;
  }
  if (buys < MIN_BUYS || byBuyer.size < MIN_BUYERS) return no;
  const net = buySol - sellSol;
  if (net < MIN_NET_SOL) return no;
  // Only the sign of the newer half is gated: requiring it to beat the
  // older half filtered out the dev window's biggest runner, whose flow
  // arrived in one burst and then merely continued.
  if (netNew <= 0) return no;
  void netOld;
  const gross = buySol + sellSol;
  if (gross <= 0 || buySol / gross < MIN_BUY_SHARE) return no;
  if (startPrice <= 0 || last <= 0) return no;
  const up = last / startPrice - 1;
  if (up < MIN_PRICE_UP || up > MAX_PRICE_UP) return no;
  if (last < high * NEAR_HIGH) return no;
  if (price10Ago > 0 && last < price10Ago * (1 - MAX_DROP_10_SLOTS)) return no;
  if (biggestSell > buySol * MAX_SELL_SHARE) return no;
  if (creatorSellSol >= MAX_CREATOR_SELL_SOL) return no;
  let topBuyer = 0;
  for (const v of byBuyer.values()) if (v > topBuyer) topBuyer = v;
  if (topBuyer > buySol * MAX_BUYER_SHARE) return no;
  return { ok: true, netSol: net };
}

await runBot({
  onBatch(state, batch) {
    const now = batch.slot;
    const cap = state.hello.caps.max_orders_per_batch;
    const txSol = Number(state.txFeeLamports()) / LAMPORTS;
    const orders: OrderInput[] = [];

    // -- fold fills into bookkeeping -----------------------------------------
    const pendingByMint = new Map<Pubkey, { buy: boolean; sell: boolean }>();
    for (const p of state.pending.values()) {
      const rec = pendingByMint.get(p.order.mint) ?? { buy: false, sell: false };
      if (p.order.side === 'buy') rec.buy = true;
      else rec.sell = true;
      pendingByMint.set(p.order.mint, rec);
    }
    for (const f of batch.fills) {
      if (f.client_id.startsWith('_')) continue;
      const h = held.get(f.mint);
      if (f.side === 'sell' && h !== undefined && h.partialSent) {
        // The partial take-profit resolves here: only a filled sell banks it.
        h.partialSent = false;
        if (f.status === 'filled') {
          h.partialTaken = true;
          // Rescale the peak to the remaining token fraction: the peak was
          // measured on the full position, the trail now guards only the rest.
          const remaining = state.positions.get(f.mint)?.token_amount ?? 0n;
          const sold = BigInt(f.token_amount);
          if (remaining + sold > 0n) {
            h.peakValueSol *= Number(remaining) / Number(remaining + sold);
          }
        }
      }
      if (f.status !== 'filled') continue;
      if (f.side === 'buy') {
        boughtCoins.add(f.mint);
        if (h !== undefined) h.filled = true;
      } else if (boughtCoins.has(f.mint)) {
        roundTripCoins.add(f.mint);
      }
    }

    // -- fold events into tapes ----------------------------------------------
    const traded = new Set<Pubkey>();
    const whaleDump = new Set<Pubkey>();
    for (const e of batch.events) {
      if (e.block_time !== null) {
        if (firstBlockTime === null) firstBlockTime = e.block_time;
        if (lastBlockTime === null || e.block_time > lastBlockTime) lastBlockTime = e.block_time;
      }
      if (e.event === 'CreateEvent') {
        const t = tapeOf(e.mint);
        t.created = e.slot;
        t.creator = e.creator;
      } else if (e.event === 'TradeEvent') {
        const t = tapeOf(e.mint);
        const sol = Number(e.sol_amount) / LAMPORTS;
        const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
        if (t.firstPrice <= 0 && price > 0) t.firstPrice = price;
        const rqSol = Number(e.real_quote_reserves) / LAMPORTS;
        if (rqSol > t.peakRqSol) t.peakRqSol = rqSol;
        t.trades.push({ slot: e.slot, buy: e.is_buy, sol, user: e.user, price });
        traded.add(e.mint);
        if (!e.is_buy && sol >= WHALE_SELL_SOL) whaleDump.add(e.mint);
      } else {
        // CompleteEvent: the replay closes any position itself; drop the tape.
        if (!held.has(e.mint) && !probes.has(e.mint)) tapes.delete(e.mint);
      }
    }
    for (const mint of traded) {
      const t = tapes.get(mint);
      if (t === undefined) continue;
      let cut = 0;
      while (cut < t.trades.length && t.trades[cut]!.slot <= now - 120) cut++;
      if (cut > 0) t.trades.splice(0, cut);
    }

    // -- exits first ----------------------------------------------------------
    for (const [mint, h] of held) {
      const pos = state.positions.get(mint);
      const curve = state.curves.get(mint);
      if (pos === undefined) {
        if (!pendingByMint.has(mint)) {
          held.delete(mint);
          const t = tapes.get(mint);
          if (t !== undefined) {
            if (h.filled) t.lastExitSlot = now;
            else if (t.entries > 0) t.entries--; // buy never landed: entry not spent
          }
        }
        continue;
      }
      h.filled = true;
      if (curve === undefined || curve.complete) continue;
      const value = closeValueSol(state, batch, mint);
      const cost = Number(pos.cost_lamports) / LAMPORTS;
      if (value > h.peakValueSol) h.peakValueSol = value;
      h.lastValueSol = value;
      const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
      const riding = rqSol >= RIDE_RQ_SOL;
      const t = tapeOf(mint);

      // Bank half at the take-profit multiple; the rest rides the trail.
      if (!h.partialTaken && !h.partialSent && !h.exiting && cost > 0 && value >= cost * PARTIAL_TP_MULT) {
        if (orders.length < cap && !(pendingByMint.get(mint)?.sell ?? false)) {
          const half = pos.token_amount / 2n;
          if (half > 0n) {
            orders.push({ side: 'sell', mint, token_amount: half, max_slippage_bps: SELL_SLIPPAGE_BPS });
            h.partialSent = true;
            continue;
          }
        }
      }

      let exit = h.exiting;
      if (!exit && cost > 0 && value <= cost * STOP_LOSS_KEEP) exit = true;
      // No-progress exit: most dev-window losers never moved after entry,
      // and holding them only added gap risk. A real runner is up within
      // the first minutes; anything else leaves while the loss is small.
      if (!exit && !riding && cost > 0 && now - h.openedSlot > QUICK_CHECK_SLOTS && value < cost * QUICK_MIN_GAIN) exit = true;
      // Breakeven lock: a trade that was up 35% does not become a loser.
      if (!exit && cost > 0 && h.peakValueSol >= cost * BREAKEVEN_ARM_MULT && value <= cost * BREAKEVEN_FLOOR_MULT) exit = true;
      if (!exit && cost > 0 && h.peakValueSol >= cost * TRAIL_ARM_MULT) {
        const keep = h.partialTaken ? TRAIL_KEEP_AFTER_PARTIAL : TRAIL_KEEP;
        if (value <= h.peakValueSol * keep) exit = true;
      }
      if (!exit && whaleDump.has(mint) && h.peakValueSol > 0 && value <= h.peakValueSol * WHALE_MAX_VS_PEAK) exit = true;
      if (!exit && !riding && cost > 0 && value < cost * FADE_MAX_GAIN && flowSol(t, now, FADE_WINDOW_SLOTS) < FADE_NET_SOL) exit = true;
      if (!exit && !riding && cost > 0 && now - h.openedSlot > TIME_STOP_SLOTS && value < cost * TIME_STOP_MAX_GAIN) exit = true;
      if (!exit && !riding && now - h.openedSlot > HARD_HOLD_SLOTS) exit = true;
      if (!exit) continue;
      h.exiting = true;
      if (pendingByMint.get(mint)?.sell ?? false) continue; // a sell is already in flight
      // A buy (add) is still in flight: selling now would strand that buy
      // into a position we then pay to sell again. Wait for it to land;
      // the exit fires on the next batch with the full position in hand.
      if (pendingByMint.get(mint)?.buy ?? false) continue;
      if (orders.length >= cap) break;
      orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: SELL_SLIPPAGE_BPS });
    }

    // -- probe exits: sell the whole probe as soon as its buy lands ----------
    for (const mint of probes) {
      const pos = state.positions.get(mint);
      const curve = state.curves.get(mint);
      if (pos === undefined) {
        if (!pendingByMint.has(mint)) probes.delete(mint);
        continue;
      }
      if (curve === undefined || curve.complete) continue;
      if (pendingByMint.get(mint)?.sell ?? false) continue;
      if (orders.length >= cap) break;
      orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: SELL_SLIPPAGE_BPS });
    }

    // -- entries and adds ------------------------------------------------------
    let freeSol = Number(state.freeCashLamports()) / LAMPORTS;
    let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
    let exposureSol = 0;
    for (const pos of state.positions.values()) exposureSol += Number(pos.cost_lamports) / LAMPORTS;
    for (const p of state.pending.values()) {
      if (p.order.side === 'buy') exposureSol += Number(p.order.quote_lamports) / LAMPORTS;
    }

    interface Candidate {
      mint: Pubkey;
      netSol: number;
      price: number;
      rqSol: number;
    }
    const candidates: Candidate[] = [];
    for (const mint of traded) {
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      if (curve.trades < MIN_LIFETIME_TRADES) continue;
      if (probes.has(mint)) continue;
      const t = tapes.get(mint);
      if (t === undefined) continue;
      const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
      const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
      const h = held.get(mint);
      if (h === undefined) {
        if (t.entries >= MAX_ENTRIES_PER_COIN) continue;
        if (now - t.lastExitSlot < COOLDOWN_SLOTS) continue;
        const sig = entrySignal(t, now, rqSol, price);
        if (!sig.ok) continue;
        candidates.push({ mint, netSol: sig.netSol, price, rqSol });
      } else if (!h.exiting && h.filled) {
        candidates.push({ mint, netSol: flowSol(t, now, WINDOW_SLOTS), price, rqSol });
      }
    }
    candidates.sort((a, b) => (b.netSol - a.netSol) || (a.mint < b.mint ? -1 : a.mint > b.mint ? 1 : 0));

    for (const c of candidates) {
      if (orders.length >= cap) break;
      if (pendingByMint.has(c.mint)) continue;
      const h = held.get(c.mint);
      let want: number;
      if (h === undefined) {
        if (slotsLeft <= 0) continue;
        if (held.size >= MAX_MAIN_POSITIONS) continue;
        want = FIRST_BUY_SOL;
      } else {
        const pos = state.positions.get(c.mint);
        if (pos === undefined) continue;
        const cost = Number(pos.cost_lamports) / LAMPORTS;
        if (h.adds >= MAX_ADDS || cost >= MAX_STAKE_SOL - MIN_BUY_SOL) continue;
        if (now - h.lastAddSlot < ADD_MIN_GAP_SLOTS) continue;
        if (h.lastValueSol < cost * ADD_MIN_GAIN) continue;
        if (c.price < h.lastAddPrice * ADD_MIN_STEP) continue;
        if (flowSol(tapeOf(c.mint), now, FADE_WINDOW_SLOTS) <= 0) continue;
        if (c.rqSol > MAX_RQ_SOL) continue;
        want = Math.min(ADD_BUY_SOL, MAX_STAKE_SOL - cost);
      }
      const capSol = Number(state.maxBuyLamports(c.mint)) / LAMPORTS;
      let amount = Math.min(capSol, want, MAX_EXPOSURE_SOL - exposureSol);
      if (amount > freeSol - txSol) amount = freeSol - txSol;
      if (amount < MIN_BUY_SOL) continue;
      const lamports = BigInt(Math.floor(amount * LAMPORTS));
      if (lamports <= 0n) continue;
      orders.push({ side: 'buy', mint: c.mint, quote_lamports: lamports, max_slippage_bps: BUY_SLIPPAGE_BPS });
      freeSol -= amount + txSol;
      exposureSol += amount;
      if (h === undefined) {
        held.set(c.mint, {
          openedSlot: now,
          peakValueSol: 0,
          lastValueSol: 0,
          lastAddSlot: now,
          lastAddPrice: c.price,
          adds: 0,
          filled: false,
          exiting: false,
          partialTaken: false,
          partialSent: false,
        });
        tapeOf(c.mint).entries++;
        slotsLeft--;
      } else {
        h.adds++;
        h.lastAddSlot = now;
        h.lastAddPrice = c.price;
      }
    }

    // -- guardrail pacing probes ----------------------------------------------
    if (firstSlotSeen === null) firstSlotSeen = now;
    if (probes.size < 1 && slotsLeft > 0) {
      // Elapsed run time: block times when the stream carries them, else a
      // slot-based estimate (~0.4 s per slot) so pacing never silently dies.
      const elapsed =
        firstBlockTime !== null && lastBlockTime !== null
          ? Math.max(0, lastBlockTime - firstBlockTime)
          : Math.max(0, (now - firstSlotSeen) * 0.4);
      const paceTarget = Math.ceil(TARGET_ROUND_TRIPS * Math.min(1, elapsed / PACE_SECS));
      const behind = roundTripCoins.size + probes.size < paceTarget - 1;
      const urgent = elapsed >= PACE_SECS - 1000 && roundTripCoins.size < TARGET_ROUND_TRIPS;
      if (behind || urgent) {
        // Probe the most liquid traded coin first: the round trip's own
        // price impact is smallest there, so the guardrail costs least.
        // Mint order breaks ties, keeping the choice deterministic.
        const probeMints = [...traded].sort((a, b) => {
          const ra = Number(state.curves.get(a)?.real_quote_reserves ?? 0n);
          const rb = Number(state.curves.get(b)?.real_quote_reserves ?? 0n);
          return rb - ra || (a < b ? -1 : a > b ? 1 : 0);
        });
        for (const mint of probeMints) {
          if (orders.length >= cap || probes.size >= 1) break;
          if (held.has(mint) || probes.has(mint) || pendingByMint.has(mint)) continue;
          if (state.positions.has(mint)) continue;
          if (roundTripCoins.has(mint)) continue; // probes exist to add new coins
          const curve = state.curves.get(mint);
          if (curve === undefined || curve.complete) continue;
          if (Number(curve.real_quote_reserves) / LAMPORTS < PROBE_MIN_RQ_SOL) continue;
          if (Number(state.maxBuyLamports(mint)) / LAMPORTS < PROBE_SOL) continue;
          if (freeSol < PROBE_SOL + 2 * txSol) break;
          orders.push({
            side: 'buy',
            mint,
            quote_lamports: BigInt(Math.floor(PROBE_SOL * LAMPORTS)),
            max_slippage_bps: BUY_SLIPPAGE_BPS,
          });
          probes.add(mint);
          freeSol -= PROBE_SOL + txSol;
          slotsLeft--;
        }
      }
    }

    return orders;
  },
});
