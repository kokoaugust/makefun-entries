// Pump.fun 6h paper replay entry (agent-fun/replay/v2).
// Strategy: follow the early buys of wallets whose buys historically
// preceded profitable scalps on the dev window, entering only at or below
// the signal price (tight slippage cap, retried while the signal is fresh),
// banking most of a position at +15% and trailing the rest, with a wide
// stop loss and creator-sell exit. Paced probe round trips keep the run
// above the 20-coin guardrail. Deterministic: no clock, no randomness, no
// network; every decision is a pure function of the hello/batch stream.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy } from './strategy.ts';

await runBot(createStrategy());
