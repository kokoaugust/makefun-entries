// The token radar's model: one sealed snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling), adds the
// strongest pre-token protocols below the floor (the early rows a radar exists to find), and seats the
// largest live-token protocols beside them at the market's own value, flagged as live, so a reader can
// see what a launched token actually trades for next to what an unlaunched one might.
//
// Implied value is derived only from the snapshot's own figures, in four stated steps:
//
//   multiple   the category's own market-cap / TVL multiple: the median, over the snapshot's listed
//              protocols in the same category that record a market cap, of mcap_usd / tvl_usd. A
//              category with fewer than MIN_CATEGORY_SAMPLES listed protocols falls back to the
//              global median over every listed protocol in the snapshot.
//   base       tvl_usd x multiple. What this protocol's token would be worth if it were priced
//              exactly like the median listed protocol of its kind.
//   momentum   1 + clamp(change_7d, -50, 100) / 100 x 0.5: a protocol whose TVL grew 20% in a week
//              is priced 10% richer; one that halved is priced 25% cheaper. Unreported change is
//              neutral (factor 1).
//   maturity   0.75 + 0.45 x min(age_days, 1460) / 1460: the longer a protocol has run with no
//              token, the more of its value the model credits as durable rather than speculative.
//              An unreported listing date takes the neutral middle of the range, 0.975.
//   reach      1 + 0.04 x min(chains - 1, 6): each extra chain a protocol already serves adds 4%,
//              up to six, for the wider surface a launch would be priced on.
//
//   implied    max(1, round(base x momentum x maturity x reach)) for a pre-token protocol.
//
// A protocol that already records a token is not modelled: the market has priced it, so its implied
// value is its recorded market cap nudged by the same momentum term damped to a quarter strength,
// which keeps it within a few per cent of the market's own figure. No protocol name is ever
// special-cased: one function scores every row, and the dashboard states the model in full.
//
// Who is seated, and who is not. A protocol's token status comes from its record - a Gecko id or a
// symbol - never from the presence of a market cap alone. A protocol that records a token the
// snapshot carries no price for (a wrapped product of a traded token is the common case) is not a
// launch candidate and is not seated: there is no market figure to seat it at, and pricing its TVL
// like a launch would invent one. The early rows below the floor are chosen with the watchlist's
// own product exclusions - no bridges, liquid staking or restaking products, no exchange (CEX)
// entries, no versioned names, no wrapped or staked products, nothing named for an exchange -
// because those are products of tokens that already trade, not launches still to come; the floor
// itself is not applied, so early rows run far below $50,000,000 of TVL. Live comparables are
// seated only in the candidates' own value range, $10,000,000 to $750,000,000 of market cap: the
// snapshot's handful of billion-dollar tokens would fill the board's head and say nothing about
// the launches the radar exists to rank.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  min_category_samples: number;
  momentum_weight: number;
  momentum_floor: number;
  momentum_cap: number;
  live_momentum_weight: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_maturity: number;
  reach_per_chain: number;
  reach_max_extra_chains: number;
}

export const MODEL: ModelConstants = {
  min_category_samples: 3,
  momentum_weight: 0.5,
  momentum_floor: -50,
  momentum_cap: 100,
  live_momentum_weight: 0.25,
  maturity_floor: 0.75,
  maturity_range: 0.45,
  maturity_days: 1460,
  unknown_maturity: 0.975,
  reach_per_chain: 0.04,
  reach_max_extra_chains: 6,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by implied value. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the board carries beside the pre-token rows, by market cap. */
export const LIVE_ROWS = 32;

/** The market-cap range a live comparable is seated in: the candidates' own value range. */
export const LIVE_MIN_MCAP = 10_000_000;
export const LIVE_MAX_MCAP = 750_000_000;

/** Categories the watchlist's rule treats as products of traded tokens, never as launches. */
export const PRODUCT_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** Exchange names a launch candidate's name never begins with (the watchlist's rule). */
export const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** A version marker at the end of a name: a space, then V2, v2, 2.0 or the like. */
export const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/**
 * Whether a pre-token protocol below the floor is a launch candidate for the early rows: the
 * watchlist's product exclusions, without its floor. The watchlist's own rows are always seated.
 */
export function isLaunchCandidate(p: SnapshotProtocol): boolean {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return false;
  return true;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStrOrNull = (v: unknown): v is string | null => typeof v === 'string' || v === null;
const isNumOrNull = (v: unknown): v is number | null => v === null || isNum(v);

/** Parse and shape-check the sealed snapshot; the ten fields of a protocol are checked one by one. */
export function parseSnapshot(text: string): Snapshot {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new SnapshotError('the snapshot is not JSON');
  }
  if (!isRecord(doc)) throw new SnapshotError('the snapshot is not an object');
  if (typeof doc.as_of !== 'string' || typeof doc.source !== 'string' || !isNum(doc.floor_usd)) {
    throw new SnapshotError('the snapshot lacks as_of, source or floor_usd');
  }
  if (!Array.isArray(doc.protocols) || !Array.isArray(doc.watchlist)) {
    throw new SnapshotError('the snapshot lacks protocols or watchlist');
  }
  const protocols: SnapshotProtocol[] = doc.protocols.map((raw, i) => {
    if (!isRecord(raw)) throw new SnapshotError(`protocols[${i}] is not an object`);
    const { slug, name, category, chains, tvl_usd, change_7d, mcap_usd, listed_at, gecko_id, symbol } = raw;
    if (typeof slug !== 'string' || typeof name !== 'string' || !isStrOrNull(category)) {
      throw new SnapshotError(`protocols[${i}] has a bad slug, name or category`);
    }
    if (!Array.isArray(chains) || chains.some((c) => typeof c !== 'string')) {
      throw new SnapshotError(`protocols[${i}] has bad chains`);
    }
    if (!isNum(tvl_usd) || !isNumOrNull(change_7d) || !isNumOrNull(mcap_usd)) {
      throw new SnapshotError(`protocols[${i}] has bad figures`);
    }
    if (!isStrOrNull(listed_at) || !isStrOrNull(gecko_id) || !isStrOrNull(symbol)) {
      throw new SnapshotError(`protocols[${i}] has bad token fields`);
    }
    return { slug, name, category, chains: chains as string[], tvl_usd, change_7d, mcap_usd, listed_at, gecko_id, symbol };
  });
  const watchlist = doc.watchlist.map((s, i) => {
    if (typeof s !== 'string') throw new SnapshotError(`watchlist[${i}] is not a slug`);
    return s;
  });
  return { as_of: doc.as_of, source: doc.source, floor_usd: doc.floor_usd, protocols, watchlist };
}

/** A protocol records a token when the snapshot carries a Gecko id or a symbol for it. */
export const recordsToken = (p: SnapshotProtocol): boolean => p.gecko_id !== null || p.symbol !== null;

/** Whole days from a protocol's listing day to the snapshot's day; null when either is unreported. */
export function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const from = Date.parse(`${listedAt}T00:00:00Z`);
  const to = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.max(0, Math.floor((to - from) / DAY_MS));
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** One category's listed multiple: the median mcap/TVL of its listed protocols, and how many there are. */
export interface CategoryMultiple {
  category: string;
  multiple: number;
  samples: number;
}

/** Every category's multiple, from the snapshot's listed protocols alone, plus the global fallback. */
export interface MultipleTable {
  byCategory: Map<string, CategoryMultiple>;
  global: number;
  globalSamples: number;
}

/** Derive the multiples: a category speaks for itself at MIN_CATEGORY_SAMPLES listed protocols or more. */
export function deriveMultiples(snapshot: Snapshot): MultipleTable {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    all.push(ratio);
    if (p.category !== null) {
      const list = ratios.get(p.category) ?? [];
      list.push(ratio);
      ratios.set(p.category, list);
    }
  }
  if (all.length === 0) throw new SnapshotError('the snapshot lists no protocol with a market cap: no multiple can be derived');
  const byCategory = new Map<string, CategoryMultiple>();
  for (const [category, list] of ratios) {
    if (list.length >= MODEL.min_category_samples) {
      byCategory.set(category, { category, multiple: median(list), samples: list.length });
    }
  }
  return { byCategory, global: median(all), globalSamples: all.length };
}

/** The momentum factor of a 7-day TVL change at a given weight; unreported change is neutral. */
function momentumFactor(change7d: number | null, weight: number): number {
  if (change7d === null) return 1;
  return 1 + (clamp(change7d, MODEL.momentum_floor, MODEL.momentum_cap) / 100) * weight;
}

/** One protocol's scored value and the full breakdown the dashboard shows for it. */
export interface Scored {
  implied_value_usd: number;
  token_status: 'pre-token' | 'live' | 'unpriced';
  age_days: number | null;
  multiple: number;
  multiple_source: 'category' | 'global' | 'market';
  multiple_samples: number;
  base_value_usd: number;
  momentum_multiplier: number;
  maturity_multiplier: number;
  reach_multiplier: number;
}

/** Score one protocol with the model stated at the head of this file. */
export function scoreProtocol(p: SnapshotProtocol, table: MultipleTable, asOf: string): Scored {
  const age = ageDays(p.listed_at, asOf);
  if (recordsToken(p) && p.mcap_usd !== null && p.mcap_usd > 0) {
    const momentum = momentumFactor(p.change_7d, MODEL.live_momentum_weight);
    return {
      implied_value_usd: Math.max(1, Math.round(p.mcap_usd * momentum)),
      token_status: 'live',
      age_days: age,
      multiple: p.tvl_usd > 0 ? p.mcap_usd / p.tvl_usd : 0,
      multiple_source: 'market',
      multiple_samples: 1,
      base_value_usd: p.mcap_usd,
      momentum_multiplier: momentum,
      maturity_multiplier: 1,
      reach_multiplier: 1,
    };
  }
  const own = p.category !== null ? table.byCategory.get(p.category) : undefined;
  const multiple = own !== undefined ? own.multiple : table.global;
  const base = p.tvl_usd * multiple;
  const momentum = momentumFactor(p.change_7d, MODEL.momentum_weight);
  const maturity =
    age === null
      ? MODEL.unknown_maturity
      : MODEL.maturity_floor + (Math.min(age, MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
  const reach = 1 + MODEL.reach_per_chain * Math.min(Math.max(p.chains.length - 1, 0), MODEL.reach_max_extra_chains);
  return {
    implied_value_usd: Math.max(1, Math.round(base * momentum * maturity * reach)),
    token_status: recordsToken(p) ? 'unpriced' : 'pre-token',
    age_days: age,
    multiple,
    multiple_source: own !== undefined ? 'category' : 'global',
    multiple_samples: own !== undefined ? own.samples : table.globalSamples,
    base_value_usd: Math.round(base),
    momentum_multiplier: momentum,
    maturity_multiplier: maturity,
    reach_multiplier: reach,
  };
}

// ---------------------------------------------------------------- farm plans
//
// Every row carries a farm plan: concrete steps with a cost and a time, generated from the protocol's
// own snapshot facts (its category's core action, the chains it serves by name, its size tier) and
// varied by a stable hash of its slug, so two protocols of a kind read alike in shape but never word
// for word. The generator invents no program names, no points and no dates: it tells the reader to
// use the product, on named chains, over time, which is what launch allocations have rewarded.

/** A stable FNV-1a hash of a slug: the same slug always picks the same template variants. */
function hashSlug(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h = Math.imul(h ^ slug.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

const L2_CHAINS = new Set([
  'Arbitrum', 'Base', 'Optimism', 'OP Mainnet', 'Polygon', 'Polygon zkEVM', 'zkSync Era', 'Linea',
  'Scroll', 'Mantle', 'Blast', 'Mode', 'Taiko', 'Starknet', 'BSC', 'Avalanche', 'Gnosis', 'Fantom',
]);

/** What one transaction costs on a chain, in words a reader can budget with. */
function gasWording(chain: string): string {
  if (chain === 'Ethereum') return 'Ethereum mainnet gas, about $4-$20 a transaction at quiet times';
  if (chain === 'Solana') return 'Solana network fees of a few cents a transaction';
  if (L2_CHAINS.has(chain)) return `${chain} gas, usually well under $0.50 a transaction`;
  return `${chain} gas, typically a dollar or two a transaction`;
}

/** A protocol's size in words, from its TVL alone. */
function tierWording(tvl: number): string {
  if (tvl >= 1_000_000_000) return 'one of the largest protocols in its category';
  if (tvl >= 100_000_000) return 'a large, established protocol';
  if (tvl >= 10_000_000) return 'a mid-sized protocol';
  return 'an early, small protocol';
}

type FarmGroup = 'lending' | 'dex' | 'yield' | 'bridge' | 'staking' | 'rwa' | 'chain' | 'generic';

/** The farm group a snapshot category belongs to; unlisted categories take the generic plan. */
function farmGroup(category: string | null): FarmGroup {
  switch (category) {
    case 'Lending':
    case 'CDP':
    case 'CDP Manager':
    case 'Uncollateralized Lending':
    case 'Collateral Markets':
    case 'Collateral Management':
      return 'lending';
    case 'Dexs':
    case 'Derivatives':
    case 'Options':
    case 'Options Vault':
    case 'Synthetics':
    case 'Interest Rate Derivatives':
      return 'dex';
    case 'Yield':
    case 'Yield Aggregator':
    case 'Leveraged Farming':
    case 'Farm':
    case 'Liquidity Manager':
    case 'Basis Trading':
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
    case 'Indexes':
      return 'yield';
    case 'Bridge':
    case 'Cross Chain Bridge':
    case 'Canonical Bridge':
      return 'bridge';
    case 'Liquid Staking':
    case 'Restaking':
    case 'Liquid Restaking':
    case 'Staking Pool':
    case 'Restaked BTC':
    case 'Anchor BTC':
    case 'Decentralized BTC':
      return 'staking';
    case 'RWA':
      return 'rwa';
    case 'Chain':
      return 'chain';
    default:
      return 'generic';
  }
}

/** The facts a farm plan is written from. */
interface FarmCtx {
  name: string;
  chain1: string;
  chain2: string | null;
  chainCount: number;
  gas1: string;
  gas2: string | null;
  tier: string;
}

type StepFn = (c: FarmCtx) => string;

/** The opening step of a pre-token plan: arrive, connect, make one real transaction. */
const SETUP_STEPS: StepFn[] = [
  (c) => `Open ${c.name}'s app and connect a wallet on ${c.chain1}, its deepest market, then make one small real transaction so the address has genuine history with the protocol. Cost: ${c.gas1}. Time: about 15 minutes.`,
  (c) => `Start where ${c.name} is most active, on ${c.chain1}: connect a wallet in the app and complete a first deposit or trade at a size you can leave alone for months. Cost: ${c.gas1}. Time: 10 to 20 minutes.`,
];

/** The opening step of a live-token plan: keep using the product; later seasons reward it. */
const LIVE_STEPS: StepFn[] = [
  (c) => `${c.name}'s token already trades, so farm the next season instead: use the product on ${c.chain1} with the same wallet each week, and stake or vote with the token where the app offers it. Cost: ${c.gas1}. Time: 15 minutes to set up.`,
];

/** The two core actions of each farm group, each in two wordings. */
const GROUP_STEPS: Record<FarmGroup, StepFn[]> = {
  lending: [
    (c) => `Supply a blue-chip asset - ETH or a major stablecoin - into ${c.name}'s main market on ${c.chain1} and leave it supplied; continuous lender balances are what launch allocations usually measure. Cost: ${c.gas1}, plus the capital supplied. Time: 10 minutes, then it runs itself.`,
    (c) => `Borrow a modest amount against that supply, keeping the health factor above 2, and repay after a few days, so the address shows both sides of the market and not a single deposit. Cost: the interest for the days borrowed, usually a few dollars. Time: 5 minutes to open, 5 to close.`,
    (c) => `Roll the supplied position across at least two of ${c.name}'s markets or asset types rather than sitting in one, which reads as real use of the whole product. Cost: ${c.gas1} per move. Time: 10 minutes a move, monthly.`,
  ],
  dex: [
    (c) => `Trade on ${c.name} steadily rather than once: a few swaps a week in its main pairs on ${c.chain1} builds the regular volume pattern launch programs tend to measure. Cost: swap fees plus ${c.gas1}. Time: 5 minutes a session.`,
    (c) => `Provide liquidity to one of ${c.name}'s top pools and keep the position open across weekly checkpoints instead of farming in and out inside a day. Cost: ${c.gas1} to open and close, plus impermanent-loss risk on the pair. Time: 15 minutes to open.`,
    (c) => `Use one advanced feature - a limit order, a leverage setting or a vault - so the address is a full user of the product, not only a swapper. Cost: ${c.gas1}. Time: 10 minutes.`,
  ],
  yield: [
    (c) => `Deposit into ${c.name}'s flagship vault or strategy on ${c.chain1} and leave the position untouched for at least a full month; time held is the signal most launch allocations weigh heaviest. Cost: ${c.gas1} in and out. Time: 10 minutes.`,
    (c) => `Roll the yield the position earns back into ${c.name} instead of withdrawing it, so the address compounds inside the protocol month after month. Cost: ${c.gas1} per roll. Time: 5 minutes, monthly.`,
    (c) => `Split a second, smaller deposit across another of ${c.name}'s strategies so the address uses more of the product than its front page. Cost: ${c.gas1}. Time: 10 minutes.`,
  ],
  bridge: [
    (c) => `Bridge a working amount from Ethereum to ${c.chain1} through ${c.name} and put the funds to use on the far side instead of bridging straight back. Cost: the bridge fee plus gas on both chains. Time: 10 to 30 minutes for the transfer to land.`,
    (c) => `Cross back the other way a few weeks later with a different asset, so the address reads as a real user of the route rather than a one-off. Cost: the bridge fee plus gas on both chains. Time: 10 to 30 minutes.`,
    (c) => `Keep a small balance parked on the far chain and bridge top-ups through ${c.name} as you need them, building a history of crossings over months. Cost: the bridge fee per crossing. Time: minutes each.`,
  ],
  staking: [
    (c) => `Stake through ${c.name} on ${c.chain1} and hold the receipt token in the same wallet; unstaking and restaking resets the holding history that snapshots read. Cost: ${c.gas1}. Time: 10 minutes.`,
    (c) => `Put the staking receipt to work in one integration ${c.name} lists - a lending market or a vault - stacking a second protocol's activity on the same capital. Cost: ${c.gas1} per move. Time: 15 minutes.`,
    (c) => `Add to the stake on a monthly cadence, even small amounts, so the position grows steadily rather than arriving in one lump. Cost: ${c.gas1} per top-up. Time: 5 minutes a month.`,
  ],
  rwa: [
    (c) => `Complete ${c.name}'s onboarding, including identity checks if the app asks, then make a first allocation, even a small one; verified accounts are the ones a launch can actually distribute to. Cost: any product minimum, plus ${c.gas1}. Time: 20 to 30 minutes with documents ready.`,
    (c) => `Hold the position through a full distribution or reporting cycle instead of exiting early, and keep the account active with a monthly sign-in and review. Cost: none beyond the allocation itself. Time: 5 minutes a month.`,
    (c) => `Read the asset reports ${c.name} publishes for holders and answer any holder survey; issuers keep engaged, verified holders at the front of later offers. Cost: none. Time: 15 minutes a quarter.`,
  ],
  chain: [
    (c) => `Bridge a small amount onto ${c.name}'s chain and use two or three of its native apps in the first week, so the address is an early active wallet on the network itself. Cost: the bridge fee plus small gas on the new chain. Time: about 30 minutes.`,
    (c) => `Keep a balance and a weekly cadence on the chain - a swap, a mint or a vote - instead of one burst of activity on a single day. Cost: a few dollars of gas a month. Time: 5 minutes a week.`,
    (c) => `Run one transaction through the chain's own bridge or faucet route back to Ethereum and return, so the address appears on both sides of the network's own tooling. Cost: bridge fees plus gas. Time: 20 minutes.`,
  ],
  generic: [
    (c) => `Use ${c.name}'s core product on ${c.chain1} the way a real user would: a first transaction this week, then a repeat visit every week, not a single one-off touch. Cost: ${c.gas1}. Time: 10 minutes to start.`,
    (c) => `Grow the position or usage slowly over a quarter - ${c.name} is ${c.tier}, and steady growth reads far better than one large day. Cost: ${c.gas1} per visit. Time: 5 minutes a week.`,
    (c) => `Try the product's second feature as well as its main one, so the address is a full user rather than a single-action visitor. Cost: ${c.gas1}. Time: 15 minutes.`,
  ],
};

/** The closing steps every plan shares: hold through checkpoints, and show up in the community. */
const HOLD_STEP: StepFn = (c) =>
  `Hold the position across checkpoint-style reviews: look in monthly, top up after quiet spells, and never empty the account to zero, since a zeroed address reads as an exited farmer. Cost: none. Time: 5 minutes a month.`;
const COMMUNITY_STEP: StepFn = (c) =>
  `Join ${c.name}'s Discord and governance forum under the same identity, read the launch and tokenomics threads, and vote in any governance poll that opens. Cost: none. Time: 20 minutes to set up, minutes after.`;
const MULTICHAIN_STEP: StepFn = (c) =>
  `Repeat your main activity on ${c.chain2} as well: ${c.name} serves ${c.chainCount} chains, and an address active on two of them is far harder to mistake for a throwaway than a single touch. Cost: ${c.gas2}. Time: 15 minutes.`;

/** One protocol's farm plan: 5 steps, 6 when it serves a second chain worth repeating on. */
export function farmSteps(p: SnapshotProtocol, scored: Scored): string[] {
  const h = hashSlug(p.slug);
  const chain1 = p.chains[0] ?? 'Ethereum';
  const chain2 = p.chains.length > 1 ? p.chains[1]! : null;
  const ctx: FarmCtx = {
    name: p.name,
    chain1,
    chain2,
    chainCount: p.chains.length,
    gas1: gasWording(chain1),
    gas2: chain2 !== null ? gasWording(chain2) : null,
    tier: tierWording(p.tvl_usd),
  };
  const group = GROUP_STEPS[farmGroup(p.category)];
  const first = group[h % group.length]!;
  const second = group[(h + 1) % group.length]!;
  const steps: string[] = [
    scored.token_status === 'live' ? LIVE_STEPS[0]!(ctx) : SETUP_STEPS[h % SETUP_STEPS.length]!(ctx),
    first(ctx),
    second(ctx),
  ];
  if (chain2 !== null && scored.token_status === 'pre-token') steps.push(MULTICHAIN_STEP(ctx));
  steps.push(HOLD_STEP(ctx), COMMUNITY_STEP(ctx));
  return steps.filter((s) => {
    const n = s.trim().length;
    return n >= 20 && n <= 600;
  });
}

// ---------------------------------------------------------------- the board

/** One row of board.json: the ranked board's row, with the model's working shown. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token' | 'live';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    multiple: number;
    multiple_source: 'category' | 'global' | 'market';
    multiple_samples: number;
    base_value_usd: number;
    momentum_multiplier: number;
    maturity_multiplier: number;
    reach_multiplier: number;
  };
  farm_steps: string[];
}

/** The dashboard's view of one row: the board row's display fields, nothing else. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  symbol: string | null;
  token_status: 'pre-token' | 'live';
  watchlist: boolean;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  multiple: number;
  multiple_source: 'category' | 'global' | 'market';
  momentum_multiplier: number;
  maturity_multiplier: number;
  reach_multiplier: number;
  farm_steps: string[];
}

/** Everything the dashboard needs: the board, the multiples it was priced with, and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  protocol_count: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_multiple: number;
  global_samples: number;
  multiples: CategoryMultiple[];
  rows: RadarRow[];
}

/** Value order: implied value down, then TVL down, then slug up, so two runs write the same bytes. */
function byValue(a: { implied: number; tvl: number; slug: string }, b: { implied: number; tvl: number; slug: string }): number {
  return b.implied - a.implied || b.tvl - a.tvl || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
}

/** Build the board and the dashboard's data from one snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const table = deriveMultiples(snapshot);
  const watch = new Set(snapshot.watchlist);
  const scored = snapshot.protocols.map((p) => ({ p, s: scoreProtocol(p, table, snapshot.as_of) }));

  const preToken = scored.filter((r) => r.s.token_status === 'pre-token');
  const onWatch = preToken.filter((r) => watch.has(r.p.slug));
  const early = preToken
    .filter((r) => !watch.has(r.p.slug) && isLaunchCandidate(r.p))
    .sort((a, b) => byValue({ implied: a.s.implied_value_usd, tvl: a.p.tvl_usd, slug: a.p.slug }, { implied: b.s.implied_value_usd, tvl: b.p.tvl_usd, slug: b.p.slug }))
    .slice(0, EARLY_ROWS);
  const live = scored
    .filter((r) => r.s.token_status === 'live' && (r.p.mcap_usd ?? 0) >= LIVE_MIN_MCAP && (r.p.mcap_usd ?? 0) <= LIVE_MAX_MCAP)
    .sort((a, b) => (b.p.mcap_usd ?? 0) - (a.p.mcap_usd ?? 0) || (a.p.slug < b.p.slug ? -1 : 1))
    .slice(0, LIVE_ROWS);

  const chosen = [...onWatch, ...early, ...live].sort((a, b) =>
    byValue({ implied: a.s.implied_value_usd, tvl: a.p.tvl_usd, slug: a.p.slug }, { implied: b.s.implied_value_usd, tvl: b.p.tvl_usd, slug: b.p.slug }),
  );

  const board: BoardRow[] = chosen.map((r, i) => ({
    rank: i + 1,
    slug: r.p.slug,
    name: r.p.name,
    category: r.p.category,
    chains: r.p.chains,
    tvl_usd: r.p.tvl_usd,
    change_7d: r.p.change_7d,
    mcap_usd: r.p.mcap_usd,
    listed_at: r.p.listed_at,
    gecko_id: r.p.gecko_id,
    symbol: r.p.symbol,
    token_status: r.s.token_status === 'live' ? 'live' : 'pre-token',
    watchlist: watch.has(r.p.slug),
    age_days: r.s.age_days,
    implied_value_usd: r.s.implied_value_usd,
    model: {
      multiple: r.s.multiple,
      multiple_source: r.s.multiple_source,
      multiple_samples: r.s.multiple_samples,
      base_value_usd: r.s.base_value_usd,
      momentum_multiplier: r.s.momentum_multiplier,
      maturity_multiplier: r.s.maturity_multiplier,
      reach_multiplier: r.s.reach_multiplier,
    },
    farm_steps: farmSteps(r.p, r.s),
  }));

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: MODEL,
    model_version: MODEL_VERSION,
    protocol_count: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early.length,
    live_size: live.length,
    global_multiple: table.global,
    global_samples: table.globalSamples,
    multiples: [...table.byCategory.values()].sort((a, b) => b.samples - a.samples || (a.category < b.category ? -1 : 1)),
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      mcap_usd: r.mcap_usd,
      symbol: r.symbol,
      token_status: r.token_status,
      watchlist: r.watchlist,
      listed_at: r.listed_at,
      age_days: r.age_days,
      implied_value_usd: r.implied_value_usd,
      multiple: r.model.multiple,
      multiple_source: r.model.multiple_source,
      momentum_multiplier: r.model.momentum_multiplier,
      maturity_multiplier: r.model.maturity_multiplier,
      reach_multiplier: r.model.reach_multiplier,
      farm_steps: r.farm_steps,
    })),
  };
  return { board, radar };
}

/** The dashboard's data as a script: window.RADAR, with no closing tag able to hide in a string. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar).replaceAll('</', '<\\/')};\n`;
}

/** The first reason the gate would refuse this board, or null when the board is valid. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100 to 4000`;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < byRank.length; i++) {
    const row = byRank[i]!;
    if (row.rank !== i + 1) return `ranks are not exactly 1 to ${byRank.length}: rank ${row.rank} sits at place ${i + 1}`;
    if (!known.has(row.slug)) return `${row.slug} is not one of the snapshot's protocols`;
    if (seen.has(row.slug)) return `${row.slug} appears twice`;
    seen.add(row.slug);
    if (typeof row.name !== 'string' || row.name.length === 0) return `${row.slug} has no name`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0 || row.implied_value_usd > 100_000_000_000_000) {
      return `${row.slug} has an implied value outside the gate's range`;
    }
    if (i > 0 && row.implied_value_usd > byRank[i - 1]!.implied_value_usd) {
      return `implied value rises at rank ${row.rank} (${row.slug})`;
    }
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `${row.slug} holds ${Array.isArray(row.farm_steps) ? row.farm_steps.length : 0} farm steps, outside 3 to 12`;
    }
    for (const step of row.farm_steps) {
      const n = typeof step === 'string' ? step.trim().length : 0;
      if (n < 20 || n > 600) return `${row.slug} holds a farm step of ${n} characters, outside 20 to 600`;
    }
  }
  if (board.length > 1 && board.every((r) => r.implied_value_usd === board[0]!.implied_value_usd)) {
    return 'every implied value is the same: a board that ranks nothing by value is not a ranking';
  }
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `the watchlist's ${slug} is missing from the board`;
  }
  return null;
}
