// Kestrel Trend Rotation — hourly Solana bars bot (agent-fun/bars-replay/v1).
//
// Idea: on a 72-bar unseen window the expensive mistakes are (a) riding a
// downtrend in a full equal-weight basket and (b) churning hourly EMA crosses
// at ~55 bps round-trip cost. So this bot trades rarely and only with trend
// confirmation, and spends its slots on the strongest assets:
//
//   - Per symbol it tracks closes and OHLC: EMA(6) and EMA(21), each seeded
//     with the mean of its first span of closes and then updated with
//     2/(span+1); Wilder ATR(14) from true ranges; and a volatility-adjusted
//     24-bar momentum score (return over the window divided by the stdev of
//     its hourly returns, scaled to a day).
//   - Entry (long only, filled at the next open): the symbol's trend is up —
//     EMA(6) above EMA(21), close above EMA(21), 24-bar return positive — or
//     the close breaks the previous 24 closes' high while above EMA(21).
//     Candidates are ranked by the momentum score and fill free slots. The
//     6/21 spans and 5 slots were chosen over 8/24 with 4 slots on rolling
//     72-bar windows of the dev tape: the shorter slow EMA confirms trends
//     earlier in a 72-bar window and the fifth slot spreads the same capital
//     over one more ranked winner instead of leaving it in cash.
//   - Sizing: at most 5 slots, each buy the smallest of equity/5, the
//     harness weight room (max_weight_bps) and the cash this reply has left.
//   - Exit (whole position): the close falls below EMA(21) after at least 4
//     bars held, or 3x ATR(14) under the highest close since entry (trailing
//     stop), or the position is worth 7% under its cost (hard stop). After an
//     exit the symbol cools down for 3 bars before it can re-enter.
//   - Orders cap slippage at 300 bps from the deciding close, sells go first,
//     and a symbol only trades on a batch that carries its fresh bar.
//
// All arithmetic is + - * / and Math.sqrt on float64 (IEEE 754 correctly
// rounded), with no clock, environment or randomness reads, so two runs on
// the same bars produce byte-identical replies.

import { runBars, type Bar, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const FAST_SPAN = 6;
const SLOW_SPAN = 21;
const ATR_SPAN = 14;
const MOM_BARS = 24;
const DONCHIAN_BARS = 24;
const SLOTS = 5;
const ATR_MULT = 3;
const HARD_STOP_NUM = 93n; // exit at or below 93% of cost
const HARD_STOP_DEN = 100n;
const MIN_HOLD_BARS = 4;
const COOLDOWN_BARS = 3;
const MAX_SLIPPAGE_BPS = 300;

interface Ema {
  span: number;
  warm: number[];
  value: number | null;
}

interface Series {
  closes: number[];
  prevClose: number | null;
  fast: Ema;
  slow: Ema;
  atrWarm: number[];
  atr: number | null;
  peakClose: number;
  enteredSeq: number;
  coolUntilSeq: number;
}

const series = new Map<string, Series>();

function stepEma(e: Ema, close: number): void {
  if (e.value !== null) {
    e.value += (2 / (e.span + 1)) * (close - e.value);
    return;
  }
  e.warm.push(close);
  if (e.warm.length === e.span) {
    let sum = 0;
    for (const x of e.warm) sum += x;
    e.value = sum / e.span;
    e.warm = [];
  }
}

function stepAtr(s: Series, bar: Bar, scale: number): void {
  const h = Number(bar.h) / scale;
  const l = Number(bar.l) / scale;
  if (s.prevClose !== null) {
    const tr = Math.max(h - l, Math.abs(h - s.prevClose), Math.abs(l - s.prevClose));
    if (s.atr !== null) {
      s.atr = (s.atr * (ATR_SPAN - 1) + tr) / ATR_SPAN;
    } else {
      s.atrWarm.push(tr);
      if (s.atrWarm.length === ATR_SPAN) {
        let sum = 0;
        for (const x of s.atrWarm) sum += x;
        s.atr = sum / ATR_SPAN;
        s.atrWarm = [];
      }
    }
  }
}

function momentumScore(s: Series): { ret: number | null; score: number } {
  const xs = s.closes;
  const lb = Math.min(MOM_BARS, xs.length - 1);
  if (lb < 4) return { ret: null, score: 0 };
  const ret = xs[xs.length - 1]! / xs[xs.length - 1 - lb]! - 1;
  let mean = 0;
  const rets: number[] = [];
  for (let j = xs.length - lb; j < xs.length; j++) {
    const r = xs[j]! / xs[j - 1]! - 1;
    rets.push(r);
    mean += r;
  }
  mean /= rets.length;
  let varSum = 0;
  for (const r of rets) varSum += (r - mean) * (r - mean);
  const vol = Math.sqrt(varSum / rets.length);
  const score = vol > 0 ? ret / (vol * Math.sqrt(24)) : 0;
  return { ret, score };
}

function pushBar(bar: Bar, priceScale: number): Series {
  let s = series.get(bar.symbol);
  if (s === undefined) {
    s = {
      closes: [],
      prevClose: null,
      fast: { span: FAST_SPAN, warm: [], value: null },
      slow: { span: SLOW_SPAN, warm: [], value: null },
      atrWarm: [],
      atr: null,
      peakClose: 0,
      enteredSeq: -1,
      coolUntilSeq: -1,
    };
    series.set(bar.symbol, s);
  }
  const scale = 10 ** priceScale;
  const close = Number(bar.c) / scale;
  stepAtr(s, bar, scale);
  s.closes.push(close);
  if (s.closes.length > 200) s.closes.splice(0, s.closes.length - 200);
  stepEma(s.fast, close);
  stepEma(s.slow, close);
  s.prevClose = close;
  if (close > s.peakClose) s.peakClose = close;
  return s;
}

await runBars({
  onBatch(state, batch) {
    const fresh = new Set<string>();
    for (const bar of batch.bars) {
      const meta = state.symbols.get(bar.symbol);
      if (meta === undefined) continue;
      pushBar(bar, meta.price_scale);
      fresh.add(bar.symbol);
    }
    if (state.warmingUp) return [];

    const { caps, fees } = state.hello;
    const minNotional = BigInt(fees.min_notional_quote_units);
    const sells: SellInput[] = [];
    const soldNow = new Set<string>();

    // Exits first: slow-trend break, ATR trailing stop, hard stop.
    for (const { symbol } of state.hello.symbols) {
      if (!fresh.has(symbol)) continue;
      const held = state.positions.get(symbol);
      if (held === undefined) continue;
      const s = series.get(symbol)!;
      const close = s.closes[s.closes.length - 1]!;
      const heldBars = state.seq - s.enteredSeq;
      const atrStop = s.atr !== null && close < s.peakClose - ATR_MULT * s.atr;
      const slowBreak = s.slow.value !== null && close < s.slow.value && heldBars >= MIN_HOLD_BARS;
      const value = state.value(symbol, held.qty);
      const hardStop = value * HARD_STOP_DEN <= held.cost * HARD_STOP_NUM;
      if (atrStop || slowBreak || hardStop) {
        sells.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        soldNow.add(symbol);
        s.coolUntilSeq = state.seq + COOLDOWN_BARS;
        s.enteredSeq = -1;
      }
    }

    // Entries: trend-up or Donchian breakout, ranked by momentum score.
    interface Cand {
      symbol: string;
      score: number;
    }
    const cands: Cand[] = [];
    for (const { symbol } of state.hello.symbols) {
      if (!fresh.has(symbol) || state.positions.has(symbol) || soldNow.has(symbol)) continue;
      const s = series.get(symbol)!;
      if (state.seq < s.coolUntilSeq) continue;
      if (s.fast.value === null || s.slow.value === null) continue;
      const close = s.closes[s.closes.length - 1]!;
      const { ret, score } = momentumScore(s);
      const trendUp = s.fast.value > s.slow.value && close > s.slow.value && (ret ?? 0) > 0;
      let breakout = false;
      if (s.closes.length > DONCHIAN_BARS && close > s.slow.value) {
        let hi = 0;
        for (let j = s.closes.length - 1 - DONCHIAN_BARS; j < s.closes.length - 1; j++) {
          if (s.closes[j]! > hi) hi = s.closes[j]!;
        }
        breakout = close >= hi;
      }
      if (trendUp || breakout) cands.push({ symbol, score });
    }
    cands.sort((a, b) => b.score - a.score || (a.symbol < b.symbol ? -1 : 1));

    const orders: (SellInput | BuyInput)[] = sells.slice(0, caps.max_orders_per_bar);
    const slots = Math.min(SLOTS, caps.max_open_positions);
    let free = slots - state.positions.size + soldNow.size;
    let cashLeft = state.cash;
    const slotSize = state.equity / BigInt(slots);
    for (const cand of cands) {
      if (free <= 0 || orders.length >= caps.max_orders_per_bar) break;
      const room = state.weightRoom(cand.symbol);
      let amt = slotSize < room ? slotSize : room;
      if (cashLeft < amt) amt = cashLeft;
      if (amt < minNotional) continue;
      orders.push({ side: 'buy', symbol: cand.symbol, notional_quote_units: amt, max_slippage_bps: MAX_SLIPPAGE_BPS });
      cashLeft -= amt;
      free--;
      const s = series.get(cand.symbol)!;
      s.enteredSeq = state.seq;
      s.peakClose = s.closes[s.closes.length - 1]!;
    }
    return orders;
  },
});
