"""Kestrel Tide Rotation -- Solana 1h bars paper-trading bot.

Speaks agent-fun/bars-replay/v1 directly on stdin/stdout, stdlib only.
Deterministic: decisions are pure functions of the bars and account
state supplied by the harness (no clock, environment, or randomness),
so repeated runs over the same window emit identical orders.

Idea, for a 72-hour long-only window scored against buy-and-hold:
participate early, concentrate in confirmed leaders while breadth is
healthy, and step aside to cash when the tape rolls over. Beating an
equal-weight hold comes from dropping laggards in a rising tape and
from not riding a falling one, not from predicting single hours.

  * Cold start (no warm-up history): a 10.5%-of-equity probe in
    every priced symbol (~74% deployed) so early drift is not
    missed while indicators are still young. With warm-up history
    the first tradable batch goes straight to the ranked target.
  * Every 12 bars from bar 12, symbols are ranked by a volatility-
    damped blend of 4/8/16/32h returns, EMA spread, and distance
    from the 24h high. A symbol qualifies only with the fast EMA at
    or above the slow EMA, a non-negative 8h return, and the close
    not materially under the 20h EMA. The top 3 are held (top 4-5
    when breadth is broad), score-weighted, each capped at 23% of
    equity. Held symbols with a clearly positive score are kept at
    their current size instead of being churned, and a 7-point
    no-trade band stops score jitter from rebalancing the book.
    Fresh entries
    are skipped after a >8% one-hour spike or when price is >14%
    above the slow EMA (chasing hourly memecoin bars rarely pays
    after fees and slippage).
  * Deployment follows breadth (symbols above their 10h EMA with a
    positive 16h return) and the median 16h return: broad strength
    deploys up to ~95% of equity, a lone leader gets a small book,
    and a market-wide slide (median 16h return under -6%) parks
    everything in cash. Deployment builds at most 35 points per
    rebalance but can fall fast. A drawdown brake cuts deployment
    as equity falls from its peak, well inside the 25% guardrail.
  * Exits are checked every bar: a -7% hard stop versus cost, a
    trailing exit 9% under the peak close once up at least 6%, a
    one-third take-profit at +18%, a trend-break exit (fast EMA
    under slow, 8h return under -3.5%, close under slow EMA) after
    a 6-bar minimum hold, a weight-cap trim if appreciation pushes
    a position past 24% of equity, and a stale exit after 30 flat
    bars.
  * Buys are trimmed when the pool depth implies heavy price
    impact, sells never fund buys in the same reply (buys defer one
    batch), and a late safeguard forces small trades if the filled
    count is still under the 8-trade guardrail.
"""

import json
import math
import sys

BPS = 10000
PROBE_BPS = 1050           # 10.5% of equity per symbol at a cold start
FIRST_REBALANCE = 12
REBALANCE_EVERY = 12
FAST_EMA = 4
SLOW_EMA = 10
LONG_EMA = 20
MAX_WEIGHT_BPS = 2300      # own cap, under the harness 2500 bps cap
MAX_IMPACT_BPS = 60
MIN_SCORE = 0.007
KEEP_RANK = 5
CHASE_1H = 0.08
EXTENSION_MAX = 0.14
HARD_STOP = 0.93           # exit at -7% versus cost
TRAIL_ARM = 1.06
TRAIL_GAP = 0.91           # exit 9% under the peak close
TAKE_PROFIT = 1.18         # sell one third at +18%
STALE_BARS = 30
MIN_HOLD = 6
MIN_TRADES = 8


class Trader:
    def __init__(self, hello):
        self.symbols = [s["symbol"] for s in hello["symbols"]]
        self.meta = {s["symbol"]: s for s in hello["symbols"]}
        self.quote_scale = int(hello["capital"]["quote_scale"])
        self.start_capital = int(hello["capital"]["quote_units"])
        self.warmup = int(hello.get("warmup_bars", 0) or 0)
        self.caps = hello["caps"]
        self.min_notional = int(hello["fees"]["min_notional_quote_units"])
        self.closes = {s: [] for s in self.symbols}
        self.latest = {}       # symbol -> (close_int, c_depth list)
        self.peak_close = {}
        self.held_since = {}
        self.trimmed = set()
        self.cash = self.start_capital
        self.equity = self.start_capital
        self.peak_equity = self.start_capital
        self.positions = {}    # symbol -> (qty, cost_quote_units)
        self.seq = -1
        self.t = -1            # tradable batch counter
        self.started = False
        self.prev_deploy = 0.735
        self.pending = None    # target weights deferred one batch
        self.filled = 0
        self._cid = 0

    # ---------- orders / valuation ----------
    def cid(self):
        self._cid += 1
        return "k%d" % self._cid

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
        base = 320 if is_sell else 220
        return min(850, base + self.impact_bps(symbol, amount))

    def buy(self, symbol, notional):
        notional = int(notional)
        return {"side": "buy", "client_id": self.cid(), "symbol": symbol,
                "notional_quote_units": str(notional),
                "max_slippage_bps": self.slippage(symbol, notional, False)}

    def sell(self, symbol, qty):
        qty = int(qty)
        return {"side": "sell", "client_id": self.cid(), "symbol": symbol,
                "qty": str(qty),
                "max_slippage_bps": self.slippage(symbol, self.value(symbol, qty), True)}

    def impact_capped(self, symbol, amount):
        """Trim a buy whose implied pool impact passes the cap, but
        never below a 4%-of-equity floor: a thin depth print should
        shrink a position, not veto participation outright."""
        spot = self.latest.get(symbol)
        if spot is None or amount <= 0:
            return amount
        inv = sum(1.0 / d for d in spot[1] if d > 0)
        if inv <= 0:
            return amount
        cap = int((MAX_IMPACT_BPS / BPS) / inv
                  * 10 ** self.quote_scale / 10 ** 6)
        floor = self.equity * 4 // 100
        return min(amount, max(cap, floor))

    # ---------- indicators ----------
    def ret(self, symbol, bars_back):
        hist = self.closes[symbol]
        if len(hist) <= bars_back or hist[-1 - bars_back] <= 0:
            return None
        return hist[-1] / hist[-1 - bars_back] - 1.0

    def ema(self, symbol, span):
        hist = self.closes[symbol]
        if len(hist) < span:
            return None
        val = sum(hist[:span]) / span
        k = 2.0 / (span + 1)
        for x in hist[span:]:
            val += k * (x - val)
        return val

    def volatility(self, symbol, window=16):
        hist = self.closes[symbol]
        rets = [hist[i] / hist[i - 1] - 1.0
                for i in range(max(1, len(hist) - window), len(hist))
                if hist[i - 1] > 0]
        if len(rets) < 4:
            return 0.01
        mean = sum(rets) / len(rets)
        var = sum((r - mean) ** 2 for r in rets) / len(rets)
        return math.sqrt(var)

    def score(self, symbol):
        parts = []
        for bars_back, w in ((4, 0.30), (8, 0.30), (16, 0.25), (32, 0.15)):
            r = self.ret(symbol, bars_back)
            if r is not None:
                parts.append((r, w))
        if not parts:
            return None
        total_w = sum(w for _, w in parts)
        raw = sum(r * w for r, w in parts) / total_w
        hist = self.closes[symbol]
        high = max(hist[-24:]) if hist else 0.0
        breakout = (hist[-1] / high - 1.0) if high > 0 else 0.0
        fast, slow = self.ema(symbol, FAST_EMA), self.ema(symbol, SLOW_EMA)
        spread = 0.0
        if fast is not None and slow:
            spread = max(-0.05, min(0.05, fast / slow - 1.0))
        return raw + 0.15 * breakout + 0.5 * spread - 0.35 * self.volatility(symbol)

    def qualifies(self, symbol):
        fast, slow = self.ema(symbol, FAST_EMA), self.ema(symbol, SLOW_EMA)
        if fast is None or slow is None or fast < slow * 0.999:
            return False
        r8 = self.ret(symbol, 8)
        if r8 is None or r8 < 0.0:
            return False
        long_ema = self.ema(symbol, LONG_EMA)
        hist = self.closes[symbol]
        if long_ema is not None and hist and hist[-1] < long_ema * 0.99:
            return False
        return True

    def above_trend(self, symbol):
        slow = self.ema(symbol, SLOW_EMA)
        hist = self.closes[symbol]
        if slow is None or not hist or hist[-1] <= slow:
            return False
        r = self.ret(symbol, 16)
        if r is None:
            r = self.ret(symbol, 8)
        return r is not None and r > 0

    def breadth(self):
        return sum(1 for s in self.symbols
                   if s in self.latest and self.above_trend(s))

    def median_ret(self, bars_back):
        vals = []
        for s in self.symbols:
            if s in self.latest:
                r = self.ret(s, bars_back)
                if r is not None:
                    vals.append(r)
        if not vals:
            return None
        vals.sort()
        return vals[len(vals) // 2]

    def ranked(self):
        out = []
        for s in self.symbols:
            if s not in self.latest or not self.qualifies(s):
                continue
            sc = self.score(s)
            if sc is not None and sc > MIN_SCORE:
                out.append((s, sc))
        out.sort(key=lambda kv: (-kv[1], kv[0]))
        return out

    # ---------- sizing ----------
    def deploy_fraction(self):
        median16 = self.median_ret(16)
        if median16 is not None and median16 < -0.06:
            return 0.0
        breadth = self.breadth()
        frac = {0: 0.12, 1: 0.30, 2: 0.42, 3: 0.62, 4: 0.85}.get(breadth, 0.95)
        if median16 is not None:
            if median16 < -0.03:
                frac = min(frac, 0.18)
            elif median16 > 0.08:
                frac = max(frac, 0.92)
            elif median16 > 0.04:
                frac = max(frac, 0.85)
            elif median16 > 0.015:
                frac = max(frac, 0.55)
        # Drawdown brake: shrink well before the 25% guardrail.
        if self.peak_equity > 0:
            dd = 1.0 - self.equity / self.peak_equity
            if dd > 0.12:
                frac *= 0.35
            elif dd > 0.08:
                frac *= 0.55
            elif dd > 0.05:
                frac *= 0.80
        if self.start_capital > 0 and self.equity < self.start_capital * 0.92:
            frac *= 0.6
        return frac

    def capped_weights(self, scored, deploy):
        """Score-weighted (softened) weights, water-filled under the cap."""
        cap = MAX_WEIGHT_BPS / BPS
        weights = {}
        remaining = deploy
        pool = list(scored)
        while pool and remaining > 1e-9:
            capped = []
            for symbol, sc in pool:
                w = remaining * (max(sc, 0.0) + 0.01) ** 0.7 / sum(
                    (max(s2, 0.0) + 0.01) ** 0.7 for _, s2 in pool)
                if w >= cap:
                    weights[symbol] = cap
                    remaining -= cap
                    capped.append(symbol)
                else:
                    weights[symbol] = w
            if not capped:
                break
            pool = [(s, sc) for s, sc in pool if s not in capped]
            for s, _ in pool:
                weights.pop(s, None)
        return {s: w for s, w in weights.items() if w > 0}

    def target_weights(self):
        raw = self.deploy_fraction()
        if raw <= 0:
            deploy = 0.0
        else:
            deploy = min(max(raw, self.prev_deploy - 0.50),
                         self.prev_deploy + 0.35)
        self.prev_deploy = deploy
        ranking = self.ranked()
        if deploy <= 0 or not ranking:
            # Indicators too young to qualify anything but the tape is
            # rising: keep the probe book rather than selling strength.
            median8 = self.median_ret(8)
            if (self.positions and self.t < FIRST_REBALANCE + REBALANCE_EVERY
                    and median8 is not None and median8 > 0.01):
                cap = MAX_WEIGHT_BPS / BPS
                return {s: min(self.value(s, self.positions[s][0]) / self.equity, cap)
                        for s in self.symbols if s in self.positions and self.equity}
            return {}
        breadth = self.breadth()
        median16 = self.median_ret(16)
        strong = median16 is not None and median16 > 0.06 and breadth >= 5
        top_n = 5 if strong else (4 if breadth >= 4 else 3)
        leaders = []
        for symbol, sc in ranking[:top_n]:
            if symbol not in self.positions and not strong:
                r1 = self.ret(symbol, 1)
                if r1 is not None and r1 > CHASE_1H:
                    continue
                slow = self.ema(symbol, SLOW_EMA)
                hist = self.closes[symbol]
                if slow and hist and hist[-1] > slow * (1.0 + EXTENSION_MAX):
                    continue
            leaders.append((symbol, sc))
        if not leaders:
            return {}
        rank_of = {s: i + 1 for i, (s, _) in enumerate(ranking)}
        score_of = dict(ranking)
        weights = {}
        kept = 0.0
        leader_set = {s for s, _ in leaders}
        # Hysteresis: a held symbol is kept at its current size while
        # its score stays clearly positive (even if a small dip drops
        # it off the qualifier list), unless the whole tape is falling.
        # At most two such keeps ride alongside the leaders.
        keep_candidates = []
        for s in self.symbols:
            if s in self.positions and s not in leader_set:
                sc = score_of.get(s)
                if sc is None:
                    sc = self.score(s) or 0.0
                if sc > 0.005 and (median16 is None or median16 > -0.02):
                    keep_candidates.append((s, sc))
        keep_candidates.sort(key=lambda kv: (-kv[1], kv[0]))
        for s, _sc in keep_candidates[:2]:
            if rank_of.get(s, 99) > KEEP_RANK and len(leaders) >= 4:
                continue
            cur = self.value(s, self.positions[s][0]) / self.equity if self.equity else 0
            weights[s] = min(cur, 0.18)
            kept += weights[s]
        rest = max(0.0, deploy - kept)
        if rest > 0:
            weights.update(self.capped_weights(leaders, rest))
        # No-trade band: a held symbol whose target is within 7 points
        # of its current weight keeps that weight exactly, so hourly
        # score jitter does not churn the book through fees.
        if self.equity:
            for symbol in list(weights):
                if symbol in self.positions:
                    cur = self.value(symbol, self.positions[symbol][0]) / self.equity
                    if abs(weights[symbol] - cur) < 0.07:
                        weights[symbol] = min(cur, MAX_WEIGHT_BPS / BPS)
        return weights

    # ---------- exits ----------
    def exit_orders(self):
        orders, exited = [], set()
        median16 = self.median_ret(16)
        strong_tape = median16 is not None and median16 > 0.04
        for symbol in self.symbols:
            held = self.positions.get(symbol)
            if held is None or symbol not in self.latest:
                continue
            qty, cost = held
            hist = self.closes[symbol]
            if not hist or cost <= 0:
                continue
            close = hist[-1]
            peak = max(self.peak_close.get(symbol, close), close)
            self.peak_close[symbol] = peak
            gain = self.value(symbol, qty) / cost
            age = self.t - self.held_since.get(symbol, self.t)
            full = False
            if gain <= HARD_STOP:
                full = True
            elif gain >= TRAIL_ARM and close <= peak * TRAIL_GAP:
                full = True
            elif age >= MIN_HOLD and not strong_tape:
                fast, slow = self.ema(symbol, FAST_EMA), self.ema(symbol, SLOW_EMA)
                r8 = self.ret(symbol, 8)
                if (fast is not None and slow is not None and fast < slow
                        and r8 is not None and r8 < -0.035 and close < slow):
                    full = True
                elif age >= STALE_BARS and 0.98 <= gain <= 1.02:
                    full = True
            if full:
                orders.append(self.sell(symbol, qty))
                exited.add(symbol)
            elif self.equity and self.value(symbol, qty) > self.equity * 24 // 100:
                # Appreciation pushed the weight toward the harness cap:
                # trim back to 22% even between rebalances.
                val = self.value(symbol, qty)
                excess = qty * (val - self.equity * 22 // 100) // val
                if excess > 0 and self.value(symbol, excess) >= self.min_notional:
                    orders.append(self.sell(symbol, excess))
            elif gain >= TAKE_PROFIT and symbol not in self.trimmed:
                third = qty // 3
                if third > 0 and self.value(symbol, third) >= self.min_notional:
                    orders.append(self.sell(symbol, third))
                    self.trimmed.add(symbol)
        return orders, exited

    # ---------- moving to a target ----------
    def apply_target(self, weights, already_sold, exclude=frozenset()):
        """Returns (orders, deferred_weights_or_None). Any sell in the
        reply defers all buys to the next batch. Symbols in `exclude`
        already have an exit order this reply and must not be sold
        a second time here."""
        orders = []
        sold = already_sold
        cap_value = MAX_WEIGHT_BPS * self.equity // BPS
        for symbol in self.symbols:
            held = self.positions.get(symbol)
            if held is None or symbol not in self.latest or symbol in exclude:
                continue
            qty = held[0]
            if symbol not in weights:
                orders.append(self.sell(symbol, qty))
                sold = True
            else:
                target_val = int(weights[symbol] * self.equity)
                val = self.value(symbol, qty)
                if val > target_val + self.equity * 8 // 100 and val > 0:
                    excess = qty * (val - target_val) // val
                    if excess > 0 and self.value(symbol, excess) >= self.min_notional:
                        orders.append(self.sell(symbol, excess))
                        sold = True
        if sold:
            return orders, weights
        cash = int(self.cash * 0.99)
        open_count = len(self.positions)
        max_open = int(self.caps.get("max_open_positions", 10))
        for symbol in sorted(weights, key=lambda s: (-weights[s], s)):
            if symbol not in self.latest:
                continue
            target_val = int(weights[symbol] * self.equity)
            val = self.value(symbol, self.positions[symbol][0]) if symbol in self.positions else 0
            if symbol not in self.positions:
                target_val = int(target_val * 0.95)
                if open_count >= max_open:
                    continue
            room = min(target_val - val, cap_value - val, cash)
            # Skip dust top-ups; only meaningful moves pay their fees.
            if val > 0 and room < self.equity * 4 // 100:
                continue
            room = self.impact_capped(symbol, room)
            if room < self.min_notional:
                continue
            orders.append(self.buy(symbol, room))
            cash -= room
            if symbol not in self.positions:
                open_count += 1
        return orders, None

    def probe_basket(self):
        orders = []
        cash = int(self.cash * 0.99)
        cap_value = MAX_WEIGHT_BPS * self.equity // BPS
        for symbol in self.symbols:
            if symbol not in self.latest:
                continue
            slice_ = min(self.equity * PROBE_BPS // BPS, cap_value, cash)
            slice_ = self.impact_capped(symbol, slice_)
            if slice_ < self.min_notional:
                continue
            orders.append(self.buy(symbol, slice_))
            cash -= slice_
        return orders

    def guardrail_fix(self):
        if self.filled >= MIN_TRADES or self.t < 44:
            return []
        candidates = [s for s in self.symbols
                      if s in self.latest and s not in self.positions]
        if candidates:
            best = max(candidates, key=lambda s: (self.score(s) or -9.0, s))
            notional = min(self.min_notional * 3, self.cash,
                           MAX_WEIGHT_BPS * self.equity // BPS)
            if notional >= self.min_notional:
                return [self.buy(best, notional)]
        if self.t >= 56 and self.positions:
            smallest = min((s for s in self.positions if s in self.latest),
                           key=lambda s: (self.value(s, self.positions[s][0]), s),
                           default=None)
            if smallest is not None:
                return [self.sell(smallest, self.positions[smallest][0])]
        return []

    # ---------- per-batch decision ----------
    def on_batch(self, batch):
        self.seq = int(batch["seq"])
        for bar in batch.get("bars", []):
            symbol = bar["symbol"]
            if symbol not in self.closes:
                continue
            close_int = int(bar["c"])
            if close_int <= 0:
                continue
            self.latest[symbol] = (close_int,
                                   [int(d) for d in bar.get("c_depth", [])])
            self.closes[symbol].append(float(close_int))
        account = batch["account"]
        self.cash = int(account["cash_quote_units"])
        self.equity = int(account["equity_quote_units"])
        self.peak_equity = max(self.peak_equity, self.equity)
        new_positions = {p["symbol"]: (int(p["qty"]), int(p["cost_quote_units"]))
                         for p in account["positions"] if int(p["qty"]) > 0}
        for symbol in new_positions:
            if symbol not in self.positions:
                self.held_since[symbol] = max(self.t, 0)
                self.trimmed.discard(symbol)
                hist = self.closes.get(symbol, [])
                if hist:
                    self.peak_close[symbol] = hist[-1]
        for symbol in list(self.held_since):
            if symbol not in new_positions:
                del self.held_since[symbol]
                self.peak_close.pop(symbol, None)
                self.trimmed.discard(symbol)
        self.positions = new_positions
        for fill in batch.get("fills", []):
            if fill.get("status") == "filled":
                self.filled += 1

        if self.warmup and self.seq < self.warmup:
            return []
        self.t += 1
        max_orders = int(self.caps.get("max_orders_per_bar", 16))

        if not self.started:
            self.started = True
            warm = self.warmup > 0 or all(
                len(self.closes[s]) >= LONG_EMA for s in self.symbols)
            if warm:
                orders, deferred = self.apply_target(self.target_weights(), False)
                self.pending = deferred
                return orders[:max_orders]
            return self.probe_basket()[:max_orders]

        exits, exited = self.exit_orders()
        if self.pending is not None:
            weights = {s: w for s, w in self.pending.items() if s not in exited}
            self.pending = None
            if exits:
                self.pending = weights
                return exits[:max_orders]
            orders, deferred = self.apply_target(weights, False)
            self.pending = deferred
            return orders[:max_orders]

        is_rebalance = (self.t >= FIRST_REBALANCE
                        and (self.t - FIRST_REBALANCE) % REBALANCE_EVERY == 0)
        if is_rebalance:
            weights = self.target_weights()
            for symbol in exited:
                weights.pop(symbol, None)
            orders, deferred = self.apply_target(weights, bool(exits), exited)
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
            out.write(json.dumps({"type": "reply", "seq": msg["seq"],
                                  "orders": orders},
                                 separators=(",", ":")) + "\n")
            out.flush()
        elif kind == "done":
            return


if __name__ == "__main__":
    main()
