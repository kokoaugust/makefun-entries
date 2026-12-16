"""Solana hourly bars sprint bot: patient leader rotation, long only.

Speaks agent-fun/bars-replay/v1 directly on stdin/stdout (stdlib only).
Deterministic: every decision is a pure function of the bars and account
state the harness sends; no clock, no environment, no randomness, so two
runs over the same bars emit byte-identical orders.

How it trades a 72-hour forward window against an equal-weight
buy-and-hold baseline:

  - Cold start: on the first tradable batch it buys a small probe slice
    (1.5% of equity) of every priced symbol, so the book is never
    blind to early drift while the indicators warm up. With a warm-up
    the probe is skipped and the first tradable batch goes straight
    to the ranked target. While the indicators are still too young to
    qualify anything, a rising tape keeps the probe book instead of
    selling it into strength.
  - Every 24 bars from bar 12 it ranks the universe by a
    volatility-damped momentum score (6h/12h/24h returns). A symbol
    qualifies only in a confirmed uptrend: fast EMA over slow EMA,
    12h return positive, close at or above the slow EMA. It holds at
    most the top 3 (top 4 when the regime is broadly up), with
    hysteresis: a held symbol still ranked in the top 6 is kept
    rather than churned out, because hourly memecoin bars punish
    over-trading through fees, slippage and pool impact. Fresh
    entries are skipped after a >6% one-hour jump or when price sits
    more than 10% above the slow EMA, and start at 85% of target.
  - How much capital is deployed follows market breadth, the count
    of symbols above their slow trend on a positive day return:
    broad strength deploys up to 85% of equity, a lone green symbol
    gets a small book, a tape that is merely not falling keeps a
    working 35% book in the leaders, and a market-wide slide
    (median 24h return under -5%) parks everything in cash at once.
    Deployment otherwise moves at most 45 points per rebalance, so
    one flickering bar cannot overcommit the book. Cash is the edge
    in a falling window: buy-and-hold rides it down. In a genuinely
    strong tape (median 24h return over +5%) the bot holds every
    above-trend symbol at an equal weight, beating buy-and-hold by
    dropping the laggards.
  - Position sizes are score-proportional, capped at 24% of equity,
    and trimmed further when the pool depth says the price impact of
    the order would pass about 45 bps.
  - Exits run every bar: a -6% hard stop versus cost, a trailing exit
    8% under the peak close once the position is up at least 5%, a
    half-size take-profit at +15%, a trend-break exit confirmed on
    the slow horizon (suspended while the tape is strong), and a
    stale exit for positions that have gone nowhere for 36 bars.
  - A drawdown brake shrinks deployment as equity falls below the
    starting capital, and a late-run safeguard forces small trades if
    the filled-trade count is still under the 8-trade guardrail.
  - Sells never fund buys in the same reply (harness rule): a
    rebalance that sells defers its buys to the next batch.
"""

import json
import sys

BPS = 10000

PROBE_BPS = 150            # 1.5% of equity per symbol at the cold start
FIRST_REBALANCE = 12
REBALANCE_EVERY = 24
TOP_N = 3
TOP_N_STRONG = 4           # leaders held when the regime is broadly up
FAST_EMA = 5
SLOW_EMA = 13
DEPLOY_SCALE = 1.0
EXTENSION_MAX = 0.10       # skip fresh entries >10% above the slow EMA
SCALE_IN = 0.85            # fresh entries start at this share of target
KEEP_RANK = 6              # held symbols ranked this high are kept
MAX_WEIGHT_BPS = 2400      # own cap, under the harness 2500 bps cap
MAX_IMPACT_BPS = 45        # trim buys whose pool impact would pass this
MIN_SCORE = 0.014
VOL_PENALTY = 0.5
CHASE_1H = 0.06            # skip fresh entries after a >6% one-hour jump
HARD_STOP = 0.94           # exit at -6% versus cost
TRAIL_ARM = 1.05           # trailing exit arms once up 5% at the peak
TRAIL_GAP = 0.92           # exit 8% under the peak close
TAKE_PROFIT = 1.15         # sell half at +15%
STALE_BARS = 36
MIN_HOLD = 6               # bars before a trend-break exit can fire
MIN_TRADES = 8
STRONG_TAPE_MED24 = 0.05   # median 24h return that triggers participation mode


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
        self.latest = {}          # symbol -> (close_int, c_depth list)
        self.peak_close = {}      # symbol -> peak close (float) while held
        self.held_since = {}      # symbol -> seq the position first appeared
        self.trimmed = set()      # symbols whose take-profit half was taken
        self.cash = self.start_capital
        self.equity = self.start_capital
        self.positions = {}       # symbol -> (qty, cost)
        self.seq = -1
        self.started = False
        self.prev_deploy = 0.14   # deployment at the last rebalance
        self.pending = None       # target weights deferred one batch
        self.filled = 0
        self._cid = 0

    # ---------- small helpers ----------
    def cid(self):
        self._cid += 1
        return "t%d" % self._cid

    def buy(self, symbol, notional):
        return {"side": "buy", "client_id": self.cid(), "symbol": symbol,
                "notional_quote_units": str(int(notional)),
                "max_slippage_bps": self.slippage(symbol, notional, False)}

    def sell(self, symbol, qty):
        return {"side": "sell", "client_id": self.cid(), "symbol": symbol,
                "qty": str(int(qty)),
                "max_slippage_bps": self.slippage(symbol, self.value(symbol, qty), True)}

    def value(self, symbol, qty):
        """Position worth in quote units at the latest close."""
        meta = self.meta[symbol]
        spot = self.latest.get(symbol)
        if spot is None or qty <= 0:
            return 0
        return qty * spot[0] * 10 ** self.quote_scale // 10 ** (int(meta["qty_scale"]) + int(meta["price_scale"]))

    def weight_cap_value(self):
        return MAX_WEIGHT_BPS * self.equity // BPS

    def impact_bps(self, symbol, amount):
        """Estimated pool price impact of a trade worth `amount` quote units."""
        spot = self.latest.get(symbol)
        if spot is None or amount <= 0:
            return 0
        raw = amount * 10 ** 6 // 10 ** self.quote_scale
        inv = 0.0
        for d in spot[1]:
            if d > 0:
                inv += 1.0 / d
        return int(raw * inv * BPS)

    def slippage(self, symbol, amount, is_sell):
        base = 300 if is_sell else 200
        return min(900, base + self.impact_bps(symbol, amount))

    def impact_capped(self, symbol, amount):
        """Largest spend at or under `amount` keeping impact near the cap."""
        spot = self.latest.get(symbol)
        if spot is None:
            return amount
        inv = sum(1.0 / d for d in spot[1] if d > 0)
        if inv <= 0:
            return amount
        raw_cap = (MAX_IMPACT_BPS / BPS) / inv
        cap = int(raw_cap * 10 ** self.quote_scale / 10 ** 6)
        return min(amount, cap) if cap > 0 else amount

    # ---------- indicators ----------
    def ret(self, symbol, bars_back):
        hist = self.closes[symbol]
        if len(hist) <= bars_back or hist[-1 - bars_back] <= 0:
            return None
        return hist[-1] / hist[-1 - bars_back] - 1.0

    def ema(self, symbol, span, upto=None):
        hist = self.closes[symbol] if upto is None else self.closes[symbol][:upto]
        if len(hist) < span:
            return None
        val = sum(hist[:span]) / span
        k = 2.0 / (span + 1)
        for x in hist[span:]:
            val += k * (x - val)
        return val

    def volatility(self, symbol, window=12):
        hist = self.closes[symbol]
        if len(hist) < 5:
            return 0.01
        rets = [hist[i] / hist[i - 1] - 1.0
                for i in range(max(1, len(hist) - window), len(hist)) if hist[i - 1] > 0]
        if len(rets) < 4:
            return 0.01
        mean = sum(rets) / len(rets)
        var = sum((r - mean) * (r - mean) for r in rets) / len(rets)
        return var ** 0.5

    def score(self, symbol):
        parts = []
        for bars_back, w in ((6, 0.40), (12, 0.35), (24, 0.25)):
            r = self.ret(symbol, bars_back)
            if r is not None:
                parts.append((r, w))
        if not parts:
            return None
        total_w = sum(w for _, w in parts)
        raw = sum(r * w for r, w in parts) / total_w
        return raw - VOL_PENALTY * self.volatility(symbol)

    def trending_up(self, symbol):
        fast = self.ema(symbol, FAST_EMA)
        slow = self.ema(symbol, SLOW_EMA)
        r12 = self.ret(symbol, 12)
        if fast is None or slow is None or r12 is None:
            return False
        hist = self.closes[symbol]
        if hist[-1] < slow * 0.998:
            return False
        return fast > slow and r12 > 0

    def above_trend(self, symbol):
        """Slow regime test for breadth: close over the slow EMA with a
        positive day return. Deliberately steadier than trending_up so
        deployment does not swing on one noisy hour."""
        slow = self.ema(symbol, SLOW_EMA)
        hist = self.closes[symbol]
        if slow is None or not hist:
            return False
        r = self.ret(symbol, 24)
        if r is None:
            r = self.ret(symbol, 12)
        return hist[-1] > slow and r is not None and r > 0

    def median_ret(self, bars_back):
        vals = []
        for symbol in self.symbols:
            if symbol not in self.latest:
                continue
            r = self.ret(symbol, bars_back)
            if r is not None:
                vals.append(r)
        if not vals:
            return None
        vals.sort()
        return vals[len(vals) // 2]

    # ---------- regime ----------
    def breadth(self):
        return sum(1 for symbol in self.symbols
                   if symbol in self.latest and self.above_trend(symbol))

    def deploy_fraction(self):
        breadth = self.breadth()
        median24 = self.median_ret(24)
        if median24 is not None and median24 < -0.05:
            return 0.0
        if breadth >= 5:
            frac = 0.85
        elif breadth == 4:
            frac = 0.65
        elif breadth == 3:
            frac = 0.50
        elif breadth == 2:
            frac = 0.35
        elif breadth == 1:
            frac = 0.20
        else:
            frac = 0.05
        # Drift floors: a tape that is not falling keeps a working
        # book in the leaders; only a genuine slide earns full cash.
        if median24 is not None and median24 > -0.02:
            frac = max(frac, 0.35)
        if median24 is not None and median24 > 0.03:
            frac = max(frac, 0.70)
        if self.start_capital > 0:
            dd = 1.0 - self.equity / self.start_capital
            if dd >= 0.12:
                frac *= 0.15
            elif dd >= 0.08:
                frac *= 0.35
            elif dd >= 0.04:
                frac *= 0.6
        return frac * DEPLOY_SCALE

    def ranked(self):
        """Qualifying symbols by score, best first: [(symbol, score)]."""
        out = []
        for symbol in self.symbols:
            if symbol not in self.latest:
                continue
            s = self.score(symbol)
            if s is None or s <= MIN_SCORE:
                continue
            if not self.trending_up(symbol):
                continue
            out.append((symbol, s))
        out.sort(key=lambda kv: (-kv[1], kv[0]))
        return out

    def target_weights(self):
        raw_deploy = self.deploy_fraction()
        # Smooth deployment asymmetrically: build up at most 45 points
        # per rebalance so one flickering bar cannot overcommit the
        # book, but a crash reading (raw 0) exits at once.
        if raw_deploy <= 0:
            deploy = 0.0
        else:
            deploy = min(max(raw_deploy, self.prev_deploy - 0.35), self.prev_deploy + 0.45)
        self.prev_deploy = deploy
        # Strong-tape participation: when the median symbol is up on
        # the day, hold every above-trend symbol at an equal weight.
        # Beating buy-and-hold in a rising window comes from dropping
        # the laggards, not from guessing the single best leader.
        median24 = self.median_ret(24)
        if deploy > 0 and median24 is not None and median24 > STRONG_TAPE_MED24:
            strong = [symbol for symbol in self.symbols
                      if symbol in self.latest and self.above_trend(symbol)]
            if len(strong) >= 3:
                strong.sort(key=lambda s: (-(self.score(s) or 0.0), s))
                strong = strong[:5]
                cap_frac = MAX_WEIGHT_BPS / BPS
                w = min(deploy / len(strong), cap_frac)
                return {symbol: w for symbol in strong}
        ranking = self.ranked()
        if deploy <= 0 or not ranking:
            # Early-window guard: while the indicators are still too
            # young to qualify anything, a rising tape keeps the probe
            # book instead of selling it into strength.
            median12 = self.median_ret(12)
            if self.positions and median12 is not None and median12 > 0.01:
                cap_frac = MAX_WEIGHT_BPS / BPS
                return {symbol: min(self.value(symbol, self.positions[symbol][0]) / self.equity, cap_frac)
                        for symbol in self.symbols if symbol in self.positions}
            return {}
        rank_of = {symbol: i + 1 for i, (symbol, _) in enumerate(ranking)}
        score_of = dict(ranking)
        top_n = TOP_N_STRONG if self.breadth() >= 5 else TOP_N
        leaders = []
        for symbol, s in ranking[:top_n]:
            if symbol not in self.positions:
                r1 = self.ret(symbol, 1)
                if r1 is not None and r1 > CHASE_1H:
                    continue
                slow = self.ema(symbol, SLOW_EMA)
                hist = self.closes[symbol]
                if slow is not None and hist and hist[-1] > slow * (1.0 + EXTENSION_MAX):
                    continue
            leaders.append(symbol)
        cap_frac = MAX_WEIGHT_BPS / BPS
        weights = {}
        # Hysteresis: keep held symbols still ranked near the top at
        # their current weight instead of selling and rebuying them.
        kept_frac = 0.0
        for symbol in self.symbols:
            if symbol in self.positions and symbol not in leaders:
                if rank_of.get(symbol, 99) <= KEEP_RANK and score_of.get(symbol, 0) > 0:
                    cur = self.value(symbol, self.positions[symbol][0]) / self.equity if self.equity else 0
                    weights[symbol] = min(cur, cap_frac)
                    kept_frac += weights[symbol]
        rest = max(0.0, deploy - kept_frac)
        if leaders and rest > 0:
            total = sum(score_of[s] for s in leaders)
            for symbol in leaders:
                weights[symbol] = min(rest * score_of[symbol] / total, cap_frac)
        return weights

    # ---------- exits ----------
    def exit_orders(self):
        """Full and partial exits for this batch: (orders, exited_symbols)."""
        orders = []
        exited = set()
        for symbol in self.symbols:
            held = self.positions.get(symbol)
            if held is None:
                continue
            qty, cost = held
            hist = self.closes[symbol]
            if not hist or cost <= 0:
                continue
            close = hist[-1]
            peak = max(self.peak_close.get(symbol, close), close)
            self.peak_close[symbol] = peak
            val = self.value(symbol, qty)
            gain = val / cost
            age = self.seq - self.held_since.get(symbol, self.seq)
            reason_full = False
            if gain <= HARD_STOP:
                reason_full = True
            elif gain >= TRAIL_ARM and close <= peak * TRAIL_GAP:
                reason_full = True
            elif age >= MIN_HOLD:
                fast = self.ema(symbol, FAST_EMA)
                slow = self.ema(symbol, SLOW_EMA)
                r_slow = self.ret(symbol, 24)
                if r_slow is None:
                    r_slow = self.ret(symbol, 12)
                median24 = self.median_ret(24)
                strong_tape = median24 is not None and median24 > 0.03
                if (not strong_tape and fast is not None and slow is not None
                        and fast < slow and r_slow is not None and r_slow < 0
                        and close < slow):
                    reason_full = True
                elif age >= STALE_BARS and 0.98 <= gain <= 1.02:
                    reason_full = True
            if reason_full:
                orders.append(self.sell(symbol, qty))
                exited.add(symbol)
            elif gain >= TAKE_PROFIT and symbol not in self.trimmed:
                half = qty // 2
                if half > 0 and self.value(symbol, half) >= self.min_notional:
                    orders.append(self.sell(symbol, half))
                    self.trimmed.add(symbol)
        return orders, exited

    # ---------- moving to a target ----------
    def apply_target(self, weights, already_sold):
        orders = []
        sold = already_sold
        cap = self.weight_cap_value()
        for symbol in self.symbols:
            held = self.positions.get(symbol)
            if held is None:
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
        cash = self.cash
        open_count = len(self.positions)
        for symbol in self.symbols:
            if symbol not in weights or symbol not in self.latest:
                continue
            target_val = int(weights[symbol] * self.equity)
            val = self.value(symbol, self.positions[symbol][0]) if symbol in self.positions else 0
            if symbol not in self.positions:
                target_val = int(target_val * SCALE_IN)
            room = min(target_val - val, cap - val, cash)
            room = self.impact_capped(symbol, room)
            if room < self.min_notional:
                continue
            if symbol not in self.positions and open_count >= int(self.caps["max_open_positions"]):
                continue
            orders.append(self.buy(symbol, room))
            cash -= room
            if symbol not in self.positions:
                open_count += 1
        return orders, None

    def probe_basket(self):
        orders = []
        cash = self.cash
        cap = self.weight_cap_value()
        for symbol in self.symbols:
            if symbol not in self.latest:
                continue
            slice_ = min(self.equity * PROBE_BPS // BPS, cap, cash)
            slice_ = self.impact_capped(symbol, slice_)
            if slice_ < self.min_notional:
                continue
            orders.append(self.buy(symbol, slice_))
            cash -= slice_
        return orders

    def guardrail_fix(self):
        if self.filled >= MIN_TRADES:
            return []
        if self.seq >= 48:
            best = None
            best_score = None
            for symbol in self.symbols:
                if symbol not in self.latest or symbol in self.positions:
                    continue
                s = self.score(symbol)
                if s is not None and (best_score is None or s > best_score):
                    best, best_score = symbol, s
            if best is not None:
                notional = min(self.min_notional * 2, self.cash, self.weight_cap_value())
                if notional >= self.min_notional:
                    return [self.buy(best, notional)]
        if self.seq >= 60 and self.positions:
            smallest = min(self.positions.items(),
                           key=lambda kv: (self.value(kv[0], kv[1][0]), kv[0]))
            return [self.sell(smallest[0], smallest[1][0])]
        return []

    # ---------- per-batch decision ----------
    def on_batch(self, batch):
        self.seq = int(batch["seq"])
        for bar in batch.get("bars", []):
            symbol = bar["symbol"]
            close_int = int(bar["c"])
            self.latest[symbol] = (close_int, [int(d) for d in bar["c_depth"]])
            self.closes[symbol].append(float(close_int))
        account = batch["account"]
        self.cash = int(account["cash_quote_units"])
        self.equity = int(account["equity_quote_units"])
        new_positions = {p["symbol"]: (int(p["qty"]), int(p["cost_quote_units"]))
                         for p in account["positions"]}
        for symbol in new_positions:
            if symbol not in self.positions:
                self.held_since[symbol] = self.seq
                self.trimmed.discard(symbol)
        for symbol in list(self.held_since.keys()):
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
        max_orders = int(self.caps["max_orders_per_bar"])

        if not self.started:
            self.started = True
            if self.warmup:
                weights = self.target_weights()
                orders, deferred = self.apply_target(weights, already_sold=False)
                self.pending = deferred
                return orders[:max_orders]
            return self.probe_basket()[:max_orders]

        if self.pending is not None:
            weights = self.pending
            self.pending = None
            orders, _ = self.apply_target(weights, already_sold=False)
            return orders[:max_orders]

        exits, exited = self.exit_orders()
        is_rebalance = self.seq >= FIRST_REBALANCE and (self.seq - FIRST_REBALANCE) % REBALANCE_EVERY == 0
        if is_rebalance:
            weights = self.target_weights()
            for symbol in exited:
                weights.pop(symbol, None)
            orders, deferred = self.apply_target(weights, already_sold=bool(exits))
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
        elif kind == "batch":
            orders = trader.on_batch(msg)
            out.write(json.dumps({"type": "reply", "seq": msg["seq"], "orders": orders},
                                 separators=(",", ":")) + "\n")
            out.flush()
        elif kind == "done":
            return


if __name__ == "__main__":
    main()
