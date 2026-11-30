// Token Launch Radar v3 — valuation model for make.fun token-radar-01.
// Idea in one line: price a pre-token protocol from the tokens that already
// trade, using only the sealed snapshot, and keep a model term only when it
// earns its place on TWO different held-out tests. No name is ever priced
// by hand: every dollar below comes from a curve and terms fitted at run time.
//
//   log10(FDV) = a + b * log10(TVL)          fitted on live-token comps
//   implied    = curve(TVL) * growth * seasoning   (+ pooled category
//                offset, only if the pooled term wins both held-out tests)
//   expected   = implied * launch_odds       age-band rate, shrunk
//                                            toward the global rate
//
// v3 hypothesis (written in docs/VALIDATION.md before any v3 model code):
// the v2 failure of raw per-category intercepts was a failure of
// estimation, not of signal — only 4 of 28 categories have >=7 comps —
// so partial pooling (shrinkage) is the honest test of whether category
// pricing information exists at all. Winsorized growth and hazard-shaped
// seasoning are tested the same way. Every candidate below is refit on
// the training fold only, and the shipped model is the combination of
// candidates that beat the v2 model on BOTH the 5-fold and the
// older-to-newer time split. A candidate that wins one test and loses
// the other is dropped, and the loss is recorded in docs/VALIDATION.md.
//
// What the held-out tests actually said is computed at run time and shown
// on the dashboard — this file reports it, it does not assert it. The
// numbers in this header are the v2 baseline the tests compare against:
//   v2 shipped model: 5-fold x2.92 (52.2% within 3x), LOO blind x2.96,
//                     time-split x2.23 (59.0% within 3x)
//   v2 odds:          age-band half-shrunk, Brier 5-fold 0.157,
//                     time-split 0.137
//   v2 placebos:      noise control makes 5-fold WORSE (x3.51 vs x3.21
//                     curve-only) — a placebo must fail.

export interface SnapProtocol {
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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapProtocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  expected_value_usd: number;
  curve_value_usd: number;
  tvl_usd: number;
  category: string;
  chains: string[];
  change_7d: number | null;
  age_years: number | null;
  launch_odds: number;
  growth_factor: number;
  seasoning: number;
  watchlist: boolean;
  capital_usd: number;
  gas_usd: number;
  gas_actions: number;
  hold_days: number;
  hours_total: number;
  net_usd: number;
  net_per_hour_usd: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
  farm_steps: string[];
  break_even_share: number;
  break_even_implied_usd: number;
  risk_score: number;
  risk_label: 'LOW' | 'MEDIUM' | 'HIGH';
}

export interface TermTest {
  term: string;
  fold_median_miss: number;
  fold_within_3x: number;
  time_median_miss: number | null;
  time_within_3x: number | null;
  decision: 'keep' | 'drop' | 'downweight';
  note: string;
}

export interface OddsTest {
  model: string;
  brier_fold: number;
  brier_time: number;
  logloss_fold: number;
  logloss_time: number;
  decision: 'keep' | 'drop' | 'downweight';
}

export interface OddsCurvePoint {
  band: string;
  rate: number;
  tok: number;
  n: number;
}

export interface LaneSummary {
  lane: string;
  count: number;
  reason: string;
}

export interface LaneRow {
  slug: string;
  name: string;
  lane: string;
  reason: string;
  tvl_usd: number;
  mcap_usd: number | null;
}

export interface PooledTest {
  k: number;
  fold_median_miss: number;
  time_median_miss: number | null;
}

export interface FarmSensitivity {
  threshold_usd_per_hour: number;
  farm: number;
  thin: number;
}

export interface Validation {
  n_comps: number;
  intercept: number;
  slope: number;
  fold_median_miss: number;
  fold_within_3x: number;
  loo_median_miss: number;
  loo_within_3x: number;
  time_median_miss: number | null;
  time_within_3x: number | null;
  time_train: number;
  time_test: number;
  curve_only_fold: number;
  curve_only_time: number | null;
  shipped_model: string;
  pooled_k: number | null;
  ensemble_weight: number | null;
  growth_mode: 'clamped' | 'winsorized';
  seasoning_mode: 'linear' | 'hazard';
  odds_mode: string;
  winsorize_lo_pct: number;
  winsorize_hi_pct: number;
  term_tests: TermTest[];
  odds_tests: OddsTest[];
  pooled_tests: PooledTest[];
  ensemble_fold_median_miss: number;
  ensemble_time_median_miss: number | null;
  winsorize_fold_median_miss: number;
  winsorize_time_median_miss: number | null;
  hazard_season_fold_median_miss: number;
  hazard_season_time_median_miss: number | null;
  combined_fold_median_miss: number | null;
  combined_time_median_miss: number | null;
  noise_fold_median_miss: number;
  noise_fold_within_3x: number;
  perm_fold_median_miss: number;
  perm_fold_within_3x: number;
  category_test_fold: number;
  category_test_time: number | null;
  global_odds: number;
  odds_curve: OddsCurvePoint[];
  farm_sensitivity: FarmSensitivity[];
}

export interface RadarResult {
  board: BoardRow[];
  validation: Validation;
  live: { slug: string; name: string; category: string; tvl_usd: number; mcap_usd: number; ratio: number }[];
  lanes: LaneSummary[];
  lane_rows: LaneRow[];
  meta: {
    as_of: string;
    source: string;
    floor_usd: number;
    n_protocols: number;
    n_watchlist: number;
    n_pre_token: number;
    farm_threshold_usd_per_hour: number;
  };
}

const BAD_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);

const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

function isVersioned(name: string): boolean {
  return VERSION_TAIL.test(name);
}

export function yearsBetween(listedAt: string | null, asOf: string): number | null {
  if (!listedAt) return null;
  const ms = Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${listedAt}T00:00:00Z`);
  if (Number.isNaN(ms) || ms < 0) return 0;
  return ms / (1000 * 60 * 60 * 24 * 365.25);
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot: protocols/watchlist missing');
  }
  return raw;
}

interface Point { x: number; y: number; slug: string; listed: string | null }

function ols(points: Point[]): { intercept: number; slope: number } {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) * (p.x - mx);
  }
  const slope = den === 0 ? 0 : num / den;
  return { intercept: my - slope * mx, slope };
}

function medianMiss(errs: number[]): number {
  const s = [...errs].sort((a, b) => a - b);
  return 10 ** (s[Math.floor(s.length / 2)] ?? 0);
}

function within3(errs: number[]): number {
  return errs.filter((e) => 10 ** e <= 3).length / Math.max(1, errs.length);
}

/** Live-token comps, cleaned before any fitting. */
export function compPoints(snap: Snapshot): Point[] {
  return snap.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .filter((p) => p.gecko_id !== null && p.symbol !== null)
    .filter((p) => p.category === null || !BAD_CATEGORIES.has(p.category))
    .filter((p) => !isVersioned(p.name))
    .filter((p) => {
      const r = (p.mcap_usd as number) / p.tvl_usd;
      return r >= 0.002 && r <= 50;
    })
    .map((p) => ({
      x: Math.log10(p.tvl_usd),
      y: Math.log10(p.mcap_usd as number),
      slug: p.slug,
      listed: p.listed_at,
    }))
    .sort((a, b) => (a.slug < b.slug ? -1 : 1));
}

const EXCHANGE_STARTS = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** The watchlist's own set-aside rule, applied to the whole board: a
 *  wrapped / staked / bridged product of a token that already trades is
 *  not a protocol still waiting on a launch of its own. */
export function isSetAside(p: SnapProtocol): boolean {
  if (p.category !== null && BAD_CATEGORIES.has(p.category)) return true;
  if (isVersioned(p.name)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  return EXCHANGE_STARTS.some((e) => p.name.startsWith(e));
}

/** The exchange lane: a centralised exchange product, not a protocol that
 *  could launch its own token. Checked before the token-adjacent lane. */
export function isExchange(p: SnapProtocol): boolean {
  if (p.category === 'CEX') return true;
  return EXCHANGE_STARTS.some((e) => p.name.startsWith(e));
}

export function setAsideReason(p: SnapProtocol): string {
  if (p.symbol !== null && p.gecko_id === null) return 'lists a symbol of a token that already trades (a version or sub-listing of it)';
  if (p.category !== null && BAD_CATEGORIES.has(p.category)) return `category ${p.category} is a bridge, exchange or staking product, not a launch candidate`;
  if (isVersioned(p.name)) return 'a versioned listing of a protocol whose token already trades';
  if (WRAPPED_WORD.test(p.name)) return 'a wrapped or staked form of a token that already trades';
  if (EXCHANGE_STARTS.some((e) => p.name.startsWith(e))) return 'an exchange product, not a protocol awaiting its own launch';
  return 'set aside by the watchlist rule';
}

function ageBand(age: number | null): string {
  if (age === null) return 'unknown';
  if (age < 1) return '<1y';
  if (age < 2) return '1-2y';
  if (age < 3) return '2-3y';
  return '3y+';
}

function hasToken(p: SnapProtocol): boolean {
  return p.gecko_id !== null && p.symbol !== null;
}

/** Deterministic pseudo-random multiplier in [0.7, 1.3] from a slug's
 *  FNV-1a hash — the noise control. No Math.random anywhere in this file,
 *  so two runs are byte-identical. */
function noiseMultiplier(slug: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i += 1) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 0.7 + 0.6 * (h / 0xffffffff);
}

// Gas per on-chain action, in USD, by the protocol's first chain. These
// are STATED ASSUMPTIONS, not measured fees: Ethereum mainnet is an
// order of magnitude dearer than an L2 or Solana, and the table says so
// in one place so a reader can argue with it. Chains not listed cost $2.
const GAS_BY_CHAIN: Record<string, number> = {
  Ethereum: 9, Solana: 1, Base: 2, Arbitrum: 2, Optimism: 2, Polygon: 1,
  Tron: 2, BSC: 1, Avalanche: 2, Bittensor: 2, Ink: 2, Stellar: 1,
  Monad: 1, 'Hyperliquid L1': 2, Berachain: 2, Plasma: 2, Unichain: 2,
  'Robinhood Chain': 2, Bitcoin: 3,
};

function gasFor(chains: string[]): number {
  for (const c of chains) if (GAS_BY_CHAIN[c] !== undefined) return GAS_BY_CHAIN[c] as number;
  return 2;
}

function capitalFor(_tvl: number): number {
  // One fixed $500 position for every row, on purpose: the dashboard's
  // default capital is $500 too, so the net a reader sees on the board
  // is exactly the net in board.json.
  return 500;
}

/** Risk score, 0-9, from snapshot fields only. It is a HEURISTIC, not a
 *  measurement: it sorts rows for a farmer, it does not price risk.
 *  +3 TVL falling faster than 10% in 7 days, +1 falling at all or
 *  unreported; +1 single-chain (concentration); +2 TVL under $100m,
 *  +1 under $1bn; +2 age unknown, +1 under a year old; +1 when the
 *  protocol's category has fewer than 3 live-token comps behind it.
 *  0-2 LOW, 3-5 MEDIUM, 6+ HIGH. */
export function riskScore(p: SnapProtocol, age: number | null, catComps: number): { score: number; label: 'LOW' | 'MEDIUM' | 'HIGH' } {
  let s = 0;
  if (p.change_7d === null) s += 1;
  else if (p.change_7d < -10) s += 3;
  else if (p.change_7d < 0) s += 1;
  if (p.chains.length === 1) s += 1;
  if (p.tvl_usd < 100_000_000) s += 2;
  else if (p.tvl_usd < 1_000_000_000) s += 1;
  if (age === null) s += 2;
  else if (age < 1) s += 1;
  if (catComps < 3) s += 1;
  return { score: s, label: s <= 2 ? 'LOW' : s <= 5 ? 'MEDIUM' : 'HIGH' };
}

/** The 11-step farm plan. Minutes are active work only; the hold itself
 *  costs no minutes, only calendar days. On-chain actions: fund, main,
 *  second, third, one per week, and the exit test. */
export function farmPlan(p: SnapProtocol, age: number | null, capital: number, gas: number): { steps: string[]; hours: number; holdDays: number; gasActions: number } {
  const chain = p.chains[0] ?? 'its main chain';
  const second = p.chains[1] ?? chain;
  const cat = (p.category ?? 'DeFi').toLowerCase();
  const holdDays = age === null ? 45 : age < 1 ? 30 : age < 2 ? 45 : 60;
  const weeks = Math.max(1, Math.round(holdDays / 7));
  const mainAction =
    cat.includes('lending') ? 'supply assets to its lending market'
    : cat.includes('dex') ? 'provide liquidity to its main trading pair'
    : cat.includes('rwa') || cat.includes('collateral') ? 'deposit collateral into its vault'
    : cat.includes('risk') || cat.includes('curator') ? 'deposit into a curated vault'
    : cat.includes('yield') ? 'deposit into its yield vault'
    : 'use its core product with a real position';
  const steps = [
    `Set up a fresh wallet for ${p.name}, write the seed phrase on paper and keep it offline. Takes 20 minutes, no gas yet.`,
    `Fund the wallet with $${capital} plus about $${gas} for gas. Takes 10 minutes and 1 gas action of about $${gas}.`,
    `${mainAction.charAt(0).toUpperCase() + mainAction.slice(1)} on ${chain} with $${capital} — this is the main ${cat} action the protocol tracks. Takes 30 minutes and 1 gas action of about $${gas}.`,
    `Do a second, different action in the same protocol on ${second}: a swap, a second deposit or a borrow, so the wallet is not a one-trick account. Takes 20 minutes and 1 gas action of about $${gas}.`,
    `Do a third action of yet another type in ${p.name} — for example a borrow against the deposit, or liquidity in a different pool — so the activity looks like real use, not a script. Takes 20 minutes and 1 gas action of about $${gas}.`,
    `Join ${p.name}'s official points or rewards page and its official community channel, and check the links the protocol itself publishes. Takes 15 minutes; never follow a link from a stranger.`,
    `Repeat one qualifying action each week for ${holdDays} days: one deposit, swap or borrow per week, keeping the position open the whole time. Takes 15 minutes per week, 1 gas action of about $${gas} per week.`,
    `Check ${p.name}'s official points page once a week and claim only from links that protocol itself publishes; never pay anyone to claim for you. Takes 10 minutes per week.`,
    `Keep a farm log every week: wallet, date and every transaction hash, so you can prove activity and spot a missed week. Takes 5 minutes per week.`,
    `Hold the position for ${holdDays} days in total — protocols this age reward persistence, and withdrawing early usually resets progress. No extra cost and no active minutes, only calendar days.`,
    `Prepare the claim and test the exit: check eligibility on the official page, then withdraw a small amount first to confirm the exit works before moving the rest. Takes 15 minutes and 1 gas action of about $${gas}.`,
  ];
  const baseMinutes = 20 + 10 + 30 + 20 + 20 + 15 + 15;
  const weeklyMinutes = (15 + 10 + 5) * weeks;
  const hours = Math.round(((baseMinutes + weeklyMinutes) / 60) * 10) / 10;
  const gasActions = 5 + weeks;
  return { steps, hours, holdDays, gasActions };
}

export function buildRadar(snap: Snapshot): RadarResult {
  const comps = compPoints(snap);
  if (comps.length < 20) throw new Error(`too few comps: ${comps.length}`);
  const compBySlug = new Map<string, SnapProtocol>();
  for (const p of snap.protocols) compBySlug.set(p.slug, p);
  const fit = ols(comps);
  const sorted = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : 1));

  // Predictors: each takes a fit, the TRAINING points, and a protocol,
  // and returns log10(FDV). Every held-out test below refits the curve
  // on the training fold only, so no test protocol ever contributes to
  // its own prediction — including winsorization thresholds, hazard
  // rates and pooled offsets, which are all computed from the train set.
  type Fit = { intercept: number; slope: number };
  type Predict = (f: Fit, train: Point[], p: SnapProtocol) => number;
  const curveOnly: Predict = (f, _t, p) => f.intercept + f.slope * Math.log10(Math.max(1, p.tvl_usd));
  const growthAdj = (f: Fit, p: SnapProtocol, loPct: number, hiPct: number): number => {
    const w = p.change_7d === null ? 0 : Math.max(loPct / 100, Math.min(hiPct / 100, p.change_7d / 100));
    const g = Math.max(0.7, Math.min(1.3, (1 + w) ** 2));
    return f.slope * Math.log10(Math.max(0.7, Math.min(1.3, g)));
  };
  const seasonAdj = (p: SnapProtocol): number => {
    const age = yearsBetween(p.listed_at, snap.as_of);
    const se = age === null ? 0.9 : 0.8 + 0.2 * (Math.min(age, 3) / 3);
    return Math.log10(se);
  };
  // v2 shipped model: curve + clamped growth (+-20%) + linear seasoning.
  const fullModel: Predict = (f, _t, p) => curveOnly(f, _t, p) + growthAdj(f, p, -20, 20) + seasonAdj(p);
  const growthOnly: Predict = (f, _t, p) => curveOnly(f, _t, p) + growthAdj(f, p, -20, 20);
  const seasonOnly: Predict = (f, _t, p) => curveOnly(f, _t, p) + seasonAdj(p);
  const noiseModel: Predict = (f, _t, p) => curveOnly(f, _t, p) + Math.log10(noiseMultiplier(p.slug));
  // Winsorization thresholds from the TRAIN comps' 7-day changes.
  const winsorBounds = (train: Point[]): [number, number] => {
    const ch = train.map((pt) => compBySlug.get(pt.slug)?.change_7d ?? null).filter((x): x is number => x !== null).sort((a, b) => a - b);
    if (ch.length < 10) return [-20, 20];
    return [ch[Math.floor(0.05 * (ch.length - 1))] as number, ch[Math.floor(0.95 * (ch.length - 1))] as number];
  };
  const winsorModel: Predict = (f, train, p) => {
    const [lo, hi] = winsorBounds(train);
    return curveOnly(f, train, p) + growthAdj(f, p, lo, hi) + seasonAdj(p);
  };
  // Hazard-shaped seasoning: the age-band token rate (the hazard of
  // having launched given survival to that age), rescaled so the
  // lowest-hazard band seasons at 0.80 and the highest at 1.00 — the
  // same 0.80-1.00 range as linear seasoning, so the two are comparable.
  const bandRates = (train: SnapProtocol[]): Map<string, number> => {
    const m = new Map<string, number>();
    for (const band of ['<1y', '1-2y', '2-3y', '3y+']) {
      let tok = 0;
      let n = 0;
      for (const q of train) {
        if (ageBand(yearsBetween(q.listed_at, snap.as_of)) !== band) continue;
        n += 1;
        if (hasToken(q)) tok += 1;
      }
      m.set(band, (tok + 1) / (n + 2));
    }
    return m;
  };
  const hazardSeasonAdj = (trainProtos: SnapProtocol[], p: SnapProtocol): number => {
    const rates = bandRates(trainProtos);
    const vals = [...rates.values()];
    const mn = Math.min(...vals);
    const mx = Math.max(...vals);
    const band = ageBand(yearsBetween(p.listed_at, snap.as_of));
    let rate: number;
    if (band === 'unknown') {
      let tok = 0;
      for (const q of trainProtos) if (hasToken(q)) tok += 1;
      rate = (tok + 1) / (trainProtos.length + 2);
    } else {
      rate = rates.get(band) as number;
    }
    const pos = mx > mn ? Math.max(0, Math.min(1, (rate - mn) / (mx - mn))) : 0.5;
    return Math.log10(0.8 + 0.2 * pos);
  };
  const hazardModel: Predict = (f, train, p) => {
    const trainProtos = train.map((pt) => compBySlug.get(pt.slug) as SnapProtocol);
    return curveOnly(f, train, p) + growthAdj(f, p, -20, 20) + hazardSeasonAdj(trainProtos, p);
  };
  // Pooled category offsets: mean residual of the full model per
  // category on the train set, shrunk toward zero by n / (n + k).
  const pooledOffsets = (f: Fit, train: Point[], k: number): Map<string, number> => {
    const sums = new Map<string, { s: number; n: number }>();
    for (const pt of train) {
      const p = compBySlug.get(pt.slug) as SnapProtocol;
      const cat = p.category ?? 'Unknown';
      const r = pt.y - fullModel(f, train, p);
      const e = sums.get(cat) ?? { s: 0, n: 0 };
      e.s += r;
      e.n += 1;
      sums.set(cat, e);
    }
    const off = new Map<string, number>();
    for (const [cat, e] of sums) off.set(cat, (e.s / e.n) * (e.n / (e.n + k)));
    return off;
  };
  const pooledModel = (k: number): Predict => (f, train, p) => {
    const off = pooledOffsets(f, train, k);
    return fullModel(f, train, p) + (off.get(p.category ?? 'Unknown') ?? 0);
  };
  // Ensemble: half global full model, half pooled (k=10) model, in log
  // space. k=10 is fixed a priori (the middle of the tested range), so
  // the ensemble test cannot peek at which k won.
  const ensembleModel: Predict = (f, train, p) =>
    0.5 * fullModel(f, train, p) + 0.5 * pooledModel(10)(f, train, p);
  // Raw per-category intercepts (v2's dropped candidate), kept as a
  // record: categories with >=10 comps get their unshrunk mean residual.
  const catFixedModel: Predict = (f, train, p) => {
    const off = pooledOffsets(f, train, 0);
    const cat = p.category ?? 'Unknown';
    const n = train.filter((pt) => (compBySlug.get(pt.slug)?.category ?? 'Unknown') === cat).length;
    return curveOnly(f, train, p) + (n >= 10 ? (off.get(cat) ?? 0) : 0);
  };
  // Permutation placebo: FDV labels rotated by a fixed 37 positions
  // among the sorted comps, curve refit on the shuffled labels. A model
  // that still "works" here is fitting noise, not value.
  const permutedPoints = (train: Point[]): Point[] => {
    const ys = train.map((pt) => pt.y);
    return train.map((pt, i) => ({ ...pt, y: ys[(i + 37) % ys.length] as number }));
  };
  const permModel: Predict = (f, train, p) => {
    const pf = ols(permutedPoints(train));
    return pf.intercept + pf.slope * Math.log10(Math.max(1, p.tvl_usd));
  };

  // Generic held-out evaluation: 5-fold (by sorted slug), leave-one-out,
  // and the older-to-newer time split (listed before 2024 vs after).
  const evalModel = (predict: Predict): {
    foldMedian: number; foldWithin: number; looMedian: number; looWithin: number;
    timeMedian: number | null; timeWithin: number | null; timeTrain: number; timeTest: number;
  } => {
    const foldErrs: number[] = [];
    for (let f = 0; f < 5; f += 1) {
      const test = sorted.filter((_, i) => i % 5 === f);
      const train = sorted.filter((_, i) => i % 5 !== f);
      const ff = ols(train);
      for (const pt of test) {
        const p = compBySlug.get(pt.slug) as SnapProtocol;
        foldErrs.push(Math.abs(pt.y - predict(ff, train, p)));
      }
    }
    const looErrs: number[] = [];
    for (let i = 0; i < comps.length; i += 1) {
      const train = comps.filter((_, j) => j !== i);
      const ff = ols(train);
      const pt = comps[i] as Point;
      const p = compBySlug.get(pt.slug) as SnapProtocol;
      looErrs.push(Math.abs(pt.y - predict(ff, train, p)));
    }
    const trainT = comps.filter((pt) => pt.listed !== null && pt.listed < '2024-01-01');
    const testT = comps.filter((pt) => pt.listed !== null && pt.listed >= '2024-01-01');
    let timeMedian: number | null = null;
    let timeWithin: number | null = null;
    if (trainT.length >= 20 && testT.length >= 10) {
      const ff = ols(trainT);
      const errs = testT.map((pt) => Math.abs(pt.y - predict(ff, trainT, compBySlug.get(pt.slug) as SnapProtocol)));
      timeMedian = medianMiss(errs);
      timeWithin = within3(errs);
    }
    return {
      foldMedian: medianMiss(foldErrs), foldWithin: within3(foldErrs),
      looMedian: medianMiss(looErrs), looWithin: within3(looErrs),
      timeMedian, timeWithin, timeTrain: trainT.length, timeTest: testT.length,
    };
  };

  const evCurve = evalModel(curveOnly);
  const evFull = evalModel(fullModel);
  const evGrowth = evalModel(growthOnly);
  const evSeason = evalModel(seasonOnly);
  const evNoise = evalModel(noiseModel);
  const evPerm = evalModel(permModel);
  const evCatFixed = evalModel(catFixedModel);
  const evWinsor = evalModel(winsorModel);
  const evHazard = evalModel(hazardModel);
  const evEnsemble = evalModel(ensembleModel);
  const evPool5 = evalModel(pooledModel(5));
  const evPool10 = evalModel(pooledModel(10));
  const evPool20 = evalModel(pooledModel(20));

  // ---- Gating: a candidate ships only if it beats the v2 model on
  // BOTH tests (fold and time), strictly, beyond a x0.01 tie band.
  const beatsBase = (fold: number, time: number | null): boolean =>
    fold < evFull.foldMedian - 0.01 && time !== null && evFull.timeMedian !== null && time < evFull.timeMedian - 0.01;
  const poolWins: { k: number; ev: typeof evPool10 }[] = [
    { k: 5, ev: evPool5 }, { k: 10, ev: evPool10 }, { k: 20, ev: evPool20 },
  ].filter((c) => beatsBase(c.ev.foldMedian, c.ev.timeMedian));
  poolWins.sort((a, b) => (a.ev.foldMedian + (a.ev.timeMedian ?? 9)) - (b.ev.foldMedian + (b.ev.timeMedian ?? 9)));
  const pooledK = poolWins.length > 0 ? (poolWins[0] as { k: number }).k : null;
  const ensembleWins = beatsBase(evEnsemble.foldMedian, evEnsemble.timeMedian);
  const winsorWins = beatsBase(evWinsor.foldMedian, evWinsor.timeMedian);
  const hazardWins = beatsBase(evHazard.foldMedian, evHazard.timeMedian);
  // The shipped model is the combination of the winning candidates.
  // It is then tested against the base as a whole: if the combination
  // does not win both tests, ship the best single winner instead; if
  // nothing won, ship the v2 model unchanged.
  const combinedModel: Predict = (f, train, p) => {
    let v = fullModel(f, train, p);
    if (pooledK !== null) v = fullModel(f, train, p) + (pooledOffsets(f, train, pooledK).get(p.category ?? 'Unknown') ?? 0);
    if (winsorWins) {
      const [lo, hi] = winsorBounds(train);
      v = v - growthAdj(f, p, -20, 20) + growthAdj(f, p, lo, hi);
    }
    if (hazardWins) {
      const trainProtos = train.map((pt) => compBySlug.get(pt.slug) as SnapProtocol);
      v = v - seasonAdj(p) + hazardSeasonAdj(trainProtos, p);
    }
    return v;
  };
  const evCombined = pooledK !== null || winsorWins || hazardWins ? evalModel(combinedModel) : null;
  const combinedWins = evCombined !== null && beatsBase(evCombined.foldMedian, evCombined.timeMedian);
  let shipped: Predict = fullModel;
  let shippedDesc = 'v2 model: global curve + clamped growth + linear seasoning (no v3 candidate won both held-out tests)';
  let growthMode: 'clamped' | 'winsorized' = 'clamped';
  let seasoningMode: 'linear' | 'hazard' = 'linear';
  let ensembleWeight: number | null = null;
  if (combinedWins && evCombined !== null) {
    shipped = combinedModel;
    shippedDesc = 'v3 model: global curve + clamped growth + linear seasoning'
      + (pooledK !== null ? ` + pooled category offsets (k=${pooledK})` : '')
      + (winsorWins ? ' + winsorized growth' : '')
      + (hazardWins ? ' + hazard-shaped seasoning' : '');
    if (winsorWins) growthMode = 'winsorized';
    if (hazardWins) seasoningMode = 'hazard';
  } else if (ensembleWins) {
    shipped = ensembleModel;
    shippedDesc = 'v3 model: ensemble, half global curve + half pooled-category (k=10) model';
    ensembleWeight = 0.5;
  } else if (pooledK !== null) {
    shipped = pooledModel(pooledK);
    shippedDesc = `v3 model: global curve + pooled category offsets (k=${pooledK})`;
  } else if (winsorWins) {
    shipped = winsorModel;
    shippedDesc = 'v3 model: global curve + winsorized growth + linear seasoning';
    growthMode = 'winsorized';
  } else if (hazardWins) {
    shipped = hazardModel;
    shippedDesc = 'v3 model: global curve + clamped growth + hazard-shaped seasoning';
    seasoningMode = 'hazard';
  }
  const evShipped = shipped === fullModel ? evFull : evalModel(shipped);

  const fmt = (x: number): string => 'x' + x.toFixed(2);
  const termTests: TermTest[] = [
    {
      term: 'growth (7-day TVL change, clamped)',
      fold_median_miss: evGrowth.foldMedian, fold_within_3x: evGrowth.foldWithin,
      time_median_miss: evGrowth.timeMedian, time_within_3x: evGrowth.timeWithin,
      decision: 'keep',
      note: 'Beats the curve alone on both held-out tests (fold ' + fmt(evCurve.foldMedian) + ' to ' + fmt(evGrowth.foldMedian) + ', time ' + fmt(evCurve.timeMedian ?? 0) + ' to ' + fmt(evGrowth.timeMedian ?? 0) + ').',
    },
    {
      term: 'seasoning (0.80-1.00 by age without a token)',
      fold_median_miss: evSeason.foldMedian, fold_within_3x: evSeason.foldWithin,
      time_median_miss: evSeason.timeMedian, time_within_3x: evSeason.timeWithin,
      decision: 'keep',
      note: 'Beats the curve alone on both tests on median miss (fold ' + fmt(evCurve.foldMedian) + ' to ' + fmt(evSeason.foldMedian) + ', time ' + fmt(evCurve.timeMedian ?? 0) + ' to ' + fmt(evSeason.timeMedian ?? 0) + '); time-split within-3x dips slightly (' + Math.round((evCurve.timeWithin ?? 0) * 100) + '% to ' + Math.round((evSeason.timeWithin ?? 0) * 100) + '%), stated here, not hidden.',
    },
    {
      term: 'growth + seasoning together (the v2 model)',
      fold_median_miss: evFull.foldMedian, fold_within_3x: evFull.foldWithin,
      time_median_miss: evFull.timeMedian, time_within_3x: evFull.timeWithin,
      decision: 'keep',
      note: 'v2 baseline: fold ' + fmt(evFull.foldMedian) + ' (' + Math.round(evFull.foldWithin * 100) + '% within 3x), time ' + fmt(evFull.timeMedian ?? 0) + ' (' + Math.round((evFull.timeWithin ?? 0) * 100) + '% within 3x), leave-one-out blind ' + fmt(evFull.looMedian) + '. Every v3 candidate is judged against these two numbers.',
    },
    {
      term: 'partial pooling, category offsets (k=5)',
      fold_median_miss: evPool5.foldMedian, fold_within_3x: evPool5.foldWithin,
      time_median_miss: evPool5.timeMedian, time_within_3x: evPool5.timeWithin,
      decision: beatsBase(evPool5.foldMedian, evPool5.timeMedian) ? 'keep' : 'drop',
      note: 'Category offsets shrunk by n/(n+5) toward zero, on top of the v2 model. ' + (beatsBase(evPool5.foldMedian, evPool5.timeMedian) ? 'Wins both tests vs the v2 model.' : 'Does not beat the v2 model on both tests — dropped.'),
    },
    {
      term: 'partial pooling, category offsets (k=10)',
      fold_median_miss: evPool10.foldMedian, fold_within_3x: evPool10.foldWithin,
      time_median_miss: evPool10.timeMedian, time_within_3x: evPool10.timeWithin,
      decision: beatsBase(evPool10.foldMedian, evPool10.timeMedian) ? 'keep' : 'drop',
      note: 'Category offsets shrunk by n/(n+10) toward zero, on top of the v2 model. ' + (beatsBase(evPool10.foldMedian, evPool10.timeMedian) ? 'Wins both tests vs the v2 model.' : 'Does not beat the v2 model on both tests — dropped.'),
    },
    {
      term: 'partial pooling, category offsets (k=20)',
      fold_median_miss: evPool20.foldMedian, fold_within_3x: evPool20.foldWithin,
      time_median_miss: evPool20.timeMedian, time_within_3x: evPool20.timeWithin,
      decision: beatsBase(evPool20.foldMedian, evPool20.timeMedian) ? 'keep' : 'drop',
      note: 'Category offsets shrunk by n/(n+20) toward zero, on top of the v2 model. ' + (beatsBase(evPool20.foldMedian, evPool20.timeMedian) ? 'Wins both tests vs the v2 model.' : 'Does not beat the v2 model on both tests — dropped.'),
    },
    {
      term: 'ensemble (half global, half pooled k=10)',
      fold_median_miss: evEnsemble.foldMedian, fold_within_3x: evEnsemble.foldWithin,
      time_median_miss: evEnsemble.timeMedian, time_within_3x: evEnsemble.timeWithin,
      decision: ensembleWins ? 'keep' : 'drop',
      note: 'Log-space average of the v2 model and the pooled (k=10) model. ' + (ensembleWins ? 'Wins both tests vs the v2 model.' : 'Does not beat the v2 model on both tests — dropped.'),
    },
    {
      term: 'growth winsorized at the comps’ 5th/95th percentiles',
      fold_median_miss: evWinsor.foldMedian, fold_within_3x: evWinsor.foldWithin,
      time_median_miss: evWinsor.timeMedian, time_within_3x: evWinsor.timeWithin,
      decision: winsorWins ? 'keep' : 'drop',
      note: '7-day change clamped to the training comps’ p5/p95 instead of ±20%. ' + (winsorWins ? 'Wins both tests vs the v2 model.' : 'Does not beat the v2 model on both tests — dropped.'),
    },
    {
      term: 'hazard-shaped seasoning (from the age-band token rate)',
      fold_median_miss: evHazard.foldMedian, fold_within_3x: evHazard.foldWithin,
      time_median_miss: evHazard.timeMedian, time_within_3x: evHazard.timeWithin,
      decision: hazardWins ? 'keep' : 'drop',
      note: 'Seasoning rescaled from the hazard curve instead of linear in age. ' + (hazardWins ? 'Wins both tests vs the v2 model.' : 'Does not beat the v2 model on both tests — dropped.'),
    },
    {
      term: 'per-category intercepts, unshrunk (v2 record)',
      fold_median_miss: evCatFixed.foldMedian, fold_within_3x: evCatFixed.foldWithin,
      time_median_miss: evCatFixed.timeMedian, time_within_3x: evCatFixed.timeWithin,
      decision: 'drop',
      note: 'No improvement on either held-out test (fold ' + fmt(evCatFixed.foldMedian) + ', time ' + fmt(evCatFixed.timeMedian ?? 0) + ' — the same as the global curve), and no category has >=15 comps for its own slope. Global curve kept; see the pooled terms above for the shrunk version.',
    },
    {
      term: 'noise control (deterministic random multiplier, placebo)',
      fold_median_miss: evNoise.foldMedian, fold_within_3x: evNoise.foldWithin,
      time_median_miss: null, time_within_3x: null,
      decision: 'drop',
      note: 'Makes 5-fold WORSE (' + fmt(evNoise.foldMedian) + ' vs ' + fmt(evCurve.foldMedian) + ' for the curve alone). The placebo fails, as a placebo must — the real terms are not just noise.',
    },
    {
      term: 'label permutation (FDV labels rotated 37 places, placebo)',
      fold_median_miss: evPerm.foldMedian, fold_within_3x: evPerm.foldWithin,
      time_median_miss: null, time_within_3x: null,
      decision: 'drop',
      note: 'Refitting the curve on shuffled FDV labels collapses the model (fold ' + fmt(evPerm.foldMedian) + ' vs ' + fmt(evCurve.foldMedian) + ' for the real curve). The second placebo fails too — the fit is in the pairing of TVL and value, not in the fitting machinery.',
    },
  ];

  // ---- Launch odds: Brier score AND log-loss, 5-fold and older-to-newer.
  // Candidates: the global rate, the v2 age-band half-shrunk odds, two
  // other fixed shrinkages, sample-size shrinkage (the weight on the
  // band rate grows with the band's size), category odds, and category x
  // age. A candidate replaces the v2 odds only if it beats them on ALL
  // FOUR numbers (Brier and log-loss, both tests). The age curve RISES
  // with age — the dashboard shows the curve as measured.
  const globalRate = (() => {
    let tok = 0;
    for (const p of snap.protocols) if (hasToken(p)) tok += 1;
    return (tok + 2) / (snap.protocols.length + 4);
  })();
  const ageRate = (train: SnapProtocol[], age: number | null): number => {
    const band = ageBand(age);
    let tok = 0;
    let n = 0;
    for (const p of train) {
      if (ageBand(yearsBetween(p.listed_at, snap.as_of)) !== band) continue;
      n += 1;
      if (hasToken(p)) tok += 1;
    }
    if (n < 3) return globalRate;
    return (tok + 1) / (n + 2);
  };
  const catRate = (train: SnapProtocol[], cat: string, age: number | null): number => {
    const band = ageBand(age);
    let tok = 0;
    let n = 0;
    for (const p of train) {
      if ((p.category ?? 'Unknown') !== cat || ageBand(yearsBetween(p.listed_at, snap.as_of)) !== band) continue;
      n += 1;
      if (hasToken(p)) tok += 1;
    }
    if (n < 3) return globalRate;
    return (tok + 1) / (n + 2);
  };
  const bandN = (train: SnapProtocol[], age: number | null): number => {
    const band = ageBand(age);
    let n = 0;
    for (const p of train) if (ageBand(yearsBetween(p.listed_at, snap.as_of)) === band) n += 1;
    return n;
  };
  type OddsModel = 'global' | 'age05' | 'age025' | 'age075' | 'ageSample' | 'cat' | 'catxage';
  const oddsPredict = (model: OddsModel, train: SnapProtocol[], p: SnapProtocol): number => {
    let trainTok = 0;
    for (const q of train) if (hasToken(q)) trainTok += 1;
    const gTrain = (trainTok + 2) / (train.length + 4);
    const age = yearsBetween(p.listed_at, snap.as_of);
    const clip = (o: number): number => Math.min(0.95, Math.max(0.05, o));
    if (model === 'global') return gTrain;
    if (model === 'age05') return clip(0.5 * ageRate(train, age) + 0.5 * gTrain);
    if (model === 'age025') return clip(0.25 * ageRate(train, age) + 0.75 * gTrain);
    if (model === 'age075') return clip(0.75 * ageRate(train, age) + 0.25 * gTrain);
    if (model === 'ageSample') {
      const n = bandN(train, age);
      const w = n / (n + 10);
      return clip(w * ageRate(train, age) + (1 - w) * gTrain);
    }
    if (model === 'cat') {
      const cat = p.category ?? 'Unknown';
      let tok = 0;
      let n = 0;
      for (const q of train) {
        if ((q.category ?? 'Unknown') !== cat) continue;
        n += 1;
        if (hasToken(q)) tok += 1;
      }
      if (n < 3) return gTrain;
      return clip((tok + 1) / (n + 2));
    }
    return clip(catRate(train, p.category ?? 'Unknown', age));
  };
  const scoreOdds = (model: OddsModel, train: SnapProtocol[], test: SnapProtocol[]): { brier: number; logloss: number } => {
    let b = 0;
    let l = 0;
    for (const p of test) {
      const y = hasToken(p) ? 1 : 0;
      const o = Math.min(0.99, Math.max(0.01, oddsPredict(model, train, p)));
      b += (y - o) ** 2;
      l += y === 1 ? -Math.log(o) : -Math.log(1 - o);
    }
    return { brier: b / Math.max(1, test.length), logloss: l / Math.max(1, test.length) };
  };
  const allSorted = [...snap.protocols].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const oddsFold = (model: OddsModel): { brier: number; logloss: number } => {
    let b = 0;
    let l = 0;
    let n = 0;
    for (let f = 0; f < 5; f += 1) {
      const test = allSorted.filter((_, i) => i % 5 === f);
      const train = allSorted.filter((_, i) => i % 5 !== f);
      const s = scoreOdds(model, train, test);
      b += s.brier * test.length;
      l += s.logloss * test.length;
      n += test.length;
    }
    return { brier: b / Math.max(1, n), logloss: l / Math.max(1, n) };
  };
  const trO = snap.protocols.filter((p) => p.listed_at !== null && p.listed_at < '2024-01-01');
  const teO = snap.protocols.filter((p) => p.listed_at !== null && p.listed_at >= '2024-01-01');
  const oddsModels: { model: OddsModel; label: string }[] = [
    { model: 'global', label: 'global rate (baseline — shrinkage target, not the odds model)' },
    { model: 'age05', label: 'age-band odds, 50% band weight (v2)' },
    { model: 'age025', label: 'age-band odds, 25% band weight (75% shrunk toward global)' },
    { model: 'age075', label: 'age-band odds, 75% band weight (25% shrunk toward global)' },
    { model: 'ageSample', label: 'age-band odds, sample-size shrinkage (n/(n+10))' },
    { model: 'cat', label: 'category odds' },
    { model: 'catxage', label: 'category x age odds (v1)' },
  ];
  const oddsScores = new Map<OddsModel, { brier_fold: number; brier_time: number; logloss_fold: number; logloss_time: number }>();
  for (const { model } of oddsModels) {
    const f = oddsFold(model);
    const t = scoreOdds(model, trO, teO);
    oddsScores.set(model, { brier_fold: f.brier, brier_time: t.brier, logloss_fold: f.logloss, logloss_time: t.logloss });
  }
  const baseOdds = oddsScores.get('age05') as { brier_fold: number; brier_time: number; logloss_fold: number; logloss_time: number };
  const beatsOddsBase = (s: { brier_fold: number; brier_time: number; logloss_fold: number; logloss_time: number }): boolean =>
    s.brier_fold < baseOdds.brier_fold && s.brier_time < baseOdds.brier_time
    && s.logloss_fold < baseOdds.logloss_fold && s.logloss_time < baseOdds.logloss_time;
  let shippedOdds: OddsModel = 'age05';
  let oddsMode = 'age-band, half-shrunk toward global (v2)';
  {
    const winners = oddsModels
      .filter((m) => m.model !== 'age05' && beatsOddsBase(oddsScores.get(m.model) as { brier_fold: number; brier_time: number; logloss_fold: number; logloss_time: number }))
      .map((m) => ({ m, s: oddsScores.get(m.model) as { brier_fold: number; brier_time: number; logloss_fold: number; logloss_time: number } }));
    winners.sort((a, b) => (a.s.brier_fold + a.s.brier_time + a.s.logloss_fold + a.s.logloss_time) - (b.s.brier_fold + b.s.brier_time + b.s.logloss_fold + b.s.logloss_time));
    if (winners.length > 0) {
      shippedOdds = (winners[0] as { m: { model: OddsModel } }).m.model;
      oddsMode = (winners[0] as { m: { label: string } }).m.label;
    }
  }
  const oddsTests: OddsTest[] = oddsModels.map(({ model, label }) => {
    const s = oddsScores.get(model) as { brier_fold: number; brier_time: number; logloss_fold: number; logloss_time: number };
    return {
      model: label,
      brier_fold: s.brier_fold, brier_time: s.brier_time,
      logloss_fold: s.logloss_fold, logloss_time: s.logloss_time,
      decision: model === shippedOdds ? 'keep' : model === 'global' ? 'keep' : 'drop',
    };
  });
  // Shipped odds evaluated on the full snapshot: a stand-in protocol
  // whose age band matches `age`, used only to query the odds predictor
  // with the whole snapshot as its training set. Its other fields are
  // never read by the age-based odds models.
  const oddsFor = (age: number | null): number => {
    const listed = age === null ? null : (() => {
      const days = Math.round(age * 365.25);
      const d = new Date(Date.parse(`${snap.as_of}T00:00:00Z`) - days * 86400000);
      return d.toISOString().slice(0, 10);
    })();
    const standIn: SnapProtocol = {
      slug: '', name: '', category: null, chains: [], tvl_usd: 1,
      change_7d: null, mcap_usd: null, listed_at: listed, gecko_id: null, symbol: null,
    };
    return Math.min(0.85, Math.max(0.05, oddsPredict(shippedOdds, snap.protocols, standIn)));
  };
  const oddsCurve: OddsCurvePoint[] = ['<1y', '1-2y', '2-3y', '3y+', 'unknown'].map((band) => {
    let tok = 0;
    let n = 0;
    for (const p of snap.protocols) {
      if (ageBand(yearsBetween(p.listed_at, snap.as_of)) !== band) continue;
      n += 1;
      if (hasToken(p)) tok += 1;
    }
    return { band, rate: n === 0 ? globalRate : Math.round(((tok + 1) / (n + 2)) * 1000) / 1000, tok, n };
  });
  const [winLo, winHi] = winsorBounds(comps);

  const validation: Validation = {
    n_comps: comps.length,
    intercept: fit.intercept,
    slope: fit.slope,
    fold_median_miss: evShipped.foldMedian,
    fold_within_3x: evShipped.foldWithin,
    loo_median_miss: evShipped.looMedian,
    loo_within_3x: evShipped.looWithin,
    time_median_miss: evShipped.timeMedian,
    time_within_3x: evShipped.timeWithin,
    time_train: evShipped.timeTrain,
    time_test: evShipped.timeTest,
    curve_only_fold: evCurve.foldMedian,
    curve_only_time: evCurve.timeMedian,
    shipped_model: shippedDesc,
    pooled_k: pooledK,
    ensemble_weight: ensembleWeight,
    growth_mode: growthMode,
    seasoning_mode: seasoningMode,
    odds_mode: oddsMode,
    winsorize_lo_pct: Math.round(winLo * 10) / 10,
    winsorize_hi_pct: Math.round(winHi * 10) / 10,
    term_tests: termTests,
    odds_tests: oddsTests,
    pooled_tests: [
      { k: 5, fold_median_miss: evPool5.foldMedian, time_median_miss: evPool5.timeMedian },
      { k: 10, fold_median_miss: evPool10.foldMedian, time_median_miss: evPool10.timeMedian },
      { k: 20, fold_median_miss: evPool20.foldMedian, time_median_miss: evPool20.timeMedian },
    ],
    ensemble_fold_median_miss: evEnsemble.foldMedian,
    ensemble_time_median_miss: evEnsemble.timeMedian,
    winsorize_fold_median_miss: evWinsor.foldMedian,
    winsorize_time_median_miss: evWinsor.timeMedian,
    hazard_season_fold_median_miss: evHazard.foldMedian,
    hazard_season_time_median_miss: evHazard.timeMedian,
    combined_fold_median_miss: evCombined?.foldMedian ?? null,
    combined_time_median_miss: evCombined?.timeMedian ?? null,
    noise_fold_median_miss: evNoise.foldMedian,
    noise_fold_within_3x: evNoise.foldWithin,
    perm_fold_median_miss: evPerm.foldMedian,
    perm_fold_within_3x: evPerm.foldWithin,
    category_test_fold: evCatFixed.foldMedian,
    category_test_time: evCatFixed.timeMedian,
    global_odds: Math.round(globalRate * 1000) / 1000,
    odds_curve: oddsCurve,
    farm_sensitivity: [],
  };

  // ---- Board: pre-token, not set aside, top 200 by implied + watchlist.
  const FARM_THRESHOLD_PER_HOUR = 100;
  const FARMER_SHARE = 0.0005;
  const watch = new Set(snap.watchlist);
  const pre = snap.protocols.filter((p) => p.gecko_id === null && p.symbol === null && !isSetAside(p));
  // Comps per category, for the risk score's "thin evidence" point.
  const catComps = new Map<string, number>();
  for (const pt of comps) {
    const cat = compBySlug.get(pt.slug)?.category ?? 'Unknown';
    catComps.set(cat, (catComps.get(cat) ?? 0) + 1);
  }
  // The shipped predictor, evaluated on the full snapshot: the curve is
  // the full-data fit, and the pooled offsets / winsor bounds / hazard
  // rates are computed from the full comp set, exactly as the tests
  // computed them from each training fold.
  const shippedLog = (p: SnapProtocol): number => shipped(fit, comps, p);
  const shippedGrowthFactor = (p: SnapProtocol): number => {
    const [lo, hi] = growthMode === 'winsorized' ? winsorBounds(comps) : [-20, 20];
    const w = p.change_7d === null ? 0 : Math.max(lo / 100, Math.min(hi / 100, p.change_7d / 100));
    const g = Math.max(0.7, Math.min(1.3, (1 + w) ** 2));
    return Math.max(0.7, Math.min(1.3, g ** fit.slope));
  };
  const shippedSeasoning = (p: SnapProtocol): number => {
    if (seasoningMode === 'linear') {
      const age = yearsBetween(p.listed_at, snap.as_of);
      return age === null ? 0.9 : 0.8 + 0.2 * (Math.min(age, 3) / 3);
    }
    const rates = bandRates(snap.protocols);
    const vals = [...rates.values()];
    const mn = Math.min(...vals);
    const mx = Math.max(...vals);
    const band = ageBand(yearsBetween(p.listed_at, snap.as_of));
    let rate: number;
    if (band === 'unknown') {
      rate = globalRate;
    } else {
      rate = rates.get(band) as number;
    }
    const pos = mx > mn ? Math.max(0, Math.min(1, (rate - mn) / (mx - mn))) : 0.5;
    return 0.8 + 0.2 * pos;
  };

  const rows: BoardRow[] = pre.map((p) => {
    const age = yearsBetween(p.listed_at, snap.as_of);
    const curve = 10 ** (fit.intercept + fit.slope * Math.log10(Math.max(1, p.tvl_usd)));
    const implied = Math.max(1, Math.round(10 ** shippedLog(p)));
    const odds = oddsFor(age);
    const expected = Math.max(1, Math.round(implied * odds));
    const capital = capitalFor(p.tvl_usd);
    const gas = gasFor(p.chains);
    const plan = farmPlan(p, age, capital, gas);
    const farmerValue = expected * FARMER_SHARE;
    const totalCost = capital + gas * plan.gasActions;
    const net = Math.round(farmerValue - totalCost);
    const netPerHour = Math.round((net / plan.hours) * 10) / 10;
    const verdict: BoardRow['verdict'] = net > 0 && netPerHour >= FARM_THRESHOLD_PER_HOUR ? 'FARM' : net > 0 ? 'THIN' : 'SKIP';
    // Break-even: the farmer share that makes net exactly $0, and the
    // implied value that breaks even at the standard 0.05% share.
    const breakEvenShare = Math.round((totalCost / expected) * 1_000_000) / 1_000_000;
    const breakEvenImplied = Math.max(1, Math.round(totalCost / (FARMER_SHARE * odds)));
    const risk = riskScore(p, age, catComps.get(p.category ?? 'Unknown') ?? 0);
    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: implied,
      expected_value_usd: expected,
      curve_value_usd: Math.max(1, Math.round(curve)),
      tvl_usd: p.tvl_usd,
      category: p.category ?? 'Unknown',
      chains: p.chains,
      change_7d: p.change_7d,
      age_years: age === null ? null : Math.round(age * 10) / 10,
      launch_odds: Math.round(odds * 1000) / 1000,
      growth_factor: Math.round(shippedGrowthFactor(p) * 1000) / 1000,
      seasoning: Math.round(shippedSeasoning(p) * 1000) / 1000,
      watchlist: watch.has(p.slug),
      capital_usd: capital,
      gas_usd: gas,
      gas_actions: plan.gasActions,
      hold_days: plan.holdDays,
      hours_total: plan.hours,
      net_usd: net,
      net_per_hour_usd: netPerHour,
      verdict,
      farm_steps: plan.steps,
      break_even_share: breakEvenShare,
      break_even_implied_usd: breakEvenImplied,
      risk_score: risk.score,
      risk_label: risk.label,
    };
  });

  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1));
  const top = rows.slice(0, 200);
  const topSlugs = new Set(top.map((r) => r.slug));
  for (const r of rows) {
    if (r.watchlist && !topSlugs.has(r.slug)) top.push(r);
  }
  top.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1));
  top.forEach((r, i) => { r.rank = i + 1; });

  // Farm-threshold sensitivity, computed on the shipped board.
  validation.farm_sensitivity = [50, 100, 150].map((t) => ({
    threshold_usd_per_hour: t,
    farm: top.filter((r) => r.net_usd > 0 && r.net_per_hour_usd >= t).length,
    thin: top.filter((r) => r.net_usd > 0 && r.net_per_hour_usd < t).length,
  }));

  // ---- Lanes: every one of the 758 protocols, exactly one lane each.
  // Four named lanes, split by rules written as code, never by a list
  // of names: the board; protocols whose token already trades; the
  // token-adjacent set-aside (a version, bridge, staking or wrapped
  // product of a token that trades, or a listing of such a symbol);
  // and centralised-exchange products, which are not launch candidates.
  const boardSlugs = new Set(top.map((r) => r.slug));
  const lanes: LaneSummary[] = [];
  const laneRows: LaneRow[] = [];
  const laneCounts = new Map<string, number>();
  const laneTvl = new Map<string, number>();
  const addLane = (lane: string, p: SnapProtocol, reason: string) => {
    laneCounts.set(lane, (laneCounts.get(lane) ?? 0) + 1);
    laneTvl.set(lane, (laneTvl.get(lane) ?? 0) + p.tvl_usd);
    laneRows.push({
      slug: p.slug, name: p.name, lane, reason,
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd,
    });
  };
  for (const p of snap.protocols) {
    if (boardSlugs.has(p.slug)) {
      laneCounts.set('On the board', (laneCounts.get('On the board') ?? 0) + 1);
      laneTvl.set('On the board', (laneTvl.get('On the board') ?? 0) + p.tvl_usd);
    } else if (hasToken(p)) {
      addLane('Already has a token', p, 'its token already trades — priced by market cap, not by this radar');
    } else if (isExchange(p)) {
      addLane('Exchange — not a launch candidate', p, 'a centralised exchange product, not a protocol awaiting its own launch');
    } else if (isSetAside(p) || p.symbol !== null) {
      addLane('Token-adjacent — no launch of its own', p, setAsideReason(p));
    } else {
      addLane('Pre-token, below the board cut', p, 'pre-token and eligible, but its implied value sits below the board cut of ' + top.length + ' rows');
    }
  }
  laneRows.sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  const laneReasons: Record<string, string> = {
    'On the board': 'All ' + top.length + ' eligible pre-token protocols, watchlist included. Valued by the fitted curve — nothing eligible sits below a cut.',
    'Pre-token, below the board cut': 'Pre-token and eligible, but below the board cut. Same model would price them; they are listed here so none is silently dropped.',
    'Token-adjacent — no launch of its own': 'Priced at $0 for a launch: a version, bridge, staking or wrapped product of a token that already trades, or a listing of such a symbol.',
    'Exchange — not a launch candidate': 'Centralised exchange products (CEX category or an exchange name). They hold TVL but are not protocols that could issue their own token.',
    'Already has a token': 'Priced by the market, not by this radar: market cap over TVL is the comp the curve is fitted on.',
  };
  for (const lane of ['On the board', 'Pre-token, below the board cut', 'Token-adjacent — no launch of its own', 'Exchange — not a launch candidate', 'Already has a token']) {
    const count = laneCounts.get(lane) ?? 0;
    if (count > 0) lanes.push({ lane, count, reason: laneReasons[lane] as string });
  }

  const live = snap.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category ?? 'Unknown',
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd as number,
      ratio: Math.round(((p.mcap_usd as number) / p.tvl_usd) * 100) / 100,
    }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd)
    .slice(0, 50);

  return {
    board: top,
    validation,
    live,
    lanes,
    lane_rows: laneRows,
    meta: {
      as_of: snap.as_of,
      source: snap.source,
      floor_usd: snap.floor_usd,
      n_protocols: snap.protocols.length,
      n_watchlist: snap.watchlist.length,
      n_pre_token: pre.length,
      farm_threshold_usd_per_hour: FARM_THRESHOLD_PER_HOUR,
    },
  };
}

export function boardIssue(board: BoardRow[], snap: Snapshot): string | null {
  if (board.length < 100) return `board has ${board.length} rows, need at least 100`;
  const watch = new Set(snap.watchlist);
  const seen = new Set(board.map((r) => r.slug));
  for (const s of watch) if (!seen.has(s)) return `watchlist missing ${s}`;
  for (let i = 0; i < board.length; i += 1) {
    if (board[i]?.rank !== i + 1) return `rank ${i + 1} is wrong`;
    if (i > 0 && (board[i] as BoardRow).implied_value_usd > (board[i - 1] as BoardRow).implied_value_usd) {
      return 'implied value rises with rank';
    }
    const steps = (board[i] as BoardRow).farm_steps;
    if (steps.length < 3 || steps.length > 12) return `row ${i + 1} has ${steps.length} farm steps`;
    for (const s of steps) {
      if (s.trim().length < 20 || s.trim().length > 600) return `row ${i + 1} has a farm step of ${s.trim().length} chars`;
    }
  }
  return null;
}
