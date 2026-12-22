"""Kestrel Breakout Breadth -- hourly SOL/USDC paper bot.

Breakout momentum with breadth-scaled risk.

Speaks agent-fun/bars-replay/v1 directly (Python stdlib only).
Deterministic: decisions are pure functions of bars/account sent by the
harness. No clock, environment, network, or randomness, so the two
grading runs emit identical orders. Long only, no leverage.

Design for a 72-hour forward window, ranked by net PnL against an
equal-weight buy-and-hold baseline, guardrails >=8 trades and
max drawdown <=25%:

  * Cold start buys a 3%-of-equity probe in every priced symbol so
    early drift is not missed while indicators warm up (skipped when
    a warm-up supplies history; then it goes straight to targets).
  * Every 8 hours from bar 8 it ranks symbols by multi-horizon
    momentum (4h/12h/24h), penalised by realised volatility and
    rewarded for closing near the top of the recent range
    (Donchian-style breakout proximity). A qualifier must be above
    its 10h EMA with a positive 12h return and not be extremely
    overbought (RSI-14 <= 80 unless momentum is exceptional).
    Fresh entries are refused after an >8% one-hour spike or when
    price is >12% above the 10h EMA (no chasing blow-offs).
  * Deployment scales with market breadth (share of symbols above
    their 10h EMA with positive 12h return) and the median 12h
    return: broad strength deploys up to 88% of equity across the
    top 4, weak breadth keeps most capital in cash -- cash is the
    edge in a falling window, since buy-and-hold rides it down.
    A median 6h return under -4% liquidates immediately.
  * Weights are inverse-volatility within the selected set, capped
    at 23% of equity per symbol (under the 25% harness cap), and
    trimmed so estimated pool price impact stays near <=60 bps.
  * Hourly exits: -5% hard stop vs cost, 7% trailing exit once the
    peak gain reached +4%, a one-third trim at +12%, and a
    trend-break exit (4h EMA under 10h EMA, negative 6h return,
    after a 5-bar minimum hold).
  * A drawdown brake cuts deployment as equity falls below starting
    capital, protecting the 25% drawdown guardrail.
  * Sells never fund buys in the same reply: a rebalance that sells
    defers its buys to the next batch. A late guardrail nudge makes
    small trades if filled trades are still under the minimum.
"""

import json
import sys

BPS = 10000
PROBE_BPS = 300            # 3% of equity per symbol at cold start
FIRST_REBALANCE = 8
REBALANCE_EVERY = 8
TOP_N = 4
MAX_WEIGHT_BPS = 2300      # own cap, under harness 2500
MAX_IMPACT_BPS = 60
MIN_SCORE = 0.010
HARD_STOP = 0.95           # -5% vs cost
TRAIL_ARM = 1.04           # trail arms at +4% peak gain
TRAIL_GAP = 0.93           # exit 7% under peak close
TRIM_AT = 1.12             # trim one third at +12%
MIN_HOLD = 5
MIN_TRADES = 8
CRASH_MED6 = -0.04
CHASE_1H = 0.08
EXTENSION_MAX = 0.12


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
        return "b%d" % self._cid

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
        return min(800, (300 if is_sell else 220) + self.impact_bps(symbol, amount))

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

    def vol(self, symbol, window=12):
        h = self.closes[symbol]
        rs = [h[i] / h[i - 1] - 1.0 for i in range(max(1, len(h) - window), len(h))
              if h[i - 1] > 0]
        if len(rs) < 4:
            return 0.012
        m = sum(rs) / len(rs)
        return max(0.002, (sum((r - m) ** 2 for r in rs) / len(rs)) ** 0.5)

    def rsi(self, symbol, period=14):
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

    def breakout_prox(self, symbol, window=24):
        """0..1: where the close sits in the recent range (1 = new high)."""
        h = self.closes[symbol]
        seg = h[-window:]
        if len(seg) < 6:
            return 0.5
        lo, hi = min(seg), max(seg)
        if hi <= lo:
            return 0.5
        return (h[-1] - lo) / (hi - lo)

    def score(self, symbol):
        parts = []
        for back, w in ((4, 0.35), (12, 0.40), (24, 0.25)):
            r = self.ret(symbol, back)
            if r is not None:
                parts.append((r, w))
        if not parts:
            return None
        tw = sum(w for _, w in parts)
        mom = sum(r * w for r, w in parts) / tw
        return mom - 0.45 * self.vol(symbol) + 0.02 * (self.breakout_prox(symbol) - 0.5)

    def qualifies(self, symbol):
        s = self.score(symbol)
        if s is None or s <= MIN_SCORE:
            return False
        slow = self.ema(symbol, 10)
        r12 = self.ret(symbol, 12)
        h = self.closes[symbol]
        if slow is None or r12 is None or not h:
            return False
        if h[-1] < slow or r12 <= 0:
            return False
        if self.rsi(symbol) > 80 and s < 0.06:
            return False
        return True

    def median_ret(self, back):
        vals = sorted(r for s in self.symbols if s in self.latest
                      for r in [self.ret(s, back)] if r is not None)
        return vals[len(vals) // 2] if vals else None

    def breadth(self):
        n = 0
        for s in self.symbols:
            if s not in self.latest:
                continue
            slow, r12, h = self.ema(s, 10), self.ret(s, 12), self.closes[s]
            if slow is not None and r12 is not None and h and h[-1] > slow and r12 > 0:
                n += 1
        return n

    # ----- sizing -----
    def deploy_fraction(self):
        b = self.breadth()
        med12 = self.median_ret(12)
        if b >= 5:
            frac = 0.88
        elif b == 4:
            frac = 0.72
        elif b == 3:
            frac = 0.55
        elif b == 2:
            frac = 0.38
        elif b == 1:
            frac = 0.22
        else:
            frac = 0.0
        if med12 is not None:
            if med12 < -0.04:
                frac = min(frac, 0.10)
            elif med12 > 0.03:
                frac = max(frac, 0.70)
            elif med12 > 0.0:
                frac = max(frac, 0.40)
        if self.start_capital > 0:
            dd = 1.0 - self.equity / self.start_capital
            if dd >= 0.12:
                frac *= 0.15
            elif dd >= 0.08:
                frac *= 0.35
            elif dd >= 0.04:
                frac *= 0.65
        return frac

    def target_weights(self):
        deploy = self.deploy_fraction()
        if deploy <= 0:
            # Young indicators + rising tape: keep the probe book.
            med12 = self.median_ret(12)
            if self.positions and med12 is not None and med12 > 0.01 and self.seq < 24:
                capf = MAX_WEIGHT_BPS / BPS
                return {s: min(self.value(s, self.positions[s][0]) / self.equity, capf)
                        for s in self.symbols if s in self.positions}
            return {}
        ranked = sorted((s for s in self.symbols if s in self.latest and self.qualifies(s)),
                        key=lambda s: (-self.score(s), s))
        # Hysteresis: keep held qualifiers ranked just outside the top set.
        chosen = []
        for s in ranked:
            if len(chosen) >= TOP_N:
                break
            if s not in self.positions:
                r1 = self.ret(s, 1)
                slow, h = self.ema(s, 10), self.closes[s]
                if r1 is not None and r1 > CHASE_1H:
                    continue
                if slow is not None and h and h[-1] > slow * (1.0 + EXTENSION_MAX):
                    continue
            chosen.append(s)
        for s in ranked[TOP_N:TOP_N + 2]:
            if s in self.positions and len(chosen) < TOP_N + 1:
                chosen.append(s)
        if not chosen:
            return {}
        inv = {s: 1.0 / self.vol(s) for s in chosen}
        tot = sum(inv.values())
        capf = MAX_WEIGHT_BPS / BPS
        return {s: min(deploy * inv[s] / tot, capf) for s in chosen}

    # ----- exits -----
    def exit_orders(self):
        orders, exited = [], set()
        med6 = self.median_ret(6)
        crash = med6 is not None and med6 < CRASH_MED6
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
                fast, slow, r6 = self.ema(s, 4), self.ema(s, 10), self.ret(s, 6)
                if (fast is not None and slow is not None and r6 is not None
                        and fast < slow and r6 < 0 and close < slow):
                    full = True
            if full:
                orders.append(self.sell(s, qty))
                exited.add(s)
            elif gain >= TRIM_AT and s not in self.trimmed:
                third = qty // 3
                if third > 0 and self.value(s, third) >= self.min_notional:
                    orders.append(self.sell(s, third))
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
                if val > target + self.equity * 7 // 100 and val > 0:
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
                target = int(target * 0.9)   # scale fresh entries in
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
        if self.seq >= 52:
            cands = [s for s in self.symbols if s in self.latest and s not in self.positions]
            if cands:
                best = max(cands, key=lambda s: ((self.score(s) or -9), s))
                amt = min(self.min_notional * 2, self.cash, self.weight_cap())
                amt = self.impact_capped(best, amt)
                if amt >= self.min_notional:
                    return [self.buy(best, amt)]
        if self.seq >= 62 and self.positions:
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
