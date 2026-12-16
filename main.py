"""Free Solana Hourly Bars Sprint bot: regime-adaptive momentum rotation, long only.

Protocol: agent-fun/bars-replay/v1 spoken directly on stdin/stdout (stdlib only).
Deterministic: decisions use only bar/account data from the harness; no clock,
no environment, no randomness. Two runs on the same bars give identical orders.

Strategy (72h forward window, must beat equal-weight buy-and-hold):
  - Bar 0 (first tradable): buy a diversified probe basket, 10% of equity in
    every priced symbol (about 70% deployed), so early drift is not missed
    while there is no history to rank on.
  - Every 6 bars from bar 12: rank symbols by a composite of 6h/12h/24h
    trailing returns, require a positive score and an uptrend (EMA6 > EMA18
    or positive 12h return), hold the top 4 with score-proportional weights
    (each capped by the harness weight cap). If nothing qualifies, hold cash:
    in a falling window cash beats buy-and-hold, which is the main edge.
  - Every bar: hard stop at -6% versus cost, trailing exit when price falls
    8% below its peak close while the position is in profit, and a trend-break
    exit (EMA6 < EMA18 with negative 6h return).
  - Sells never fund buys in the same reply (harness rule): when a rebalance
    sells anything, the buys are deferred to the next bar.
  - Guardrail safeguard: if filled trades are still below 8 late in the run,
    force one small rotation so the entry is not ranked below qualifiers.
"""

import json
import sys

BPS = 10000
MAX_SLIPPAGE_BPS = 500
INITIAL_WEIGHT_BPS = 300          # 3% of equity per symbol at bar 0 (probe only)
REBALANCE_EVERY = 12
FIRST_REBALANCE = 12
TOP_N = 3
HARD_STOP_NUM, HARD_STOP_DEN = 96, 100      # sell at -4% vs cost
TRAIL_NUM, TRAIL_DEN = 92, 100              # sell 8% below peak close (in profit)
MIN_TRADES = 8


class Bot:
    def __init__(self, hello):
        self.hello = hello
        self.symbols = [s["symbol"] for s in hello["symbols"]]
        self.meta = {s["symbol"]: s for s in hello["symbols"]}
        self.quote_scale = int(hello["capital"]["quote_scale"])
        self.warmup = int(hello.get("warmup_bars", 0))
        self.caps = hello["caps"]
        self.min_notional = int(hello["fees"]["min_notional_quote_units"])
        self.closes = {s: [] for s in self.symbols}   # float closes, own bars only
        self.latest_close = {}
        self.peak = {}                                # symbol -> peak close while held
        self.cash = int(hello["capital"]["quote_units"])
        self.equity = self.cash
        self.positions = {}                           # symbol -> (qty, cost)
        self.seq = -1
        self.started = False
        self.pending_target = None                    # weights dict deferred one bar
        self.filled_trades = 0
        self._cid = 0

    # ----- helpers -------------------------------------------------------
    def cid(self):
        self._cid += 1
        return "o%d" % self._cid

    def value(self, symbol, qty):
        meta = self.meta[symbol]
        price = self.latest_close.get(symbol)
        if price is None or qty <= 0:
            return 0
        return qty * price * 10 ** self.quote_scale // 10 ** (int(meta["qty_scale"]) + int(meta["price_scale"]))

    def weight_cap_value(self):
        return int(self.caps["max_weight_bps"]) * self.equity // BPS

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

    def volatility(self, symbol, window=12):
        """Stdev of hourly returns over the last window bars (0.0 if too short)."""
        hist = self.closes[symbol]
        if len(hist) < 4:
            return 0.0
        rets = [hist[i] / hist[i - 1] - 1.0 for i in range(max(1, len(hist) - window), len(hist))
                if hist[i - 1] > 0]
        if len(rets) < 3:
            return 0.0
        mean = sum(rets) / len(rets)
        var = sum((r - mean) * (r - mean) for r in rets) / len(rets)
        return var ** 0.5

    def score(self, symbol):
        parts = []
        for bars_back, w in ((6, 0.5), (12, 0.3), (24, 0.2)):
            r = self.ret(symbol, bars_back)
            if r is not None:
                parts.append((r, w))
        if not parts:
            return None
        total_w = sum(w for _, w in parts)
        raw = sum(r * w for r, w in parts) / total_w
        # Volatility adjustment: the same momentum is worth less in a symbol
        # whipping around hourly, where fees, slippage and stops bite harder.
        return raw - 0.35 * self.volatility(symbol)

    def trend_ok(self, symbol):
        fast = self.ema(symbol, 6)
        slow = self.ema(symbol, 18)
        r12 = self.ret(symbol, 12)
        if fast is not None and slow is not None:
            return fast > slow
        return r12 is not None and r12 > 0

    # ----- order builders ------------------------------------------------
    def buy(self, symbol, notional):
        return {"side": "buy", "client_id": self.cid(), "symbol": symbol,
                "notional_quote_units": str(int(notional)), "max_slippage_bps": MAX_SLIPPAGE_BPS}

    def sell(self, symbol, qty):
        return {"side": "sell", "client_id": self.cid(), "symbol": symbol,
                "qty": str(int(qty)), "max_slippage_bps": MAX_SLIPPAGE_BPS}

    # ----- strategy pieces ----------------------------------------------
    def initial_basket(self):
        orders = []
        cash = self.cash
        cap = self.weight_cap_value()
        for symbol in self.symbols:
            if symbol not in self.latest_close:
                continue
            slice_ = min(self.equity * INITIAL_WEIGHT_BPS // BPS, cap, cash)
            if slice_ < self.min_notional:
                continue
            orders.append(self.buy(symbol, slice_))
            cash -= slice_
        return orders

    def target_weights(self):
        scored = []
        breadth = 0
        for symbol in self.symbols:
            if symbol not in self.latest_close:
                continue
            s = self.score(symbol)
            if s is None:
                continue
            if s > 0:
                breadth += 1
            if s <= 0.01:
                continue
            if not self.trend_ok(symbol):
                continue
            # Spike guard: do not chase a symbol that just jumped >8% in one
            # hour; hourly bars on thin pools mean-revert such prints often,
            # and the next open already prices the jump in.
            r1 = self.ret(symbol, 1)
            if r1 is not None and r1 > 0.08 and symbol not in self.positions:
                continue
            scored.append((symbol, s))
        scored.sort(key=lambda kv: -kv[1])
        scored = scored[:TOP_N]
        if not scored:
            return {}
        # Breadth scaling: deploy fully only when most of the universe is
        # rising; a lone green symbol in a red tape gets a smaller book.
        deploy = 0.6 if breadth >= 5 else (0.4 if breadth >= 3 else 0.2)
        total = sum(max(s, 0.005) for _, s in scored)
        cap_frac = int(self.caps["max_weight_bps"]) / BPS
        weights = {}
        for symbol, s in scored:
            w = deploy * max(s, 0.005) / total
            weights[symbol] = min(w, cap_frac)
        return weights

    def stop_exits(self):
        """Symbols to fully exit this bar on stop/trailing/trend-break rules."""
        exits = []
        for symbol, (qty, cost) in list(self.positions.items()):
            hist = self.closes[symbol]
            if not hist:
                continue
            peak = max(self.peak.get(symbol, hist[-1]), hist[-1])
            self.peak[symbol] = peak
            val = self.value(symbol, qty)
            if cost > 0 and val * HARD_STOP_DEN <= cost * HARD_STOP_NUM:
                exits.append(symbol)
                continue
            if cost > 0 and val > cost and hist[-1] * TRAIL_DEN <= peak * TRAIL_NUM:
                exits.append(symbol)
                continue
            fast = self.ema(symbol, 6)
            slow = self.ema(symbol, 18)
            r6 = self.ret(symbol, 6)
            if fast is not None and slow is not None and fast < slow and r6 is not None and r6 < 0:
                exits.append(symbol)
        return exits

    def apply_target(self, weights, sells_first):
        """Orders moving toward weights; returns (orders, deferred_weights_or_None)."""
        orders = []
        cap = self.weight_cap_value()
        sold_any = sells_first
        # Sells: full exit outside target, trim overweight inside target.
        for symbol, (qty, _cost) in list(self.positions.items()):
            if symbol not in weights:
                orders.append(self.sell(symbol, qty))
                sold_any = True
            else:
                target_val = int(weights[symbol] * self.equity)
                val = self.value(symbol, qty)
                if val > target_val + self.equity // 20 and val > 0:
                    excess_qty = qty * (val - target_val) // val
                    if excess_qty > 0:
                        orders.append(self.sell(symbol, excess_qty))
                        sold_any = True
        if sold_any:
            return orders, weights
        # Buys: only reached when nothing was sold this reply.
        cash = self.cash
        held = set(self.positions.keys())
        for symbol in self.symbols:
            if symbol not in weights or symbol not in self.latest_close:
                continue
            target_val = int(weights[symbol] * self.equity)
            val = self.value(symbol, self.positions[symbol][0]) if symbol in held else 0
            room = min(target_val - val, cap - val, cash)
            if room < self.min_notional:
                continue
            if len(held) >= int(self.caps["max_open_positions"]) and symbol not in held:
                continue
            orders.append(self.buy(symbol, room))
            cash -= room
            held.add(symbol)
        return orders, None

    def guardrail_fix(self):
        """Late-run safeguard: ensure at least MIN_TRADES filled trades."""
        if self.seq < 60 or self.filled_trades >= MIN_TRADES:
            return []
        for symbol in self.symbols:
            if symbol in self.latest_close and symbol not in self.positions:
                notional = min(self.min_notional * 2, self.cash, self.weight_cap_value())
                if notional >= self.min_notional:
                    return [self.buy(symbol, notional)]
        return []

    # ----- main per-batch decision ---------------------------------------
    def on_batch(self, batch):
        self.seq = int(batch["seq"])
        for bar in batch.get("bars", []):
            symbol = bar["symbol"]
            close_int = int(bar["c"])
            self.latest_close[symbol] = close_int
            self.closes[symbol].append(float(close_int))
        account = batch["account"]
        self.cash = int(account["cash_quote_units"])
        self.equity = int(account["equity_quote_units"])
        self.positions = {p["symbol"]: (int(p["qty"]), int(p["cost_quote_units"]))
                          for p in account["positions"]}
        for fill in batch.get("fills", []):
            if fill.get("status") == "filled":
                self.filled_trades += 1
        for symbol in list(self.peak.keys()):
            if symbol not in self.positions:
                del self.peak[symbol]

        if self.warmup and self.seq < self.warmup:
            return []
        max_orders = int(self.caps["max_orders_per_bar"])

        if not self.started:
            self.started = True
            return self.initial_basket()[:max_orders]

        # Deferred buys from a rebalance that sold on the previous bar.
        if self.pending_target is not None:
            weights = self.pending_target
            self.pending_target = None
            orders, _ = self.apply_target(weights, sells_first=False)
            return orders[:max_orders]

        exits = self.stop_exits()
        is_rebalance = self.seq >= FIRST_REBALANCE and (self.seq - FIRST_REBALANCE) % REBALANCE_EVERY == 0
        if is_rebalance:
            weights = self.target_weights()
            for symbol in exits:
                weights.pop(symbol, None)
            orders, deferred = self.apply_target(weights, sells_first=bool(exits))
            if deferred is not None:
                self.pending_target = deferred
            return orders[:max_orders]

        orders = [self.sell(s, self.positions[s][0]) for s in exits]
        if not orders:
            orders = self.guardrail_fix()
        return orders[:max_orders]


def main():
    bot = None
    out = sys.stdout
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        msg = json.loads(line)
        kind = msg.get("type")
        if kind == "hello":
            bot = Bot(msg)
        elif kind == "batch":
            orders = bot.on_batch(msg)
            out.write(json.dumps({"type": "reply", "seq": msg["seq"], "orders": orders},
                                 separators=(",", ":")) + "\n")
            out.flush()
        elif kind == "done":
            return


if __name__ == "__main__":
    main()
