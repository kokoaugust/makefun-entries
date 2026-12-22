"""Kestrel Dip-Tide -- hourly Solana paper bot (Dec 22 window).

Trend-filtered dip buying with a concentrated core.

Speaks agent-fun/bars-replay/v1 directly (Python stdlib only).
Deterministic: pure functions of bars/account from the harness;
no clock, environment, network, or randomness, so both grading
runs emit byte-identical orders. Long only, no leverage.

Design for the 72-hour forward window, ranked by net PnL against
an equal-weight buy-and-hold baseline, guardrails >=8 trades and
max drawdown <=25%:

  * Cold start parks a small 2%-of-equity probe in every priced
    symbol so the book participates while indicators warm up
    (skipped when a warm-up supplies history).
  * Every 6 hours from bar 6 it ranks symbols on 3h/9h/18h
    momentum, then adjusts: a bonus for a stretched-down close
    (negative Bollinger-style z-score / low RSI) only when the
    18h trend is still intact -- buying dips inside an uptrend,
    never catching a falling knife -- and a penalty for realised
    volatility and for closes stretched far above the 18h EMA.
    Qualifiers sit above the 18h EMA (or within 1% of it on a
    deep dip) with a non-negative 18h return. Fresh entries are
    refused after a >6% one-hour spike or >9% above the 18h EMA.
  * Only the top 3 qualify for size, weighted by score tilted
    with sqrt inverse-volatility, capped at 24% of equity each
    (under the 25% harness cap) and trimmed so estimated pool
    price impact stays near <=45 bps.
  * Deployment follows the tide: the share of symbols above
    their 18h EMA plus the median 9h return set total exposure
    between 0% and 92%. Broad strength is nearly fully invested
    (that is what beats buy-and-hold in a rising window); a weak
    tide holds mostly cash (that is what beats it in a falling
    one). A median 4h return under -3% liquidates at once.
  * Hourly exits: -4% hard stop vs cost, 5.5% trailing exit once
    the peak gain reached +3%, a half trim at +9%, and a
    trend-break exit (6h EMA under 18h EMA with negative 4h
    return, after a 4-bar minimum hold).
  * A drawdown brake scales deployment down as equity falls
    below starting capital, protecting the 25% guardrail.
  * Sells never fund buys in the same reply: a rebalance that
    sells defers its buys to the next batch. A late guardrail
    nudge makes small trades if fills are still under 8.
"""

import json
import sys

BPS = 10000
PROBE_BPS = 200            # 2% of equity per symbol at cold start
FIRST_REBALANCE = 6
REBALANCE_EVERY = 6
TOP_N = 3
MAX_WEIGHT_BPS = 2400      # own cap, under harness 2500
MAX_IMPACT_BPS = 45
MIN_SCORE = 0.004
HARD_STOP = 0.96           # -4% vs cost
TRAIL_ARM = 1.03           # trail arms at +3% peak gain
TRAIL_GAP = 0.945          # exit 5.5% under peak close
TRIM_AT = 1.09             # trim half at +9%
MIN_HOLD = 4
MIN_TRADES = 8
CRASH_MED4 = -0.03
CHASE_1H = 0.06
EXTENSION_MAX = 0.09


class Trader:
    def __init__(self, hello):
        self.symbols = [s["symbol"] for s in hello["symbols"]]
        self.meta = {s["symbol"]: s for s in hello["symbols"]}
        self.quote_scale = int(hello["capital"]["quote_scale"])
        self.start_capital = int(hello["capital"]["quote_units"])
        self.warmup = int(hello.get("warmup_bars", 0))
        self.caps = hello["caps"]
        self.min_notional = int(hello["fees"]["min_notional_quote_units"])
        self.closes = {s: [] for s in self.symbols}
        self.latest = {}       # symbol -> (close_int, c_depth list)
        self.peak = {}         # symbol -> peak close float while held
        self.held_since = {}
        self.trimmed = set()
        self.cash = self.start_capital
        self.equity = self.start_capital
        self.positions = {}    # symbol -> (qty, cost)
        self.seq = -1
        self.started = False
        self.pending = None
        self.filled = 0
        self._cid = 0

    # ----- order helpers -----
    def cid(self):
        self._cid += 1
        return "d%d" % self._cid

    def value(self, symbol, qty):
        meta = self.meta[symbol]
        spot = self.latest.get(symbol)
        if spot is None or qty <= 0:
            return 0
        return (qty * spot[0] * 10 ** self.quote_scale
                // 10 ** (int(meta["qty_scale"]) + int(meta["price_scale"])))

    def impact_bps(self, symbol, amount):
        spot = self.latest.get(symbol)
        if spot is None or amount <= 0:
            return 0
        raw = amount * 10 ** 6 // 10 ** self.quote_scale
        inv = sum(1.0 / d for d in spot[1] if d > 0)
        return int(raw * inv * BPS)

    def slippage(self, symbol, amount, is_sell):
        return min(800, (280 if is_sell else 200) + self.impact_bps(symbol, amount))

    def buy(self, symbol, notional):
        return {"side": "buy", "client_id": self.cid(), "symbol": symbol,
                "notional_quote_units": str(int(notional)),
                "max_slippage_bps": self.slippage(symbol, notional, False)}

    def sell(self, symbol, qty):
        return {"side": "sell", "client_id": self.cid(), "symbol": symbol,
                "qty": str(int(qty)),
                "max_slippage_bps": self.slippage(symbol, self.value(symbol, qty), True)}

    def impact_capped(self, symbol, amount):
        spot = self.latest.get(symbol)
        if spot is None or amount <= 0:
            return amount
        inv = sum(1.0 / d for d in spot[1] if d > 0)
        if inv <= 0:
            return amount
        cap = int((MAX_IMPACT_BPS / BPS) / inv * 10 ** self.quote_scale / 10 ** 6)
        return min(amount, cap) if cap > 0 else amount

    def weight_cap(self):
        return MAX_WEIGHT_BPS * self.equity // BPS

    # ----- indicators (past bars only; no lookahead) -----
    def ret(self, symbol, back):
        h = self.closes[symbol]
        if len(h) <= back or h[-1 - back] <= 0:
            return None
        return h[-1] / h[-1 - back] - 1.0

    def ema(self, symbol, span):
        h = self.closes[symbol]
        if len(h) < span:
            return None
        v = sum(h[:span]) / span
        k = 2.0 / (span + 1)
        for x in h[span:]:
            v += k * (x - v)
        return v

    def vol(self, symbol, window=9):
        h = self.closes[symbol]
        rs = [h[i] / h[i - 1] - 1.0 for i in range(max(1, len(h) - window), len(h))
              if h[i - 1] > 0]
        if len(rs) < 4:
            return 0.012
        m = sum(rs) / len(rs)
        return max(0.002, (sum((r - m) ** 2 for r in rs) / len(rs)) ** 0.5)

    def rsi(self, symbol, period=10):
        h = self.closes[symbol]
        if len(h) <= period:
            return 50.0
        gains = losses = 0.0
        for i in range(len(h) - period, len(h)):
            d = h[i] - h[i - 1]
            if d > 0:
                gains += d
            else:
                losses -= d
        if losses <= 0:
            return 100.0
        rs = (gains / period) / (losses / period)
        return 100.0 - 100.0 / (1.0 + rs)

    def zscore(self, symbol, window=18):
        """Close vs its recent mean, in recent standard deviations."""
        h = self.closes[symbol][-window:]
        if len(h) < 8:
            return 0.0
        m = sum(h) / len(h)
        sd = (sum((x - m) ** 2 for x in h) / len(h)) ** 0.5
        if sd <= 0:
            return 0.0
        return (h[-1] - m) / sd

    def score(self, symbol):
        parts = []
        for back, w in ((3, 0.30), (9, 0.40), (18, 0.30)):
            r = self.ret(symbol, back)
            if r is not None:
                parts.append((r, w))
        if not parts:
            return None
        tw = sum(w for _, w in parts)
        mom = sum(r * w for r, w in parts) / tw
        r18 = self.ret(symbol, 18)
        dip = 0.0
        if r18 is not None and r18 > 0:
            # Dip bonus only inside an intact uptrend, capped so a
            # merely-oversold name cannot outrank real momentum.
            dip = min(0.018, max(0.0, -self.zscore(symbol)) * 0.008)
            if self.rsi(symbol) < 38:
                dip += 0.006
        slow, h = self.ema(symbol, 18), self.closes[symbol]
        stretch = 0.0
        if slow is not None and h and slow > 0:
            stretch = max(0.0, h[-1] / slow - 1.0 - 0.04) * 0.25
        return mom + dip - 0.60 * self.vol(symbol) - stretch

    def qualifies(self, symbol):
        s = self.score(symbol)
        if s is None or s <= MIN_SCORE:
            return False
        slow = self.ema(symbol, 18)
        r18 = self.ret(symbol, 18)
        h = self.closes[symbol]
        if slow is None or r18 is None or not h:
            return False
        if r18 < 0:
            return False
        # Above the slow EMA, or a deep dip within 1% under it.
        if h[-1] < slow * 0.99:
            return False
        if h[-1] < slow and self.zscore(symbol) > -1.2:
            return False
        if self.rsi(symbol) > 76 and s < 0.05:
            return False
        return True

    def median_ret(self, back):
        vals = sorted(r for s in self.symbols if s in self.latest
                      for r in [self.ret(s, back)] if r is not None)
        if not vals:
            return None
        mid = len(vals) // 2
        # True median: average the two middle values on even counts
        # instead of biasing tide/crash signals to the upper middle.
        if len(vals) % 2 == 0:
            return (vals[mid - 1] + vals[mid]) / 2.0
        return vals[mid]

    def tide(self):
        """Share of priced symbols above their 18h EMA (0..1)."""
        n = tot = 0
        for s in self.symbols:
            if s not in self.latest:
                continue
            slow, h = self.ema(s, 18), self.closes[s]
            if slow is not None and h:
                tot += 1
                if h[-1] > slow:
                    n += 1
        return n / tot if tot else 0.0

    # ----- sizing -----
    def deploy_fraction(self):
        t = self.tide()
        if t >= 0.85:
            frac = 0.92
        elif t >= 0.65:
            frac = 0.78
        elif t >= 0.45:
            frac = 0.58
        elif t >= 0.28:
            frac = 0.36
        elif t > 0:
            frac = 0.18
        else:
            frac = 0.0
        med9 = self.median_ret(9)
        if med9 is not None:
            if med9 < -0.035:
                frac = min(frac, 0.08)
            elif med9 > 0.025:
                frac = max(frac, 0.75)
            elif med9 > 0.0:
                frac = max(frac, 0.45)
        if self.start_capital > 0:
            dd = 1.0 - self.equity / self.start_capital
            if dd >= 0.10:
                frac *= 0.20
            elif dd >= 0.06:
                frac *= 0.45
            elif dd >= 0.03:
                frac *= 0.70
        return frac

    def target_weights(self):
        deploy = self.deploy_fraction()
        if deploy <= 0:
            # Young indicators + rising tape: keep the probe book.
            med9 = self.median_ret(9)
            if self.positions and med9 is not None and med9 > 0.01 and self.seq < 18:
                capf = MAX_WEIGHT_BPS / BPS
                return {s: min(self.value(s, self.positions[s][0]) / self.equity, capf)
                        for s in self.symbols if s in self.positions}
            return {}
        ranked = sorted((s for s in self.symbols if s in self.latest and self.qualifies(s)),
                        key=lambda s: (-self.score(s), s))
        chosen = []
        for s in ranked:
            if len(chosen) >= TOP_N:
                break
            if s not in self.positions:
                r1 = self.ret(s, 1)
                slow, h = self.ema(s, 18), self.closes[s]
                if r1 is not None and r1 > CHASE_1H:
                    continue
                if slow is not None and h and h[-1] > slow * (1.0 + EXTENSION_MAX):
                    continue
            chosen.append(s)
        # Hysteresis: a held qualifier just outside the top set stays.
        for s in ranked[TOP_N:TOP_N + 2]:
            if s in self.positions and len(chosen) < TOP_N + 1:
                chosen.append(s)
        if not chosen:
            return {}
        tilt = {s: max(0.005, self.score(s)) ** 0.5 / self.vol(s) ** 0.5
                for s in chosen}
        tot = sum(tilt.values())
        capf = MAX_WEIGHT_BPS / BPS
        return {s: min(deploy * tilt[s] / tot, capf) for s in chosen}

    # ----- exits -----
    def exit_orders(self):
        orders, exited = [], set()
        med4 = self.median_ret(4)
        crash = med4 is not None and med4 < CRASH_MED4
        for s in self.symbols:
            held = self.positions.get(s)
            if held is None:
                continue
            qty, cost = held
            h = self.closes[s]
            if not h or cost <= 0:
                continue
            close = h[-1]
            self.peak[s] = max(self.peak.get(s, close), close)
            gain = self.value(s, qty) / cost
            age = self.seq - self.held_since.get(s, self.seq)
            full = crash or gain <= HARD_STOP
            if not full and gain >= TRAIL_ARM and close <= self.peak[s] * TRAIL_GAP:
                full = True
            if not full and age >= MIN_HOLD:
                fast, slow, r4 = self.ema(s, 6), self.ema(s, 18), self.ret(s, 4)
                if (fast is not None and slow is not None and r4 is not None
                        and fast < slow and r4 < 0 and close < slow):
                    full = True
            if full:
                orders.append(self.sell(s, qty))
                exited.add(s)
            elif gain >= TRIM_AT and s not in self.trimmed:
                half = qty // 2
                if half > 0 and self.value(s, half) >= self.min_notional:
                    orders.append(self.sell(s, half))
                    self.trimmed.add(s)
        return orders, exited

    # ----- moving to target -----
    def apply_target(self, weights, already_sold):
        orders, sold = [], already_sold
        for s in self.symbols:
            held = self.positions.get(s)
            if held is None:
                continue
            qty = held[0]
            if s not in weights:
                orders.append(self.sell(s, qty))
                sold = True
            else:
                target = int(weights[s] * self.equity)
                val = self.value(s, qty)
                if val > target + self.equity * 6 // 100 and val > 0:
                    excess = qty * (val - target) // val
                    if excess > 0 and self.value(s, excess) >= self.min_notional:
                        orders.append(self.sell(s, excess))
                        sold = True
        if sold:
            return orders, weights
        cash, cap = self.cash, self.weight_cap()
        open_count = len(self.positions)
        for s in sorted(weights, key=lambda x: (-weights[x], x)):
            if s not in self.latest:
                continue
            target = int(weights[s] * self.equity)
            val = self.value(s, self.positions[s][0]) if s in self.positions else 0
            if s not in self.positions:
                target = int(target * 0.85)   # scale fresh entries in
            room = self.impact_capped(s, min(target - val, cap - val, cash))
            if room < self.min_notional:
                continue
            if s not in self.positions and open_count >= int(self.caps["max_open_positions"]):
                continue
            orders.append(self.buy(s, room))
            cash -= room
            if s not in self.positions:
                open_count += 1
        return orders, None

    def probe_basket(self):
        orders, cash, cap = [], self.cash, self.weight_cap()
        for s in self.symbols:
            if s not in self.latest:
                continue
            amt = self.impact_capped(s, min(self.equity * PROBE_BPS // BPS, cap, cash))
            if amt < self.min_notional:
                continue
            orders.append(self.buy(s, amt))
            cash -= amt
        return orders

    def guardrail_fix(self):
        if self.filled >= MIN_TRADES:
            return []
        if self.seq >= 48:
            cands = [s for s in self.symbols if s in self.latest and s not in self.positions]
            if cands:
                best = max(cands, key=lambda s: ((self.score(s) or -9), s))
                amt = min(self.min_notional * 2, self.cash, self.weight_cap())
                amt = self.impact_capped(best, amt)
                if amt >= self.min_notional:
                    return [self.buy(best, amt)]
        if self.seq >= 60 and self.positions:
            s = min(self.positions, key=lambda x: (self.value(x, self.positions[x][0]), x))
            return [self.sell(s, self.positions[s][0])]
        return []

    # ----- per batch -----
    def on_batch(self, batch):
        self.seq = int(batch["seq"])
        for bar in batch.get("bars", []):
            s = bar["symbol"]
            close_int = int(bar["c"])
            self.latest[s] = (close_int, [int(d) for d in bar["c_depth"]])
            self.closes[s].append(float(close_int))
        account = batch["account"]
        self.cash = int(account["cash_quote_units"])
        self.equity = int(account["equity_quote_units"])
        new_pos = {p["symbol"]: (int(p["qty"]), int(p["cost_quote_units"]))
                   for p in account["positions"]}
        for s in new_pos:
            if s not in self.positions:
                self.held_since[s] = self.seq
                self.trimmed.discard(s)
                self.peak.pop(s, None)
        for s in list(self.held_since):
            if s not in new_pos:
                del self.held_since[s]
                self.peak.pop(s, None)
                self.trimmed.discard(s)
        self.positions = new_pos
        self.filled += sum(1 for f in batch.get("fills", []) if f.get("status") == "filled")

        if self.warmup and self.seq < self.warmup:
            return []
        max_orders = int(self.caps["max_orders_per_bar"])

        if not self.started:
            self.started = True
            if self.warmup:
                orders, deferred = self.apply_target(self.target_weights(), False)
                self.pending = deferred
                return orders[:max_orders]
            return self.probe_basket()[:max_orders]

        if self.pending is not None:
            weights, self.pending = self.pending, None
            orders, _ = self.apply_target(weights, False)
            return orders[:max_orders]

        exits, exited = self.exit_orders()
        if self.seq >= FIRST_REBALANCE and (self.seq - FIRST_REBALANCE) % REBALANCE_EVERY == 0:
            weights = self.target_weights()
            for s in exited:
                weights.pop(s, None)
            orders, deferred = self.apply_target(weights, bool(exits))
            if deferred is not None:
                self.pending = deferred
            return (exits + orders)[:max_orders]
        if exits:
            return exits[:max_orders]
        return self.guardrail_fix()[:max_orders]


def main():
    trader = None
    out = sys.stdout
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        msg = json.loads(line)
        kind = msg.get("type")
        if kind == "hello":
            trader = Trader(msg)
        elif kind == "batch" and trader is not None:
            orders = trader.on_batch(msg)
            out.write(json.dumps({"type": "reply", "seq": msg["seq"], "orders": orders},
                                 separators=(",", ":")) + "\n")
            out.flush()
        elif kind == "done":
            return


if __name__ == "__main__":
    main()
