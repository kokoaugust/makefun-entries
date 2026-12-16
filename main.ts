// Pump.fun 6H Paper Sprint bot — deterministic, self-contained (agent-fun/replay/v2 wire protocol
// implemented inline; no imports, no clock, no randomness, no network).
//
// Strategy: early-momentum scalps with a rug filter, sized small and rotated fast so the run
// clears the guardrails (round trips of >= 0.01 SOL on >= 20 coins, max drawdown <= 50%) with
// margin, while keeping total exposure low enough that a bad stretch cannot breach the drawdown
// cap. A coin is bought only when its opening tape looks healthy: the creator has not sold,
// several distinct non-creator wallets are buying, sells are a small share of buys, the price
// has risen moderately from the create price (not flat, not parabolic), and recent net flow is
// positive. Exits are tight: take profit, stop loss, a trailing stop once in profit, a short
// time stop, and immediate exits on a creator sell or heavy recent selling. Guardrail pacing
// adds small probe round trips on liquid coins if the coin/fill count lags the pace needed to
// finish above 30 coins.

const LAMPORTS = 1_000_000_000n;
const BPS = 10_000n;
const FEE_BPS = 125n; // protocol 95 + creator 30

// ---- strategy parameters (SOL unless noted) ----
const P = {
  minAge: 6, // slots after create before a first buy
  maxAge: 100, // last slot for a first buy
  reentryMaxAge: 900, // re-entries allowed while the coin is younger than this
  minRealSol: 1.5, // real SOL reserve window at entry
  maxRealSol: 45,
  minBuyers: 5, // distinct non-creator buyers seen
  maxBuyers: 40,
  maxSellRatio: 0.12, // sold-by-others / bought
  minRunup: 0.12, // price vs create price
  maxRunup: 0.4,
  flowWindow: 15, // slots
  minFlowSol: 0.6, // net SOL in flow window
  minFlowBuyers: 4,
  lastTradeMaxAge: 8, // entry only while the tape is live
  stakeSol: 0.2,
  minBuySol: 0.02, // never send a buy below this (guardrail counts >= 0.01)
  buySlipBps: 900,
  tp: 0.18,
  sl: 0.07,
  trailArm: 0.07,
  trail: 0.055,
  maxHold: 90, // slots
  staleSlots: 45, // exit if no trade for this long
  exitFlowSol: 0.35, // exit if net flow over flowWindow < -this
  cooldown: 70, // slots after an exit before re-entry
  maxEntries: 1, // per coin
  maxExposureSol: 0.6, // total cost across open positions
  // guardrail pacing
  targetCoins: 42,
  targetFills: 110,
  paceSecs: 21_600,
  probeSol: 0.02,
  probeMinRealSol: 3,
  maxProbes: 2,
};

// ---- wire state ----
interface Curve {
  created: number | null;
  creator: string;
  vq0: bigint;
  vt0: bigint;
  vq: bigint;
  vt: bigint;
  rq: bigint;
  complete: boolean;
}
interface Tape {
  buyers: Set<string>;
  bought: bigint;
  soldOthers: bigint;
  devSold: boolean;
  lastTradeSlot: number;
  recent: { slot: number; buy: boolean; sol: bigint; user: string }[];
  entries: number;
  lastExit: number;
}
interface Held {
  opened: number;
  best: bigint; // best close value seen (lamports, net of fees)
  exiting: boolean;
  filled: boolean; // at least one buy of this position filled
}

let caps = { maxOpen: 5, orderBps: 100, maxOrders: 16 };
let txFee = 105_000n;
let cash = 0n;
let slotNow = -1;
let seqNow = -1;
let nextId = 1;
const positions = new Map<string, { tokens: bigint; cost: bigint }>();
const curves = new Map<string, Curve>();
const tapes = new Map<string, Tape>();
const held = new Map<string, Held>();
const probes = new Map<string, boolean>(); // mint -> sell sent
const pending = new Map<string, { side: string; mint: string; amount: bigint }>();
let myFills = 0;
const myCoins = new Set<string>();
let firstTime: number | null = null;
let lastTime: number | null = null;

const sol = (n: number): bigint => BigInt(Math.floor(n * 1e9));
const num = (b: bigint): number => Number(b) / 1e9;

function tapeOf(mint: string): Tape {
  let t = tapes.get(mint);
  if (!t) {
    t = { buyers: new Set(), bought: 0n, soldOthers: 0n, devSold: false, lastTradeSlot: -1, recent: [], entries: 0, lastExit: -1e12 };
    tapes.set(mint, t);
  }
  return t;
}

function sellValue(tokens: bigint, vq: bigint, vt: bigint): bigint {
  if (tokens <= 0n || vt <= 0n) return 0n;
  const q = (tokens * vq) / (vt + tokens);
  return q - (q * FEE_BPS + BPS - 1n) / BPS - txFee;
}

function maxBuy(mint: string): bigint {
  const c = curves.get(mint);
  if (!c || c.complete) return 0n;
  return (c.rq * BigInt(caps.orderBps)) / BPS;
}

function freeCash(): bigint {
  let f = cash;
  for (const p of pending.values()) {
    f -= txFee;
    if (p.side === 'buy') f -= p.amount;
  }
  return f;
}

function committedCount(): number {
  const s = new Set<string>(positions.keys());
  for (const p of pending.values()) if (p.side === 'buy') s.add(p.mint);
  return s.size;
}

function hasPending(mint: string, side?: string): boolean {
  for (const p of pending.values()) if (p.mint === mint && (side === undefined || p.side === side)) return true;
  return false;
}

function flow(t: Tape, now: number): { net: bigint; buyers: number } {
  const from = now - P.flowWindow;
  let drop = 0;
  while (drop < t.recent.length && t.recent[drop]!.slot <= from) drop++;
  if (drop > 0) t.recent.splice(0, drop);
  let net = 0n;
  const buyers = new Set<string>();
  for (const r of t.recent) {
    net += r.buy ? r.sol : -r.sol;
    if (r.buy) buyers.add(r.user);
  }
  return { net, buyers: buyers.size };
}

function entryOk(mint: string, now: number): boolean {
  const c = curves.get(mint);
  const t = tapes.get(mint);
  if (!c || !t || c.complete || c.created === null) return false;
  const age = now - c.created;
  if (t.entries === 0) {
    if (age < P.minAge || age > P.maxAge) return false;
  } else {
    if (age > P.reentryMaxAge || now - t.lastExit < P.cooldown) return false;
  }
  if (t.entries >= P.maxEntries) return false;
  if (t.devSold) return false;
  const rq = num(c.rq);
  if (rq < P.minRealSol || rq > P.maxRealSol) return false;
  if (t.buyers.size < P.minBuyers || t.buyers.size > P.maxBuyers) return false;
  if (t.bought > 0n && t.soldOthers * BPS > t.bought * BigInt(Math.floor(P.maxSellRatio * 10000))) return false;
  if (now - t.lastTradeSlot > P.lastTradeMaxAge) return false;
  // price run-up vs create price: (vq/vt) / (vq0/vt0)
  if (c.vq0 <= 0n || c.vt0 <= 0n || c.vt <= 0n) return false;
  const runupBps = (c.vq * c.vt0 * BPS) / (c.vt * c.vq0) - BPS;
  if (runupBps < BigInt(Math.floor(P.minRunup * 10000)) || runupBps > BigInt(Math.floor(P.maxRunup * 10000))) return false;
  const fl = flow(t, now);
  if (fl.net < sol(P.minFlowSol) || fl.buyers < P.minFlowBuyers) return false;
  return true;
}

type Order = Record<string, unknown>;

function decide(batch: any): Order[] {
  const now: number = batch.slot;
  slotNow = now;
  seqNow = batch.seq;
  // fills -> pending bookkeeping + guardrail counters
  for (const f of batch.fills ?? []) {
    pending.delete(f.client_id);
    if (f.status === 'filled' && !String(f.client_id).startsWith('_')) {
      myFills++;
      myCoins.add(f.mint);
      const h = held.get(f.mint);
      if (h && f.side === 'buy') h.filled = true;
    }
  }
  // account
  cash = BigInt(batch.account.cash_lamports);
  positions.clear();
  for (const p of batch.account.positions ?? []) {
    const tokens = BigInt(p.token_amount);
    if (tokens > 0n) positions.set(p.mint, { tokens, cost: BigInt(p.cost_lamports) });
  }
  // marks
  for (const m of batch.marks ?? []) {
    const c = curves.get(m.mint);
    if (c) {
      c.vq = BigInt(m.virtual_quote_reserves);
      c.vt = BigInt(m.virtual_token_reserves);
      c.rq = BigInt(m.real_quote_reserves);
    }
  }
  // events
  const traded = new Set<string>();
  for (const e of batch.events ?? []) {
    if (e.block_time !== null && e.block_time !== undefined) {
      if (firstTime === null) firstTime = e.block_time;
      if (lastTime === null || e.block_time > lastTime) lastTime = e.block_time;
    }
    if (e.event === 'CreateEvent') {
      curves.set(e.mint, {
        created: e.slot,
        creator: e.creator,
        vq0: BigInt(e.virtual_quote_reserves),
        vt0: BigInt(e.virtual_token_reserves),
        vq: BigInt(e.virtual_quote_reserves),
        vt: BigInt(e.virtual_token_reserves),
        rq: 0n,
        complete: false,
      });
      tapeOf(e.mint);
    } else if (e.event === 'TradeEvent') {
      let c = curves.get(e.mint);
      if (!c) {
        c = { created: null, creator: e.creator ?? '', vq0: 0n, vt0: 0n, vq: 0n, vt: 0n, rq: 0n, complete: false };
        curves.set(e.mint, c);
      }
      c.vq = BigInt(e.virtual_quote_reserves);
      c.vt = BigInt(e.virtual_token_reserves);
      c.rq = BigInt(e.real_quote_reserves);
      const t = tapeOf(e.mint);
      const amount = BigInt(e.sol_amount);
      t.lastTradeSlot = e.slot;
      t.recent.push({ slot: e.slot, buy: !!e.is_buy, sol: amount, user: e.user });
      if (e.is_buy) {
        t.bought += amount;
        if (e.user !== c.creator) t.buyers.add(e.user);
      } else if (e.user === c.creator) {
        t.devSold = true;
      } else {
        t.soldOthers += amount;
      }
      traded.add(e.mint);
    } else if (e.event === 'CompleteEvent') {
      const c = curves.get(e.mint);
      if (c) c.complete = true;
    }
  }

  const orders: Order[] = [];
  const room = (): boolean => orders.length < caps.maxOrders;
  const push = (o: Order): void => {
    o.client_id = `o${nextId++}`;
    orders.push(o);
    pending.set(o.client_id as string, {
      side: o.side as string,
      mint: o.mint as string,
      amount: BigInt((o.quote_lamports ?? o.token_amount ?? '0') as string),
    });
  };

  // clean held entries whose position vanished without a pending order
  for (const [mint, h] of [...held]) {
    if (!positions.has(mint) && !hasPending(mint)) {
      held.delete(mint);
      const t = tapeOf(mint);
      if (h.filled) t.lastExit = now;
      else if (t.entries > 0) t.entries--; // buy never landed: do not burn an entry slot
    }
  }

  // ---- exits ----
  for (const [mint, pos] of positions) {
    if (!room()) break;
    if (probes.has(mint)) continue;
    const c = curves.get(mint);
    if (!c || c.complete) continue;
    let h = held.get(mint);
    if (!h) {
      h = { opened: now, best: 0n, exiting: false, filled: true };
      held.set(mint, h);
    }
    const value = sellValue(pos.tokens, c.vq, c.vt);
    if (value > h.best) h.best = value;
    const cost = pos.cost;
    let exit = h.exiting;
    if (!exit && cost > 0n) {
      if (value * BPS >= cost * (BPS + BigInt(Math.floor(P.tp * 10000)))) exit = true;
      else if (value * BPS <= cost * (BPS - BigInt(Math.floor(P.sl * 10000)))) exit = true;
      else if (
        h.best * BPS >= cost * (BPS + BigInt(Math.floor(P.trailArm * 10000))) &&
        value * BPS <= h.best * (BPS - BigInt(Math.floor(P.trail * 10000)))
      )
        exit = true;
    }
    const t = tapeOf(mint);
    if (!exit && t.devSold) exit = true;
    if (!exit && now - h.opened >= P.maxHold) exit = true;
    if (!exit && t.lastTradeSlot >= 0 && now - t.lastTradeSlot >= P.staleSlots) exit = true;
    if (!exit && flow(t, now).net < -sol(P.exitFlowSol)) exit = true;
    if (!exit) continue;
    h.exiting = true;
    if (hasPending(mint, 'sell')) continue;
    push({ side: 'sell', mint, token_amount: pos.tokens.toString(), max_slippage_bps: 10_000 });
  }

  // ---- probe sells: close each probe as soon as its buy landed ----
  for (const [mint, selling] of [...probes]) {
    const pos = positions.get(mint);
    if (!pos) {
      if (!hasPending(mint)) probes.delete(mint);
      continue;
    }
    const c = curves.get(mint);
    if (!c || c.complete || hasPending(mint)) continue;
    if (!room()) break;
    push({ side: 'sell', mint, token_amount: pos.tokens.toString(), max_slippage_bps: 10_000 });
    if (!selling) probes.set(mint, true);
  }

  // ---- entries ----
  let free = freeCash();
  let slotsLeft = caps.maxOpen - committedCount();
  let exposure = 0n;
  for (const pos of positions.values()) exposure += pos.cost;
  for (const p of pending.values()) if (p.side === 'buy') exposure += p.amount;

  for (const mint of traded) {
    if (!room() || slotsLeft <= 0) break;
    if (held.has(mint) || probes.has(mint) || positions.has(mint) || hasPending(mint)) continue;
    if (!entryOk(mint, now)) continue;
    const cap = maxBuy(mint);
    let amount = sol(P.stakeSol);
    if (amount > cap) amount = cap;
    const expoRoom = sol(P.maxExposureSol) - exposure;
    if (amount > expoRoom) amount = expoRoom;
    if (amount > free - txFee) amount = free - txFee;
    if (amount < sol(P.minBuySol)) continue;
    push({ side: 'buy', mint, quote_lamports: amount.toString(), max_slippage_bps: P.buySlipBps });
    free -= amount + txFee;
    exposure += amount;
    slotsLeft--;
    held.set(mint, { opened: now, best: 0n, exiting: false, filled: false });
    tapeOf(mint).entries++;
  }

  // ---- guardrail pacing probes ----
  if (probes.size < P.maxProbes && slotsLeft > 0 && firstTime !== null && lastTime !== null) {
    const pace = Math.min(1, Math.max(0, (lastTime - firstTime) / P.paceSecs));
    const needCoins = myCoins.size < Math.ceil(P.targetCoins * pace);
    const needFills = myFills < Math.ceil(P.targetFills * pace);
    if (needCoins || needFills) {
      for (const mint of traded) {
        if (!room() || probes.size >= P.maxProbes || slotsLeft <= 0) break;
        if (held.has(mint) || probes.has(mint) || positions.has(mint) || hasPending(mint)) continue;
        if (needCoins && !needFills && myCoins.has(mint)) continue;
        const c = curves.get(mint);
        if (!c || c.complete) continue;
        if (num(c.rq) < P.probeMinRealSol) continue;
        const amount = sol(P.probeSol);
        if (amount > maxBuy(mint)) continue;
        if (exposure + amount > sol(P.maxExposureSol)) continue;
        if (free < amount + 2n * txFee) break;
        push({ side: 'buy', mint, quote_lamports: amount.toString(), max_slippage_bps: P.buySlipBps });
        probes.set(mint, false);
        free -= amount + txFee;
        exposure += amount;
        slotsLeft--;
      }
    }
  }

  return orders;
}

// ---- line loop (stdin JSON lines -> stdout replies) ----
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk: string) => {
  buf += chunk;
  let idx: number;
  while ((idx = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.type === 'hello') {
      caps = {
        maxOpen: msg.caps.max_open_positions,
        orderBps: msg.caps.max_order_bps_of_real_reserve,
        maxOrders: msg.caps.max_orders_per_batch,
      };
      txFee = BigInt(msg.fees.base_fee_lamports) + BigInt(msg.fees.priority_fee_lamports);
      cash = BigInt(msg.capital.lamports);
    } else if (msg.type === 'batch') {
      const orders = decide(msg);
      process.stdout.write(JSON.stringify({ type: 'reply', seq: msg.seq, orders }) + '\n');
    } else if (msg.type === 'done') {
      process.exit(0);
    }
  }
});
