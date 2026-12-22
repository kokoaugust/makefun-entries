"""Hourly Solana paper-trading bot: buy dips only inside uptrends.

The scoring window runs 72 hours forward and compares net PnL with
an equal-weight buy-and-hold basket. Two guardrails shape every
choice below: at least eight filled trades, and drawdown no worse
than 25%. Chasing upside while blowing either guardrail scores
nothing, so this bot would rather hold cash in a falling tape than
force exposure.

Wire format is agent-fun/bars-replay/v1: JSON lines on stdin and
stdout, standard library only. Every decision is derived solely
from the bars and account snapshot in the incoming messages. No
wall clock, no environment lookups, no network, no randomness --
replaying the same input therefore produces byte-identical orders.
Positions are long-only and unlevered.

Behaviour in outline:

* Opening move. Without warm-up bars the bot first probes the
  liquid core names (SOL, WETH, JITOSOL) at 5% of equity apiece
  while its indicators accumulate history. With warm-up bars it
  skips the probe and goes directly to computed target weights.

* Selection, every six hours starting at bar 12. A candidate must
  sit at or near (within 2% below) its 24-hour EMA, must not be
  down more than 8% over 24 hours, and must show RSI-14 between
  30 and 68 -- or below 30 only when the latest hour closed green.
  Names stretched more than 3% above their 6-hour EMA, or that
  just spiked over 6% in one hour, are left alone. Ranking blends
  how far price has dipped under the fast EMA, 24h and 6h
  momentum, and a small bonus for a mid-range recovering RSI,
  minus a penalty for realised volatility. When nothing qualifies
  as a dip yet the broader regime is strong, the two best momentum
  names trading above their 24-hour EMA are used instead, so a
  melt-up is not watched from cash.

* How much to deploy. Exposure scales with a regime read: how many
  core names trade above their 24-hour EMA without a broken 12h
  return, plus breadth across the whole universe. All three core
  names healthy allows roughly 92% invested across the top three
  picks; none healthy caps exposure near 18%. A median 12h return
  below -5% forces deployment down to 15%, and a brake tied to
  drawdown from starting capital progressively throttles exposure
  to defend the 25% drawdown limit.

* Position sizing. Inside the chosen set, weights are inversely
  proportional to volatility, each name capped at 22% of equity
  (inside the harness limit of 25%), and order sizes are trimmed
  so estimated pool price impact stays around 50 bps or less.

* Exits, checked hourly. A position is closed on a -6% hard stop
  versus cost; on a 6% pullback from its peak close once the peak
  gain reached +5%; when RSI exceeds 74 with a gain above 4%
  (rebound finished); when price breaks 2% under the 24-hour EMA
  with a negative 6h return; after 20 bars if it never paid and
  sits under the fast EMA; or immediately, everything, when the
  median 6h return across the universe drops under -5%. Half is
  trimmed once at +15%.

* Order sequencing. Sales never finance purchases inside the same
  reply: if a rebalance sells anything, its buys wait for the next
  batch. Late in the run, a small nudge trade is placed if filled
  trades still fall short of the eight-trade minimum.
"""

import json
import sys

BASIS_POINTS = 10000
CORE_TICKERS = ("SOL", "WETH", "JITOSOL")
STARTER_BPS = 500            # opening probe: 5% of equity per core name
FIRST_PICK_BAR = 12
PICK_INTERVAL = 6
PICKS_KEPT = 3
PER_NAME_CAP_BPS = 2200      # self-imposed ceiling, harness allows 2500
IMPACT_CEILING_BPS = 50      # keep estimated pool impact near this level
SCORE_FLOOR = 0.002
STOP_RATIO = 0.94            # close out at -6% against entry cost
TRAIL_TRIGGER = 1.05         # trailing exit arms after a +5% peak gain
TRAIL_DISTANCE = 0.94        # ...and fires 6% beneath the peak close
HALF_TRIM_RATIO = 1.15       # bank half the position at +15%
STALE_BARS = 20              # bars without payoff before the time stop
TRADE_MINIMUM = 8
PANIC_MEDIAN_6H = -0.05      # universe median this weak: liquidate all
SPIKE_LIMIT_1H = 0.06        # refuse entries after a >6% hourly jump
STRETCH_LIMIT = 0.03         # furthest above the 6h EMA a dip may sit


class PullbackBot:
    """Stateful strategy object driven one batch at a time."""

    def __init__(self, hello_msg):
        symbol_rows = hello_msg["symbols"]
        self.tickers = [row["symbol"] for row in symbol_rows]
        self.specs = {row["symbol"]: row for row in symbol_rows}
        self.quote_digits = int(hello_msg["capital"]["quote_scale"])
        self.opening_capital = int(hello_msg["capital"]["quote_units"])
        self.warmup_bars = int(hello_msg.get("warmup_bars", 0))
        self.limits = hello_msg["caps"]
        self.smallest_order = int(hello_msg["fees"]["min_notional_quote_units"])
        self.history = {ticker: [] for ticker in self.tickers}
        self.last_bar = {}        # ticker -> (close integer, depth list)
        self.high_water = {}      # ticker -> best close seen while held
        self.entry_bar = {}
        self.already_trimmed = set()
        self.cash_units = self.opening_capital
        self.equity_units = self.opening_capital
        self.holdings = {}        # ticker -> (quantity, cost in quote units)
        self.bar_index = -1
        self.has_started = False
        self.deferred_weights = None
        self.fill_count = 0
        self._order_counter = 0

    # ----- building orders -----

    def _next_client_id(self):
        self._order_counter += 1
        return "p%d" % self._order_counter

    def position_value(self, ticker, quantity):
        """Quote-unit value of a quantity at the latest close."""
        quote = self.last_bar.get(ticker)
        if quote is None or quantity <= 0:
            return 0
        spec = self.specs[ticker]
        scale = int(spec["qty_scale"]) + int(spec["price_scale"])
        return quantity * quote[0] * 10 ** self.quote_digits // 10 ** scale

    def estimated_impact_bps(self, ticker, amount_units):
        quote = self.last_bar.get(ticker)
        if quote is None or amount_units <= 0:
            return 0
        scaled = amount_units * 10 ** 6 // 10 ** self.quote_digits
        inverse_depth = sum(1.0 / depth for depth in quote[1] if depth > 0)
        return int(scaled * inverse_depth * BASIS_POINTS)

    def slippage_allowance(self, ticker, amount_units, selling):
        base = 260 if selling else 180
        return min(700, base + self.estimated_impact_bps(ticker, amount_units))

    def make_buy(self, ticker, notional_units):
        return {
            "side": "buy",
            "client_id": self._next_client_id(),
            "symbol": ticker,
            "notional_quote_units": str(int(notional_units)),
            "max_slippage_bps": self.slippage_allowance(
                ticker, notional_units, False),
        }

    def make_sell(self, ticker, quantity):
        proceeds = self.position_value(ticker, quantity)
        return {
            "side": "sell",
            "client_id": self._next_client_id(),
            "symbol": ticker,
            "qty": str(int(quantity)),
            "max_slippage_bps": self.slippage_allowance(ticker, proceeds, True),
        }

    def trim_for_impact(self, ticker, amount_units):
        """Shrink an order until its estimated pool impact is tame."""
        quote = self.last_bar.get(ticker)
        if quote is None or amount_units <= 0:
            return amount_units
        inverse_depth = sum(1.0 / depth for depth in quote[1] if depth > 0)
        if inverse_depth <= 0:
            return amount_units
        ceiling = int((IMPACT_CEILING_BPS / BASIS_POINTS) / inverse_depth
                      * 10 ** self.quote_digits / 10 ** 6)
        return min(amount_units, ceiling) if ceiling > 0 else amount_units

    def single_name_cap(self):
        return PER_NAME_CAP_BPS * self.equity_units // BASIS_POINTS

    # ----- indicators, computed from past bars only -----

    def trailing_return(self, ticker, bars_back):
        closes = self.history[ticker]
        if len(closes) <= bars_back or closes[-1 - bars_back] <= 0:
            return None
        return closes[-1] / closes[-1 - bars_back] - 1.0

    def exponential_average(self, ticker, span):
        closes = self.history[ticker]
        if len(closes) < 4:
            return None
        span = min(span, len(closes))
        average = sum(closes[:span]) / span
        smoothing = 2.0 / (span + 1)
        for price in closes[span:]:
            average += smoothing * (price - average)
        return average

    def realised_volatility(self, ticker, window=12):
        closes = self.history[ticker]
        first = max(1, len(closes) - window)
        moves = [closes[i] / closes[i - 1] - 1.0
                 for i in range(first, len(closes)) if closes[i - 1] > 0]
        if len(moves) < 4:
            return 0.012
        mean_move = sum(moves) / len(moves)
        variance = sum((move - mean_move) ** 2 for move in moves) / len(moves)
        return max(0.002, variance ** 0.5)

    def relative_strength(self, ticker, period=14):
        closes = self.history[ticker]
        if len(closes) <= period:
            return 50.0
        upward = downward = 0.0
        for i in range(len(closes) - period, len(closes)):
            change = closes[i] - closes[i - 1]
            if change > 0:
                upward += change
            else:
                downward -= change
        if downward <= 0:
            return 100.0
        ratio = (upward / period) / (downward / period)
        return 100.0 - 100.0 / (1.0 + ratio)

    def dip_quality(self, ticker):
        """Score a pullback candidate; None means it does not qualify."""
        closes = self.history[ticker]
        if not closes:
            return None
        last_close = closes[-1]
        fast_ema = self.exponential_average(ticker, 6)
        slow_ema = self.exponential_average(ticker, 24)
        hour_ret = self.trailing_return(ticker, 1)
        six_ret = self.trailing_return(ticker, 6)
        day_ret = self.trailing_return(ticker, 24)
        if None in (fast_ema, slow_ema, hour_ret, six_ret):
            return None
        if day_ret is None and len(closes) > 18:
            return None
        if last_close < slow_ema * 0.98:
            return None  # trend is broken; this is a fall, not a dip
        if day_ret is not None and day_ret <= -0.08:
            return None
        if last_close > fast_ema * (1.0 + STRETCH_LIMIT):
            return None
        if hour_ret > SPIKE_LIMIT_1H:
            return None
        strength = self.relative_strength(ticker)
        if strength > 68 or (strength < 30 and hour_ret <= 0):
            return None
        dip_depth = max(-0.03, min(0.08, (fast_ema - last_close) / last_close))
        quality = (0.8 * dip_depth
                   + 0.35 * (day_ret or 0.0)
                   + 0.2 * six_ret
                   - 0.5 * self.realised_volatility(ticker))
        if 40.0 <= strength <= 60.0:
            quality += 0.005  # recovering RSI, not yet exhausted
        return quality if quality > SCORE_FLOOR else None

    def momentum_quality(self, ticker):
        closes = self.history[ticker]
        slow_ema = self.exponential_average(ticker, 24)
        half_day_ret = self.trailing_return(ticker, 12)
        if not closes or slow_ema is None or half_day_ret is None:
            return None
        if closes[-1] < slow_ema or half_day_ret <= 0:
            return None
        return half_day_ret - 0.5 * self.realised_volatility(ticker)

    def universe_median_return(self, bars_back):
        readings = []
        for ticker in self.tickers:
            if ticker not in self.last_bar:
                continue
            reading = self.trailing_return(ticker, bars_back)
            if reading is not None:
                readings.append(reading)
        readings.sort()
        return readings[len(readings) // 2] if readings else None

    def healthy_core_count(self):
        healthy = 0
        for ticker in CORE_TICKERS:
            if ticker not in self.last_bar:
                continue
            slow_ema = self.exponential_average(ticker, 24)
            half_day_ret = self.trailing_return(ticker, 12)
            closes = self.history[ticker]
            trend_ok = slow_ema is not None and closes and closes[-1] > slow_ema
            return_ok = half_day_ret is None or half_day_ret > -0.02
            if trend_ok and return_ok:
                healthy += 1
        return healthy

    def breadth_count(self):
        above = 0
        for ticker in self.tickers:
            if ticker not in self.last_bar:
                continue
            slow_ema = self.exponential_average(ticker, 24)
            closes = self.history[ticker]
            if slow_ema is not None and closes and closes[-1] > slow_ema:
                above += 1
        return above

    # ----- how much capital to put to work -----

    def deployment_share(self):
        share = {3: 0.85, 2: 0.68, 1: 0.45, 0: 0.18}[self.healthy_core_count()]
        breadth = self.breadth_count()
        if breadth >= 5:
            share += 0.07
        elif breadth <= 1:
            share -= 0.10
        median_half_day = self.universe_median_return(12)
        if median_half_day is not None:
            if median_half_day < -0.05:
                share = min(share, 0.15)
            elif median_half_day > 0.04 and self.healthy_core_count() >= 2:
                share = max(share, 0.70)
        if self.opening_capital > 0:
            drawdown = 1.0 - self.equity_units / self.opening_capital
            if drawdown >= 0.13:
                share *= 0.15
            elif drawdown >= 0.09:
                share *= 0.35
            elif drawdown >= 0.05:
                share *= 0.65
        return max(0.0, min(0.92, share))

    def _ranked_candidates(self, scorer):
        """Tickers with a usable score, best first, name breaks ties."""
        entries = []
        for ticker in self.tickers:
            if ticker not in self.last_bar:
                continue
            entries.append((scorer(ticker), ticker))
        usable = [entry for entry in entries if entry[0] is not None]
        usable.sort(key=lambda entry: (-entry[0], entry[1]))
        return [ticker for _score, ticker in usable]

    def desired_weights(self):
        deployment = self.deployment_share()
        if deployment <= 0:
            return {}

        def dip_with_incumbency(ticker):
            # Names already held get a small edge: rotation must pay
            # for its own trading fees before it is worthwhile.
            quality = self.dip_quality(ticker)
            if quality is not None and ticker in self.holdings:
                return quality + 0.01
            return quality

        ranking = self._ranked_candidates(dip_with_incumbency)
        if not ranking and self.healthy_core_count() >= 2:
            ranking = self._ranked_candidates(self.momentum_quality)[:2]
        selected = ranking[:PICKS_KEPT]
        # Hysteresis: a held name ranked just outside the cut stays.
        for ticker in ranking[PICKS_KEPT:PICKS_KEPT + 2]:
            if ticker in self.holdings and len(selected) < PICKS_KEPT + 1:
                selected.append(ticker)
        if not selected:
            return {}
        inverse_vol = {ticker: 1.0 / self.realised_volatility(ticker)
                       for ticker in selected}
        inverse_total = sum(inverse_vol.values())
        weight_ceiling = PER_NAME_CAP_BPS / BASIS_POINTS
        return {ticker: min(deployment * inverse_vol[ticker] / inverse_total,
                             weight_ceiling)
                for ticker in selected}

    # ----- closing or trimming positions -----

    def exit_decisions(self):
        orders = []
        fully_exited = set()
        median_six = self.universe_median_return(6)
        panic = median_six is not None and median_six < PANIC_MEDIAN_6H
        for ticker in self.tickers:
            holding = self.holdings.get(ticker)
            if holding is None:
                continue
            quantity, cost_units = holding
            closes = self.history[ticker]
            if not closes or cost_units <= 0:
                continue
            last_close = closes[-1]
            previous_peak = self.high_water.get(ticker, last_close)
            self.high_water[ticker] = max(previous_peak, last_close)
            gain_ratio = self.position_value(ticker, quantity) / cost_units
            bars_held = self.bar_index - self.entry_bar.get(ticker, self.bar_index)

            close_out = panic or gain_ratio <= STOP_RATIO
            if (not close_out and gain_ratio >= TRAIL_TRIGGER
                    and last_close <= self.high_water[ticker] * TRAIL_DISTANCE):
                close_out = True
            if not close_out and gain_ratio > 1.04 \
                    and self.relative_strength(ticker) > 74:
                close_out = True  # rebound has run its course; take it
            if not close_out and bars_held >= 4:
                slow_ema = self.exponential_average(ticker, 24)
                six_ret = self.trailing_return(ticker, 6)
                if (slow_ema is not None and six_ret is not None
                        and last_close < slow_ema * 0.98 and six_ret < 0):
                    close_out = True
            if not close_out and bars_held >= STALE_BARS and gain_ratio < 1.005:
                fast_ema = self.exponential_average(ticker, 6)
                if fast_ema is not None and last_close < fast_ema:
                    close_out = True

            if close_out:
                orders.append(self.make_sell(ticker, quantity))
                fully_exited.add(ticker)
            elif gain_ratio >= HALF_TRIM_RATIO \
                    and ticker not in self.already_trimmed:
                half_quantity = quantity // 2
                if half_quantity > 0 and self.position_value(
                        ticker, half_quantity) >= self.smallest_order:
                    orders.append(self.make_sell(ticker, half_quantity))
                    self.already_trimmed.add(ticker)
        return orders, fully_exited

    # ----- trading toward a set of target weights -----

    def move_toward(self, weights, sales_already_made):
        """Sell first; buys are deferred whenever anything was sold.

        Returns (orders, deferred_weights_or_None).
        """
        orders = []
        sold_anything = sales_already_made
        for ticker in self.tickers:
            holding = self.holdings.get(ticker)
            if holding is None:
                continue
            quantity = holding[0]
            if ticker not in weights:
                orders.append(self.make_sell(ticker, quantity))
                sold_anything = True
                continue
            target_units = int(weights[ticker] * self.equity_units)
            current_units = self.position_value(ticker, quantity)
            overshoot = current_units > target_units + self.equity_units * 5 // 100
            if overshoot and current_units > 0:
                excess_quantity = quantity * (current_units - target_units) \
                    // current_units
                if excess_quantity > 0 and self.position_value(
                        ticker, excess_quantity) >= self.smallest_order:
                    orders.append(self.make_sell(ticker, excess_quantity))
                    sold_anything = True
        if sold_anything:
            return orders, weights

        remaining_cash = self.cash_units
        name_cap = self.single_name_cap()
        open_slots_used = len(self.holdings)
        buy_order = sorted(weights, key=lambda name: (-weights[name], name))
        for ticker in buy_order:
            if ticker not in self.last_bar:
                continue
            target_units = int(weights[ticker] * self.equity_units)
            if ticker in self.holdings:
                current_units = self.position_value(
                    ticker, self.holdings[ticker][0])
            else:
                current_units = 0
                target_units = int(target_units * 0.85)  # scale entries in
            headroom = min(target_units - current_units,
                           name_cap - current_units,
                           remaining_cash)
            headroom = self.trim_for_impact(ticker, headroom)
            if headroom < self.smallest_order:
                continue
            if ticker in self.holdings \
                    and headroom < self.equity_units * 2 // 100:
                continue  # deadband: skip fee-churning top-ups
            if ticker not in self.holdings and open_slots_used >= int(
                    self.limits["max_open_positions"]):
                continue
            orders.append(self.make_buy(ticker, headroom))
            remaining_cash -= headroom
            if ticker not in self.holdings:
                open_slots_used += 1
        return orders, None

    def starter_basket(self):
        orders = []
        remaining_cash = self.cash_units
        name_cap = self.single_name_cap()
        candidates = [ticker for ticker in CORE_TICKERS
                      if ticker in self.last_bar]
        if not candidates:
            candidates = [ticker for ticker in self.tickers
                          if ticker in self.last_bar]
        for ticker in candidates:
            amount = min(self.equity_units * STARTER_BPS // BASIS_POINTS,
                         name_cap, remaining_cash)
            amount = self.trim_for_impact(ticker, amount)
            if amount < self.smallest_order:
                continue
            orders.append(self.make_buy(ticker, amount))
            remaining_cash -= amount
        return orders

    def minimum_trade_nudge(self):
        """Late-run small trade so the filled-trade guardrail is met."""
        if self.fill_count >= TRADE_MINIMUM:
            return []
        if self.bar_index >= 50:
            fresh_names = [ticker for ticker in self.tickers
                           if ticker in self.last_bar
                           and ticker not in self.holdings]
            if fresh_names:
                def appeal(ticker):
                    quality = self.dip_quality(ticker) \
                        or self.momentum_quality(ticker) or -9
                    return quality, ticker

                favourite = max(fresh_names, key=appeal)
                amount = min(self.smallest_order * 2,
                             self.cash_units, self.single_name_cap())
                amount = self.trim_for_impact(favourite, amount)
                if amount >= self.smallest_order:
                    return [self.make_buy(favourite, amount)]
        if self.bar_index >= 60 and self.holdings:
            smallest = min(
                self.holdings,
                key=lambda name: (self.position_value(
                    name, self.holdings[name][0]), name))
            return [self.make_sell(smallest, self.holdings[smallest][0])]
        return []

    # ----- one incoming batch -----

    def handle_batch(self, batch):
        self.bar_index = int(batch["seq"])
        for bar in batch.get("bars", []):
            ticker = bar["symbol"]
            close_integer = int(bar["c"])
            depth_levels = [int(level) for level in bar["c_depth"]]
            self.last_bar[ticker] = (close_integer, depth_levels)
            self.history[ticker].append(float(close_integer))

        account = batch["account"]
        self.cash_units = int(account["cash_quote_units"])
        self.equity_units = int(account["equity_quote_units"])
        refreshed = {row["symbol"]: (int(row["qty"]),
                                      int(row["cost_quote_units"]))
                     for row in account["positions"]}
        for ticker in refreshed:
            if ticker not in self.holdings:
                self.entry_bar[ticker] = self.bar_index
                self.already_trimmed.discard(ticker)
                self.high_water.pop(ticker, None)
        for ticker in list(self.entry_bar):
            if ticker not in refreshed:
                del self.entry_bar[ticker]
                self.high_water.pop(ticker, None)
                self.already_trimmed.discard(ticker)
        self.holdings = refreshed
        self.fill_count += sum(
            1 for fill in batch.get("fills", [])
            if fill.get("status") == "filled")

        if self.warmup_bars and self.bar_index < self.warmup_bars:
            return []
        order_limit = int(self.limits["max_orders_per_bar"])

        if not self.has_started:
            self.has_started = True
            if self.warmup_bars:
                orders, deferred = self.move_toward(self.desired_weights(), False)
                self.deferred_weights = deferred
                return orders[:order_limit]
            return self.starter_basket()[:order_limit]

        if self.deferred_weights is not None:
            weights = self.deferred_weights
            self.deferred_weights = None
            orders, _unused = self.move_toward(weights, False)
            return orders[:order_limit]

        exit_orders, exited = self.exit_decisions()
        is_pick_bar = (self.bar_index >= FIRST_PICK_BAR
                       and (self.bar_index - FIRST_PICK_BAR) % PICK_INTERVAL == 0)
        if is_pick_bar:
            weights = self.desired_weights()
            for ticker in exited:
                weights.pop(ticker, None)
            rebalance_orders, deferred = self.move_toward(
                weights, bool(exit_orders))
            if deferred is not None:
                self.deferred_weights = deferred
            return (exit_orders + rebalance_orders)[:order_limit]
        if exit_orders:
            return exit_orders[:order_limit]
        return self.minimum_trade_nudge()[:order_limit]


def run():
    bot = None
    stdout = sys.stdout
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        message = json.loads(line)
        message_kind = message.get("type")
        if message_kind == "hello":
            bot = PullbackBot(message)
        elif message_kind == "batch" and bot is not None:
            orders = bot.handle_batch(message)
            reply = {"type": "reply", "seq": message["seq"], "orders": orders}
            stdout.write(json.dumps(reply, separators=(",", ":")) + "\n")
            stdout.flush()
        elif message_kind == "done":
            return


if __name__ == "__main__":
    run()
