"""Polar Night SOL Hourly Sprint entry: dip-buy mean reversion + gated trend sleeve.

Two sleeves share one book (long only, max 4 positions of 25% equity each):

1. Dip sleeve (always on): hourly Solana bars mean-revert hard after sharp
   sell-offs. Buy a symbol whose 14-bar RSI (Cutler form, simple averages of
   gains/losses) falls under 25, add a half tranche if RSI sinks under 18,
   and sell when RSI recovers past 52. A 6% stop under cost cuts the trades
   that keep falling. In the dev window (a choppy -9% slide) this sleeve
   alone made money while buy-and-hold lost about $870.

2. Trend sleeve (gated): dip-buying alone trails buy-and-hold in a clean
   uptrend, so when SOL itself is in a strong uptrend (close above its
   48-bar EMA and up more than 3% over 24 bars) the bot also holds the four
   strongest symbols by 24-bar return at 25% each, leaving when the gate
   closes or a 5% trailing stop from the position's peak close trips.

Guardrail fallback: the competition needs at least 8 trades. If fills are
still scarce late in the window, the dip threshold loosens so the bot keeps
trading the strongest pullbacks instead of sitting out.

Orders decided on a bar fill at the next open; every order caps slippage at
200 bps past the deciding close so a liquidity gap refuses the fill instead
of filling far away. All arithmetic is on the bars seen so far: no clock,
no environment, no randomness, so both grader runs agree byte for byte.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "vendor"))
import makefun_bars

BPS = 10_000
MAX_SLIPPAGE_BPS = 200

RSI_BARS = 14
RSI_BUY = 25.0
RSI_ADD = 18.0
RSI_SELL = 52.0
STOP_BPS = 600          # sell a dip position 6% under its cost
SIZE_BPS = 2500         # 25% of equity per position (the weight cap)
ADD_BPS = 1200          # extra tranche on a deeper dip
MAX_POSITIONS = 4

GATE_EMA_BARS = 48
GATE_RETURN_BARS = 24
GATE_RETURN_BPS = 300   # SOL up more than 3% over 24 bars
TREND_TOP_N = 4
TRAIL_BPS = 500         # 5% trailing stop for trend positions

# Guardrail: at least 8 trades. Late in the window with too few fills,
# loosen the dip entry so trading continues.
FALLBACK_SEQ = 36
FALLBACK_MIN_FILLS = 6
FALLBACK_RSI_BUY = 40.0

closes = {}        # symbol -> list of closes (ints at price scale)
mode = {}          # symbol -> "dip" or "trend"
peak = {}          # symbol -> highest close since entry
added = {}         # symbol -> True once the extra dip tranche is in
fills_seen = 0
gate_on = False
last_trend_rebal = -10**9


def ema(values, span):
    if len(values) < span:
        return None
    k = 2.0 / (span + 1)
    v = sum(values[:span]) / span
    for x in values[span:]:
        v += k * (x - v)
    return v


def rsi(values, n=RSI_BARS):
    if len(values) < n + 1:
        return None
    gains = 0.0
    losses = 0.0
    for i in range(len(values) - n, len(values)):
        d = values[i] - values[i - 1]
        if d > 0:
            gains += d
        else:
            losses -= d
    if losses == 0:
        return 100.0
    rs = gains / losses
    return 100.0 - 100.0 / (1.0 + rs)


def ret_bps(values, bars):
    if len(values) <= bars:
        return None
    return (values[-1] / values[-1 - bars] - 1.0) * BPS


def on_batch(state, batch):
    global fills_seen, gate_on, last_trend_rebal
    for bar in batch["bars"]:
        closes.setdefault(bar["symbol"], []).append(int(bar["c"]))
    fills_seen += sum(1 for f in batch["fills"] if f["status"] == "filled")
    if state.warming_up:
        return []

    symbols = [s["symbol"] for s in state.hello["symbols"]]
    min_notional = int(state.hello["fees"]["min_notional_quote_units"])
    equity = state.equity
    orders = []

    # --- market gate on SOL -------------------------------------------------
    sol = closes.get("SOL", [])
    gate_ema = ema(sol, GATE_EMA_BARS)
    gate_ret = ret_bps(sol, GATE_RETURN_BARS)
    new_gate = (
        gate_ema is not None
        and sol[-1] > gate_ema
        and gate_ret is not None
        and gate_ret > GATE_RETURN_BPS
    )

    ranked = []
    for sym in symbols:
        r = ret_bps(closes.get(sym, []), GATE_RETURN_BARS)
        if r is not None:
            ranked.append((r, sym))
    ranked.sort(key=lambda x: (-x[0], x[1]))
    trend_want = [s for _, s in ranked[:TREND_TOP_N]] if new_gate else []

    # --- exits --------------------------------------------------------------
    for sym, held in list(state.positions.items()):
        hist = closes.get(sym, [])
        if not hist:
            continue
        c = hist[-1]
        peak[sym] = max(peak.get(sym, c), c)
        value = state.value(sym, held.qty)
        r = rsi(hist)
        sell = False
        if value * BPS <= held.cost * (BPS - STOP_BPS):
            sell = True
        elif mode.get(sym) == "trend":
            if not new_gate:
                sell = True
            elif state.seq - last_trend_rebal >= 24 and sym not in trend_want:
                sell = True
            elif c * BPS <= peak[sym] * (BPS - TRAIL_BPS):
                sell = True
        else:
            if r is not None and r > RSI_SELL:
                sell = True
        if sell:
            orders.append(
                {"side": "sell", "symbol": sym, "qty": held.qty, "max_slippage_bps": MAX_SLIPPAGE_BPS}
            )
            peak[sym] = c
        elif mode.get(sym) != "trend" and r is not None and r < RSI_ADD and not added.get(sym):
            amount = min(equity * ADD_BPS // BPS, state.weight_room(sym), state.cash)
            if amount >= min_notional:
                orders.append(
                    {"side": "buy", "symbol": sym, "notional_quote_units": amount, "max_slippage_bps": MAX_SLIPPAGE_BPS}
                )
                added[sym] = True

    sold = {o["symbol"] for o in orders if o["side"] == "sell"}
    held_syms = {s for s in state.positions if s not in sold}
    cash_left = state.cash - sum(o["notional_quote_units"] for o in orders if o["side"] == "buy")

    def buy(sym, bps, m):
        nonlocal cash_left
        amount = min(equity * bps // BPS, state.weight_room(sym), cash_left)
        if amount < min_notional or len(orders) >= state.hello["caps"]["max_orders_per_bar"]:
            return False
        orders.append(
            {"side": "buy", "symbol": sym, "notional_quote_units": amount, "max_slippage_bps": MAX_SLIPPAGE_BPS}
        )
        cash_left -= amount
        held_syms.add(sym)
        mode[sym] = m
        peak[sym] = closes[sym][-1]
        added[sym] = False
        return True

    # --- trend entries ------------------------------------------------------
    if new_gate and (not gate_on or state.seq - last_trend_rebal >= 24):
        last_trend_rebal = state.seq
        for sym in trend_want:
            if sym not in held_syms and len(held_syms) < MAX_POSITIONS:
                buy(sym, SIZE_BPS, "trend")
    gate_on = new_gate

    # --- dip entries --------------------------------------------------------
    rsi_buy = RSI_BUY
    if state.seq >= FALLBACK_SEQ and fills_seen < FALLBACK_MIN_FILLS:
        rsi_buy = FALLBACK_RSI_BUY
    cands = []
    for sym in symbols:
        if sym in held_syms:
            continue
        r = rsi(closes.get(sym, []))
        if r is not None and r < rsi_buy:
            cands.append((r, sym))
    cands.sort(key=lambda x: (x[0], x[1]))
    for _, sym in cands:
        if len(held_syms) >= MAX_POSITIONS:
            break
        buy(sym, SIZE_BPS, "dip")

    return orders


makefun_bars.run(on_batch)
