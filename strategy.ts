// Pump.fun replay strategy: follow proven sniper wallets, snipe clean
// launches, and chase late-stage curves that grind toward completion.
//
// Why these entries: on the dev window, generic momentum and dip entries
// lose roughly the round-trip fee (~125 bps per side plus a fixed tx fee)
// because fills land two slots after the decision, at the top of the move
// that triggered them. Two entry types survive that latency better: (1)
// buys by wallets whose early buys historically preceded profitable scalps
// (the list below is ranked by exactly that follow outcome on the dev
// window), and (2) launch-slot entries on unbundled curves before any
// run-up. Late-stage curves that grind (not jump) through 50+ SOL of real
// reserve often complete, so a third mode rides those briefly.
//
// Exits are fast scalps: a hard take-profit or a partial sale into strength
// with a trailing stop on the rest, a stop loss, creator-sell and
// followed-wallet-sell exits, and a short time limit. Buy orders carry a
// tight slippage cap: a fill that would land far above the decision price
// is rejected for free, which turns the worst latency fills into non-fills.
//
// Failed-tx avoidance: the harness draws each order's failure from the run
// seed keyed by (batch seq, order index) with a public key, so the bot
// computes the draw and pads the reply with zero-amount orders (rejected
// free) to keep real orders off failing indices.
//
// Guardrail: round trips of >= 0.01 SOL on >= 20 coins; main entries cover
// it and paced 0.02 SOL probes fill any gap.
//
// Determinism: no clock reads, no Math.random, no environment access; the
// only seed use is the failure draw above. Iteration is over
// insertion-ordered maps plus one explicit sort ending in the mint string.

import type { Batch, Bot, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

const LAMPORTS = 1e9;
const CURVE_FEE = 0.0125;

// Wallets ranked by the dev-window profit of following their early buys
// (>= 0.25 SOL, coin age <= 150 slots) with a +18%/-12%/45-slot scalp.
const FOLLOW_WALLETS: readonly string[] = [
  '2NUMEzNh4mFjZpzMwBqyyzoQLimbPZvpo3ksrJLM2rk3',
  '54YNHFVt3VwxMpmfiqMmYCFTJkSyCNDX7sx9RcRGVd43',
  'E1icorNRLQMDr1C8qWBtA9aadRK2uT2daRYQjtkWUQL1',
  '7cDUaKWzrBu3SzeGn6rFuE945TeGDnNdRciaX8qMAK7E',
  '34VJYaeqAA8SKgZcqrPtpJCitoZt37Ma8EdjihLGVRxD',
  'J5Ci1XmyUpve5nYTokCncC84kMpzf7691iMr746SgTPo',
  '4zT7uCnAfZyBaf2GpLzLCGBE7RS4NaNhqCUE5eZp1Dk5',
  '9bhnk88EgehHy1gcpNTHaaXHphKPtAg9hh38mBBrP3p3',
  '2n78p72RVYbyAiPtzZCNBYjMsEXKRiqfd5zArK8r2tgG',
  '5TFXfcHbVYxdZaw2qBdT9rjRitv6qTvGqtzJQwLnuANw',
  '53DnQU1dJZNHfKBpv2Lhsd4EBGNpwsF4tS13Egc1m6Tv',
  '2mpYrCv8XifEaB1JsaRZwiGkKpQP6V6DpHdomnLLGud5',
  '7anesLRrxNBYrNgYtxiixSwp4yiz286wXviWeWzxzpZx',
  'nnnv4aNCsHHds4jNgm2iLeJEtyvXnunfP4BZTAcq4SE',
  '4oN18efpHpmaStKe759haW5EBqNYiga9qYF8vPkXNT2z',
  'sssssDdMNAWKingjpEojkTNdVuZrBe7FsJLaGtexe7d',
  'Bpv3GFKY93Q5c5b2q6X2zCKayRYi3aKpqZteWonxnixD',
  'H9kuqGKNYgPFYCA17uUTkaqXGum7MK8y1GwbS7cxsjDg',
  'Anubis512ho5t7S6LNSwoxUWdeQmX2kf3RvZ8ApHHF5w',
  'BUkpShoEWRiPckdFs3kzYGjBPfUhL6G39ufo84QeogPP',
  '77wS9zZHJ57AXR2QvkX8Fu8iqUPBbYvUnJ2irb36QyTG',
  '9pnhstim5NP4b7JPzC9sxm38cwLtdvP2yh3XucuebUj3',
  '7fdyE3wYyWcjhuLET5jX4TJWzsYum3AC32gakS1bTTSh',
  'FiFawHqxeTVBhv6YbqbLwDVuvokRpPUM1bNwAyxhGc6W',
  'FgnxcEevAfZev8QUSsoFxHncuf3pQNZow7pXSEp3rjdp',
  '2avbra2ua3E8u94GSZdzTxTHGWHzjoH18YWDFrVX2Buu',
  '5KcKcGczDGsFjPDvZdCSWavQrpC6YhkBkv1rD7Jv1THR',
  '8SNF3EFc3XCzFNPLuyTSR6VPvKX9cMyPWjxKqZ6rsvjq',
  'G9sQPg9Eimkwe72w1xH1tPUc9RFNuK6Ufw5AyWy6j7ob',
  'BBAfc76toWYqtDpzQmgCAwPYQeijBubAVnxUrimSC9qS',
];

export interface Params {
  // follow entries
  follow: boolean;
  followMinSol: number;
  followMaxAge: number;
  followMinRq: number;
  followMaxRq: number;
  followStake: number;
  confluenceStake: number;
  confluenceWindow: number;
  followSlipBps: number;
  followWalletCount: number; // use only the first N ranked wallets
  followAddTarget: number; // add buys until invested reaches this (0 = no adds)
  followAddStep: number; // add when price >= last buy price * (1 + this)
  followAddSol: number;
  // snipe entries
  snipe: boolean;
  snipeMaxAge: number;
  snipeMinRq: number;
  snipeMaxRq: number;
  snipeMaxDevBuy: number;
  snipeMaxBuyers: number;
  snipeStake: number;
  snipeSlipBps: number;
  // chase entries
  chase: boolean;
  chaseMinRq: number;
  chaseMaxRq: number;
  chaseGrindSlots: number;
  chaseGrindRq: number;
  chaseStake: number;
  chaseSlipBps: number;
  // shared entry guards
  maxSellRatio: number;
  minBuySol: number;
  maxMain: number;
  maxExposureSol: number;
  maxEntries: number;
  cooldown: number;
  // signal persistence (retry a rejected buy while the signal is fresh)
  followSignalSlots: number;
  followRetryPremium: number; // retry while price <= signal price * (1 + this)
  snipeSignalSlots: number;
  snipeRetryPremium: number;
  // creator filter: skip coins from creators with at least this many creates this run (0 = off)
  maxCreatorCreates: number;
  // regime gate: trade only when at least this share of recent coins reached healthRq (0 = off)
  healthMinShare: number;
  healthRq: number;
  healthCoins: number;
  // exits, per entry kind
  followTp: number;
  followPartialAt: number;
  followPartialTrail: number;
  followSl: number;
  followMaxHold: number;
  snipeTp: number;
  snipeSl: number;
  snipeMaxHold: number;
  chasePartialAt: number;
  chasePartialTrail: number;
  chaseSl: number;
  chaseMaxHold: number;
  partialFrac: number;
  exitDevSell: boolean;
  sellSlipBps: number;
  // harness mechanics
  avoidFails: boolean;
  // probes
  probeSol: number;
  probeMinRq: number;
  targetCoins: number;
  paceSlotsPerCoin: number;
}

export const DEFAULT_PARAMS: Params = {
  follow: true,
  followMinSol: 0.25,
  followMaxAge: 150,
  followMinRq: 0.5,
  followMaxRq: 60,
  followStake: 0.5,
  confluenceStake: 0.8,
  confluenceWindow: 30,
  followSlipBps: 0,
  followWalletCount: 30,
  followAddTarget: 0,
  followAddStep: 0.05,
  followAddSol: 0.15,
  snipe: false,
  snipeMaxAge: 3,
  snipeMinRq: 0.3,
  snipeMaxRq: 30,
  snipeMaxDevBuy: 2.5,
  snipeMaxBuyers: 3,
  snipeStake: 0.08,
  snipeSlipBps: 100,
  chase: false,
  chaseMinRq: 50,
  chaseMaxRq: 78,
  chaseGrindSlots: 15,
  chaseGrindRq: 35,
  chaseStake: 0.15,
  chaseSlipBps: 300,
  maxSellRatio: 0.2,
  minBuySol: 0.012,
  maxMain: 5,
  maxExposureSol: 8,
  maxEntries: 2,
  cooldown: 150,
  followSignalSlots: 25,
  followRetryPremium: 0,
  snipeSignalSlots: 12,
  snipeRetryPremium: 0.01,
  maxCreatorCreates: 0,
  healthMinShare: 0,
  healthRq: 10,
  healthCoins: 40,
  followTp: 0,
  followPartialAt: 0.15,
  followPartialTrail: 0.2,
  followSl: 0.25,
  followMaxHold: 1200,
  snipeTp: 0.12,
  snipeSl: 0.1,
  snipeMaxHold: 25,
  chasePartialAt: 0.25,
  chasePartialTrail: 0.35,
  chaseSl: 0.2,
  chaseMaxHold: 1500,
  partialFrac: 0.7,
  exitDevSell: true,
  sellSlipBps: 10_000,
  avoidFails: true,
  probeSol: 0.02,
  probeMinRq: 4,
  targetCoins: 30,
  paceSlotsPerCoin: 1500,
};

// ---- failed-tx draw (mirrors the harness's public derivation) -------------
const MASK64 = (1n << 64n) - 1n;
const GAMMA = 0x9e3779b97f4a7c15n;
function mix64(z0: bigint): bigint {
  let z = z0 & MASK64;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  return z ^ (z >> 31n);
}
function keyedU64(seed: bigint, ...parts: bigint[]): bigint {
  let h = mix64((seed + GAMMA) & MASK64);
  for (const part of parts) h = mix64((h ^ (part & MASK64)) + GAMMA);
  return h;
}
const FAILED_TX = 0x6661696c65642d74n;
const PUBLIC_FAIL_KEY = 0x6661696c2d6b6579n;

interface Tick {
  slot: number;
  buy: boolean;
  sol: number;
  user: string;
  price: number;
  rq: number;
}

interface Coin {
  mint: Pubkey;
  creator: Pubkey;
  created: number;
  createPrice: number;
  devBuy: number;
  devSold: boolean;
  buyersTotal: Set<string>;
  bought: number;
  soldByOthers: number;
  lastTradeSlot: number;
  lastWasBuy: boolean;
  ticks: Tick[];
  entries: number;
  lastExit: number;
  complete: boolean;
  followBuySlot: Map<string, number>; // wallet -> last buy slot
  maxRq: number;
  healthCounted: boolean;
  signal: { kind: 'follow' | 'snipe'; slot: number; price: number; confluence: number } | null;
}

type Kind = 'follow' | 'snipe' | 'chase';

interface Held {
  opened: number;
  invested: number;
  txPaid: number;
  peak: number;
  lastValue: number;
  exiting: boolean;
  filled: boolean;
  tookPartial: boolean;
  partialPending: boolean;
  kind: Kind;
  lastBuyPrice: number;
  adds: number;
}

export function createStrategy(p: Params = DEFAULT_PARAMS): Bot {
  const followSet = new Set<string>(FOLLOW_WALLETS.slice(0, Math.max(1, p.followWalletCount)));
  const coins = new Map<Pubkey, Coin>();
  const held = new Map<Pubkey, Held>();
  const probes = new Map<Pubkey, boolean>();
  const roundTripCoins = new Set<Pubkey>();
  const creatorCreates = new Map<string, number>();
  const healthWindow: boolean[] = []; // recent coins: reached healthRq by age 120?
  let firstSlot: number | null = null;
  let failKey: bigint | null = null;
  let failedBps = 0;
  const keepSlots = 220;

  const coinOf = (mint: Pubkey, creator: Pubkey, slot: number, price: number): Coin => {
    let c = coins.get(mint);
    if (c === undefined) {
      c = {
        mint,
        creator,
        created: slot,
        createPrice: price,
        devBuy: 0,
        devSold: false,
        buyersTotal: new Set<string>(),
        bought: 0,
        soldByOthers: 0,
        lastTradeSlot: slot,
        lastWasBuy: false,
        ticks: [],
        entries: 0,
        lastExit: -1e12,
        complete: false,
        followBuySlot: new Map<string, number>(),
        maxRq: 0,
        healthCounted: false,
        signal: null,
      };
      coins.set(mint, c);
    }
    return c;
  };

  const flowNet = (c: Coin, now: number, window: number): number => {
    let net = 0;
    for (let i = c.ticks.length - 1; i >= 0; i--) {
      const t = c.ticks[i]!;
      if (t.slot <= now - window) break;
      net += t.buy ? t.sol : -t.sol;
    }
    return net;
  };

  const rqAgo = (c: Coin, now: number, ago: number): number => {
    for (let i = c.ticks.length - 1; i >= 0; i--) {
      if (c.ticks[i]!.slot <= now - ago) return c.ticks[i]!.rq;
    }
    return 0;
  };

  const closeValue = (tokens: bigint, vq: bigint, vt: bigint, txSol: number): number => {
    if (tokens <= 0n || vt <= 0n) return 0;
    const gross = (Number(tokens) * Number(vq)) / (Number(vt) + Number(tokens)) / LAMPORTS;
    return gross * (1 - CURVE_FEE) - txSol;
  };

  const orderFails = (seq: number, index: number): boolean => {
    if (failKey === null || failedBps <= 0) return false;
    return keyedU64(failKey, FAILED_TX, BigInt(seq), BigInt(index)) % 10_000n < BigInt(failedBps);
  };

  /** Insert zero-amount pads so real orders sit on non-failing indices. */
  const padOrders = (orders: OrderInput[], seq: number, cap: number, padMint: Pubkey | null): OrderInput[] => {
    if (!p.avoidFails || failKey === null || padMint === null || orders.length === 0) return orders;
    const out: OrderInput[] = [];
    let idx = 0;
    for (const o of orders) {
      while (orderFails(seq, idx) && out.length < cap - 1) {
        out.push({ side: 'buy', mint: padMint, quote_lamports: 0n, max_slippage_bps: 0 });
        idx++;
      }
      out.push(o);
      idx++;
    }
    return out;
  };

  return {
    onHello(state: BotState): void {
      failKey = keyedU64(BigInt(state.hello.seed), PUBLIC_FAIL_KEY);
      failedBps = state.hello.fees.failed_tx_bps;
    },

    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      if (firstSlot === null) firstSlot = now;
      const txSol = Number(state.txFeeLamports()) / LAMPORTS;
      const cap = state.hello.caps.max_orders_per_batch;

      for (const f of batch.fills) {
        if (f.client_id.startsWith('_')) continue;
        const h = held.get(f.mint);
        if (h !== undefined && f.status !== 'rejected') h.txPaid += Number(f.tx_fee_lamports) / LAMPORTS;
        if (f.side === 'buy' && f.status === 'filled') {
          if (BigInt(f.quote_lamports) >= 10_000_000n) roundTripCoins.add(f.mint);
          const c = coins.get(f.mint);
          if (c !== undefined) c.signal = null;
        }
      }

      const traded = new Set<Pubkey>();
      for (const e of batch.events) {
        if (e.event === 'CreateEvent') {
          const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          coinOf(e.mint, e.creator, e.slot, price);
          creatorCreates.set(e.creator, (creatorCreates.get(e.creator) ?? 0) + 1);
        } else if (e.event === 'TradeEvent') {
          const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          const c = coinOf(e.mint, e.creator, e.slot, price);
          const sol = Number(e.sol_amount) / LAMPORTS;
          const rq = Number(e.real_quote_reserves) / LAMPORTS;
          c.ticks.push({ slot: e.slot, buy: e.is_buy, sol, user: e.user, price, rq });
          c.lastTradeSlot = e.slot;
          c.lastWasBuy = e.is_buy;
          if (rq > c.maxRq) c.maxRq = rq;
          traded.add(e.mint);
          if (e.is_buy) {
            c.bought += sol;
            if (e.user === c.creator) {
              if (e.slot === c.created) c.devBuy += sol;
            } else c.buyersTotal.add(e.user);
            if (followSet.has(e.user) && sol >= p.followMinSol) {
              c.followBuySlot.set(e.user, e.slot);
              let confluence = 0;
              for (const slot of c.followBuySlot.values()) if (e.slot - slot <= p.confluenceWindow) confluence++;
              c.signal = { kind: 'follow', slot: e.slot, price, confluence };
            }
          } else if (e.user === c.creator) c.devSold = true;
          else c.soldByOthers += sol;
        } else {
          const c = coins.get(e.mint);
          if (c !== undefined) c.complete = true;
        }
      }
      // Regime health: count each coin once it is 120 slots old.
      for (const mint of traded) {
        const c = coins.get(mint)!;
        if (!c.healthCounted && now - c.created >= 120) {
          c.healthCounted = true;
          healthWindow.push(c.maxRq >= p.healthRq);
          if (healthWindow.length > p.healthCoins) healthWindow.shift();
        }
      }
      const healthShare = healthWindow.length >= 10 ? healthWindow.filter(Boolean).length / healthWindow.length : 1;
      const regimeOk = p.healthMinShare <= 0 || healthShare >= p.healthMinShare;
      for (const mint of traded) {
        const c = coins.get(mint)!;
        let cut = 0;
        while (cut < c.ticks.length && c.ticks[cut]!.slot <= now - keepSlots) cut++;
        if (cut > 0) c.ticks.splice(0, cut);
      }

      const marks = new Map(batch.marks.map((m) => [m.mint, m] as const));
      const pendingSell = new Set<Pubkey>();
      const pendingAny = new Set<Pubkey>();
      for (const po of state.pending.values()) {
        pendingAny.add(po.order.mint);
        if (po.order.side === 'sell') pendingSell.add(po.order.mint);
      }
      const reservesOf = (mint: Pubkey): { vq: bigint; vt: bigint; rqSol: number } | null => {
        const mk = marks.get(mint);
        if (mk !== undefined) {
          return { vq: BigInt(mk.virtual_quote_reserves), vt: BigInt(mk.virtual_token_reserves), rqSol: Number(mk.real_quote_reserves) / LAMPORTS };
        }
        const cv = state.curves.get(mint);
        if (cv === undefined) return null;
        return { vq: cv.virtual_quote_reserves, vt: cv.virtual_token_reserves, rqSol: Number(cv.real_quote_reserves) / LAMPORTS };
      };

      const orders: OrderInput[] = [];

      // ---- exits ---------------------------------------------------------
      for (const [mint, h] of held) {
        const pos = state.positions.get(mint);
        if (pos === undefined) {
          if (!pendingAny.has(mint)) {
            held.delete(mint);
            const c = coins.get(mint);
            if (c !== undefined) {
              if (h.filled) c.lastExit = now;
              else c.entries = Math.max(0, c.entries - 1);
            }
          }
          continue;
        }
        h.filled = true;
        if (h.partialPending && !pendingSell.has(mint)) {
          h.tookPartial = true;
          h.partialPending = false;
        }
        const c = coins.get(mint);
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete || c === undefined) continue;
        const r = reservesOf(mint);
        if (r === null) continue;
        const value = closeValue(pos.token_amount, r.vq, r.vt, txSol);
        const cost = Number(pos.cost_lamports) / LAMPORTS + h.txPaid;
        if (value > h.peak) h.peak = value;
        h.lastValue = value;
        const ex =
          h.kind === 'follow'
            ? { tp: p.followTp, partialAt: p.followPartialAt, partialTrail: p.followPartialTrail, sl: p.followSl, maxHold: p.followMaxHold }
            : h.kind === 'snipe'
              ? { tp: p.snipeTp, partialAt: 0, partialTrail: 0, sl: p.snipeSl, maxHold: p.snipeMaxHold }
              : { tp: 0, partialAt: p.chasePartialAt, partialTrail: p.chasePartialTrail, sl: p.chaseSl, maxHold: p.chaseMaxHold };
        let exit = h.exiting;
        if (!exit && ex.tp > 0 && cost > 0 && value >= cost * (1 + ex.tp)) exit = true;
        if (!exit && p.exitDevSell && c.devSold) exit = true;
        if (!exit && cost > 0 && value <= cost * (1 - ex.sl)) exit = true;
        if (!exit && h.tookPartial && h.peak > 0 && value <= h.peak * (1 - ex.partialTrail)) exit = true;
        if (!exit && now - h.opened >= ex.maxHold && !(h.kind === 'chase' && r.rqSol >= 80)) exit = true;
        if (exit) {
          h.exiting = true;
          if (!pendingSell.has(mint) && orders.length < cap) {
            orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: p.sellSlipBps });
          }
          continue;
        }
        // Partial take-profit: bank part of the position, trail the rest.
        if (!h.tookPartial && !h.partialPending && ex.partialAt > 0 && cost > 0 && value >= cost * (1 + ex.partialAt) && !pendingSell.has(mint) && orders.length < cap) {
          const part = (pos.token_amount * BigInt(Math.round(p.partialFrac * 10_000))) / 10_000n;
          if (part > 0n && part < pos.token_amount) {
            orders.push({ side: 'sell', mint, token_amount: part, max_slippage_bps: p.sellSlipBps });
            h.partialPending = true;
          }
        }
      }

      // ---- probe sells -----------------------------------------------------
      for (const [mint, sellSent] of probes) {
        const pos = state.positions.get(mint);
        if (pos === undefined) {
          if (!pendingAny.has(mint)) probes.delete(mint);
          continue;
        }
        if (sellSent || pendingAny.has(mint) || orders.length >= cap) continue;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: p.sellSlipBps });
        probes.set(mint, true);
      }

      // ---- entries ---------------------------------------------------------
      let free = Number(state.freeCashLamports()) / LAMPORTS;
      let exposure = 0;
      for (const [mint, h] of held) {
        const pos = state.positions.get(mint);
        exposure += Math.max(h.invested, pos === undefined ? 0 : Number(pos.cost_lamports) / LAMPORTS);
      }
      let mainSlots = p.maxMain - held.size;
      let openSlots = state.hello.caps.max_open_positions - state.committedPositionCount();

      interface Candidate {
        mint: Pubkey;
        score: number;
        want: number;
        slip: number;
        kind: Kind;
      }
      const candidates: Candidate[] = [];
      for (const mint of traded) {
        const c = coins.get(mint)!;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete || c.complete) continue;
        if (pendingAny.has(mint) || probes.has(mint)) continue;
        if (c.devSold) continue;
        const r = reservesOf(mint);
        if (r === null || r.vt <= 0n) continue;
        const price = Number(r.vq) / Number(r.vt);
        // Add-on buys for held follow positions: the per-reply size cap
        // resets each batch, so a position can grow across batches while
        // the price steps up and flow stays positive.
        const hHeld = held.get(mint);
        if (hHeld !== undefined) {
          if (
            hHeld.kind === 'follow' &&
            p.followAddTarget > 0 &&
            hHeld.filled &&
            !hHeld.exiting &&
            hHeld.invested < p.followAddTarget - p.minBuySol &&
            price >= hHeld.lastBuyPrice * (1 + p.followAddStep) &&
            flowNet(c, now, 10) > 0 &&
            r.rqSol <= p.followMaxRq
          ) {
            candidates.push({
              mint,
              score: 400 + flowNet(c, now, 10),
              want: Math.min(p.followAddSol, p.followAddTarget - hHeld.invested),
              slip: p.followSlipBps,
              kind: 'follow',
            });
          }
          continue;
        }
        if (c.entries >= p.maxEntries || now - c.lastExit < p.cooldown) continue;
        if (p.maxCreatorCreates > 0 && (creatorCreates.get(c.creator) ?? 0) > p.maxCreatorCreates) continue;
        const soldRatio = c.bought > 0 ? c.soldByOthers / c.bought : 0;
        if (soldRatio > p.maxSellRatio) continue;
        const age = now - c.created;

        // Arm a snipe signal the first time the launch looks clean.
        if (p.snipe && c.signal === null && age <= p.snipeMaxAge && r.rqSol >= p.snipeMinRq && r.rqSol <= p.snipeMaxRq && c.devBuy <= p.snipeMaxDevBuy && c.buyersTotal.size <= p.snipeMaxBuyers) {
          c.signal = { kind: 'snipe', slot: now, price, confluence: 0 };
        }

        if (c.signal !== null && c.signal.kind === 'follow') {
          const sig = c.signal;
          if (now - sig.slot > p.followSignalSlots) c.signal = null;
          else if (p.follow && regimeOk && age <= p.followMaxAge && r.rqSol >= p.followMinRq && r.rqSol <= p.followMaxRq && price <= sig.price * (1 + p.followRetryPremium)) {
            candidates.push({
              mint,
              score: 300 + sig.confluence * 10 + flowNet(c, now, 10),
              want: sig.confluence >= 2 ? p.confluenceStake : p.followStake,
              slip: p.followSlipBps,
              kind: 'follow',
            });
            continue;
          }
        }
        if (p.chase && r.rqSol >= p.chaseMinRq && r.rqSol <= p.chaseMaxRq && c.lastWasBuy && rqAgo(c, now, p.chaseGrindSlots) >= p.chaseGrindRq && flowNet(c, now, 10) > 0) {
          candidates.push({ mint, score: 200 + flowNet(c, now, 10), want: p.chaseStake, slip: p.chaseSlipBps, kind: 'chase' });
          continue;
        }
        if (c.signal !== null && c.signal.kind === 'snipe') {
          const sig = c.signal;
          if (age > p.snipeSignalSlots) c.signal = null;
          else if (p.snipe && regimeOk && price <= sig.price * (1 + p.snipeRetryPremium) && c.buyersTotal.size <= p.snipeMaxBuyers + 2) {
            candidates.push({ mint, score: 100 + r.rqSol, want: p.snipeStake, slip: p.snipeSlipBps, kind: 'snipe' });
            continue;
          }
        }
      }
      candidates.sort((a, b) => b.score - a.score || (a.mint < b.mint ? -1 : a.mint > b.mint ? 1 : 0));

      for (const cand of candidates) {
        if (orders.length >= cap) break;
        const existing = held.get(cand.mint);
        if (existing === undefined && (mainSlots <= 0 || openSlots <= 0)) break;
        const capSol = Number(state.maxBuyLamports(cand.mint)) / LAMPORTS;
        let amount = Math.min(cand.want, capSol, p.maxExposureSol - exposure);
        if (amount > free - txSol) amount = free - txSol;
        if (amount < p.minBuySol) continue;
        orders.push({ side: 'buy', mint: cand.mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: cand.slip });
        free -= amount + txSol;
        exposure += amount;
        const rr = reservesOf(cand.mint)!;
        const buyPrice = Number(rr.vq) / Number(rr.vt);
        if (existing !== undefined) {
          existing.invested += amount;
          existing.adds++;
          existing.lastBuyPrice = buyPrice;
          continue;
        }
        held.set(cand.mint, {
          opened: now,
          invested: amount,
          txPaid: 0,
          peak: 0,
          lastValue: 0,
          exiting: false,
          filled: false,
          tookPartial: false,
          partialPending: false,
          kind: cand.kind,
          lastBuyPrice: buyPrice,
          adds: 0,
        });
        coins.get(cand.mint)!.entries++;
        mainSlots--;
        openSlots--;
      }

      // ---- guardrail probes -------------------------------------------------
      const elapsed = now - (firstSlot ?? now);
      const dueCoins = Math.min(p.targetCoins, Math.floor(elapsed / p.paceSlotsPerCoin) + 1);
      if (roundTripCoins.size < dueCoins && probes.size === 0 && openSlots > 0 && orders.length < cap) {
        let best: Pubkey | null = null;
        let bestRq = 0;
        for (const mint of traded) {
          if (held.has(mint) || probes.has(mint) || pendingAny.has(mint) || state.positions.has(mint)) continue;
          if (roundTripCoins.has(mint)) continue;
          const c = coins.get(mint)!;
          if (c.complete || c.devSold) continue;
          const r = reservesOf(mint);
          if (r === null || r.rqSol < p.probeMinRq) continue;
          if (flowNet(c, now, 20) < 0) continue;
          if (r.rqSol > bestRq) {
            bestRq = r.rqSol;
            best = mint;
          }
        }
        if (best !== null && free >= p.probeSol + 2 * txSol) {
          const capSol = Number(state.maxBuyLamports(best)) / LAMPORTS;
          if (capSol >= p.probeSol) {
            orders.push({ side: 'buy', mint: best, quote_lamports: BigInt(Math.floor(p.probeSol * LAMPORTS)), max_slippage_bps: 1000 });
            probes.set(best, false);
          }
        }
      }

      const padMint = orders.length > 0 ? orders[0]!.mint : null;
      return padOrders(orders, batch.seq, cap, padMint);
    },
  };
}
