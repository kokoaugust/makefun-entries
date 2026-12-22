"""Kestrel Clean Pullback -- hourly Solana paper bot (Dec 22).

My approach: buy pullbacks inside uptrends, size by a majors-led
regime, and sit in cash when the tape is falling. Ranked over a
72-hour forward window by net PnL versus an equal-weight
buy-and-hold baseline, with guardrails of >=8 trades and max
drawdown <=25%, so capital preservation matters as much as upside.

Protocol: agent-fun/bars-replay/v1 over stdin/stdout, stdlib only.
Everything is a pure function of the bars/account the harness sends
-- no clock, environment, network, or randomness -- so both grading
runs emit identical orders. Long only, no leverage.

How it trades:
  * Cold start probes only the liquid majors (SOL/WETH/JITOSOL, 5%
    of equity each) while indicators warm up; with a warm-up it goes
    straight to target weights.
  * Every 6 hours from bar 12 it ranks dip qualifiers: at/above the
    24h EMA (within 2%), 24h return better than -8% (no falling
    knives), RSI-14 in 30-68 (or washed out under 30 with a green
    last hour), not extended more than 3% above the 6h EMA, and no
    >6% spike in the last hour. Score rewards dip depth under the
    6h EMA, 24h/6h momentum and a recovering RSI band, penalised by
    realised volatility. If no dip qualifies but the regime is
    strong, it falls back to the top-2 momentum names above their
    24h EMA so a melt-up is not sat out in cash.
  * Deployment follows the majors regime (how many of
    SOL/WETH/JITOSOL sit above their 24h EMA without a broken 12h
    return) plus whole-universe breadth: three majors up deploys up
    to ~92% across the top 3, zero majors up keeps ~18% at most.
    A median 12h return under -5% caps deployment at 15%, and a
    drawdown brake cuts deployment as equity falls below starting
    capital, protecting the 25% drawdown guardrail.
  * Weights are inverse-volatility within the selected set, capped
    at 22% of equity per symbol (under the 25% harness cap), and
    trimmed so estimated pool price impact stays near <=50 bps.
  * Hourly exits: -6% hard stop vs cost, 6% trailing exit once the
    peak gain reached +5%, rebound-complete exit (RSI > 74 with a
    >4% gain), trend-break exit (2%+ under the 24h EMA with a
    negative 6h return), a 20-bar time stop for positions that never
    paid, a half trim at +15%, and immediate liquidation if the
    median 6h return is under -5%.
  * Sells never fund buys in the same reply: a rebalance that sells
    defers its buys to the next batch. A late guardrail nudge makes
    small trades if filled trades are still under the minimum.
"""

import json
import sys

BPS = 10000
MAJORS = ("SOL", "WETH", "JITOSOL")
PROBE_BPS = 500            # 5% of equity per major at cold start
FIRST_REBALANCE = 12
REBALANCE_EVERY = 6
TOP_N = 3
MAX_WEIGHT_BPS = 2200      # own cap, under harness 2500
MAX_IMPACT_BPS = 50
MIN_SCORE = 0.002
HARD_STOP = 0.94           # -6% vs cost
TRAIL_ARM = 1.05           # trail arms at +5% peak gain
TRAIL_GAP = 0.94           # exit 6% under peak close
TRIM_AT = 1.15             # trim half at +15%
TIME_STOP = 20             # bars held without paying -> exit
MIN_TRADES = 8
CRASH_MED6 = -0.05         # median 6h return this bad -> liquidate
CHASE_1H = 0.06            # never chase a >6% hourly spike
EXTENSION_MAX = 0.03       # max distance above 6h EMA for a dip entry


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
        return "p%d" % self._cid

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
        return min(700, (260 if is_sell else 180) + self.impact_bps(symbol, amount))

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
        if len(h) < 4:
            return None
        span = min(span, len(h))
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

    def dip_score(self, symbol):
        """Pullback-in-uptrend score, or None if not a qualifier."""
        h = self.closes[symbol]
        if not h:
            return None
        close = h[-1]
        fast, slow = self.ema(symbol, 6), self.ema(symbol, 24)
        r1, r6, r24 = self.ret(symbol, 1), self.ret(symbol, 6), self.ret(symbol, 24)
        if None in (fast, slow, r1, r6):
            return None
        if r24 is None and len(h) > 18:
            return None
        if close < slow * 0.98:            # trend broken: not a dip, a fall
            return None
        if r24 is not None and r24 <= -0.08:
            return None
        if close > fast * (1.0 + EXTENSION_MAX) or r1 > CHASE_1H:
            return None
        rsi = self.rsi(symbol)
        if rsi > 68 or (rsi < 30 and r1 <= 0):
            return None
        dip = max(-0.03, min(0.08, (fast - close) / close))
        score = 0.8 * dip + 0.35 * (r24 or 0.0) + 0.2 * r6 - 0.5 * self.vol(symbol)
        if 40.0 <= rsi <= 60.0:
            score += 0.005                 # recovering, not exhausted
        return score if score > MIN_SCORE else None

    def momentum_score(self, symbol):
        h = self.closes[symbol]
        slow, r12 = self.ema(symbol, 24), self.ret(symbol, 12)
        if not h or slow is None or r12 is None:
            return None
        if h[-1] < slow or r12 <= 0:
            return None
        return r12 - 0.5 * self.vol(symbol)

    def median_ret(self, back):
        vals = sorted(r for s in self.symbols if s in self.latest
                      for r in [self.ret(s, back)] if r is not None)
        return vals[len(vals) // 2] if vals else None

    def majors_up(self):
        n = 0
        for s in MAJORS:
            if s not in self.latest:
                continue
            slow, r12, h = self.ema(s, 24), self.ret(s, 12), self.closes[s]
            if slow is not None and h and h[-1] > slow and (r12 is None or r12 > -0.02):
                n += 1
        return n

    def breadth(self):
        n = 0
        for s in self.symbols:
            if s not in self.latest:
                continue
            slow, h = self.ema(s, 24), self.closes[s]
            if slow is not None and h and h[-1] > slow:
                n += 1
        return n

    # ----- sizing -----
    def deploy_fraction(self):
        frac = {3: 0.85, 2: 0.68, 1: 0.45, 0: 0.18}[self.majors_up()]
        b = self.breadth()
        if b >= 5:
            frac += 0.07
        elif b <= 1:
            frac -= 0.10
        med12 = self.median_ret(12)
        if med12 is not None:
            if med12 < -0.05:
                frac = min(frac, 0.15)
            elif med12 > 0.04 and self.majors_up() >= 2:
                frac = max(frac, 0.70)
        if self.start_capital > 0:
            dd = 1.0 - self.equity / self.start_capital
            if dd >= 0.13:
                frac *= 0.15
            elif dd >= 0.09:
                frac *= 0.35
            elif dd >= 0.05:
                frac *= 0.65
        return max(0.0, min(0.92, frac))

    def target_weights(self):
        deploy = self.deploy_fraction()
        if deploy <= 0:
            return {}
        # Held names get a ranking bonus: rotation must earn its fees.
        scored = [((sc + 0.01) if (sc is not None and s in self.positions) else sc, s)
                  for s in self.symbols if s in self.latest
                  for sc in [self.dip_score(s)]]
        ranked = [s for sc, s in sorted((x for x in scored if x[0] is not None),
                                         key=lambda x: (-x[0], x[1]))]
        if not ranked and self.majors_up() >= 2:
            scored = [(self.momentum_score(s), s) for s in self.symbols
                      if s in self.latest]
            ranked = [s for sc, s in sorted((x for x in scored if x[0] is not None),
                                             key=lambda x: (-x[0], x[1]))][:2]
        chosen = ranked[:TOP_N]
        # Hysteresis: keep a held qualifier ranked just outside the top set.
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
            if not full and gain > 1.04 and self.rsi(s) > 74:
                full = True                # rebound complete, take it
            if not full and age >= 4:
                slow, r6 = self.ema(s, 24), self.ret(s, 6)
                if (slow is not None and r6 is not None
                        and close < slow * 0.98 and r6 < 0):
                    full = True
            if not full and age >= TIME_STOP and gain < 1.005:
                fast = self.ema(s, 6)
                if fast is not None and close < fast:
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
                if val > target + self.equity * 5 // 100 and val > 0:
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
            if s in self.positions and room < self.equity * 2 // 100:
                continue           # deadband: no fee-churning top-ups
            if s not in self.positions and open_count >= int(self.caps["max_open_positions"]):
                continue
            orders.append(self.buy(s, room))
            cash -= room
            if s not in self.positions:
                open_count += 1
        return orders, None

    def probe_basket(self):
        orders, cash, cap = [], self.cash, self.weight_cap()
        names = [s for s in MAJORS if s in self.latest] or \
                [s for s in self.symbols if s in self.latest]
        for s in names:
            amt = self.impact_capped(s, min(self.equity * PROBE_BPS // BPS, cap, cash))
            if amt < self.min_notional:
                continue
            orders.append(self.buy(s, amt))
            cash -= amt
        return orders

    def guardrail_fix(self):
        if self.filled >= MIN_TRADES:
            return []
        if self.seq >= 50:
            cands = [s for s in self.symbols if s in self.latest and s not in self.positions]
            if cands:
                best = max(cands, key=lambda s: ((self.dip_score(s)
                                                  or self.momentum_score(s) or -9), s))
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
