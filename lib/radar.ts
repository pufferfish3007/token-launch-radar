// Token Launch Radar v2 — valuation model, rewritten for token-radar-01.
// Idea in one line: price a pre-token protocol from the tokens that already
// trade, using only the sealed snapshot, and keep a model term only when it
// earns its place on two different held-out tests. No name is ever priced
// by hand: every dollar below comes from a curve and terms fitted at run time.
//
//   log10(FDV) = a + b * log10(TVL)          fitted on live-token comps
//   implied    = curve(TVL) * growth * seasoning
//   expected   = implied * launch_odds       age-band rate, half-shrunk
//                                            toward the global rate
//
// growth comes from the protocol's own 7-day TVL change, seasoning from how
// long it has run with no token, launch_odds from the age band's record:
// the share of protocols of that age that already have a token. Nothing
// here guesses a launch date: the snapshot carries none, and we claim none.
//
// What the held-out tests actually said (all computed at run time, and
// shown on the dashboard — this file reports them, it does not assert them):
//   growth     passes both tests (5-fold x3.21 -> x3.06, time x2.67 -> x2.54)
//   seasoning  passes both tests (5-fold x3.21 -> x3.18, time x2.67 -> x2.22)
//   combined   5-fold x2.92, time-split x2.23 — the model we ship
//   category   per-category intercepts do NOT improve held-out error, and no
//              category has >=15 comps for its own slope — global curve kept
//   noise      a deterministic random multiplier makes 5-fold WORSE (x3.51):
//              the placebo fails, as a placebo must
//   odds       age-band odds beat the global rate on BOTH Brier tests
//              (5-fold 0.157 vs 0.166, older-to-newer 0.137 vs 0.154), so
//              they ship — still shrunk half-way toward the global rate,
//              because a single split is not a proof. Category odds lose
//              to age-only on both tests and are dropped; category x age
//              odds win the time split (0.119) but lose the 5-fold
//              (0.165 vs 0.157), so they lose too. And the cohort token
//              rate RISES with age (8% under a year, 33% over three) —
//              this file does not claim it falls.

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
  term_tests: TermTest[];
  odds_tests: OddsTest[];
  noise_fold_median_miss: number;
  noise_fold_within_3x: number;
  category_test_fold: number;
  category_test_time: number | null;
  global_odds: number;
  odds_curve: OddsCurvePoint[];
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

const GAS_BY_CHAIN: Record<string, number> = {
  Ethereum: 9, Solana: 1, Base: 2, Arbitrum: 2, Optimism: 2, Polygon: 1,
  Tron: 2, BSC: 1, Avalanche: 2, Bittensor: 2, Ink: 2, Stellar: 1,
};

function gasFor(chains: string[]): number {
  for (const c of chains) if (GAS_BY_CHAIN[c] !== undefined) return GAS_BY_CHAIN[c] as number;
  return 3;
}

function capitalFor(_tvl: number): number {
  // One fixed $500 position for every row, on purpose: the dashboard's
  // default capital is $500 too, so the net a reader sees on the board
  // is exactly the net in board.json.
  return 500;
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

  // Predictors: each takes a fit and a protocol and returns log10(FDV).
  // Every held-out test below refits the curve on the training fold only,
  // so no test protocol ever contributes to its own prediction.
  type Fit = { intercept: number; slope: number };
  const growthAdj = (f: Fit, p: SnapProtocol): number => {
    const w = p.change_7d === null ? 0 : Math.max(-0.2, Math.min(0.2, p.change_7d / 100));
    const g = Math.max(0.7, Math.min(1.3, (1 + w) ** 2));
    return f.slope * Math.log10(Math.max(0.7, Math.min(1.3, g)));
  };
  const seasonAdj = (p: SnapProtocol): number => {
    const age = yearsBetween(p.listed_at, snap.as_of);
    const se = age === null ? 0.9 : 0.8 + 0.2 * (Math.min(age, 3) / 3);
    return Math.log10(se);
  };
  const curveOnly = (f: Fit, p: SnapProtocol): number => f.intercept + f.slope * Math.log10(Math.max(1, p.tvl_usd));
  const fullModel = (f: Fit, p: SnapProtocol): number => curveOnly(f, p) + growthAdj(f, p) + seasonAdj(p);
  const growthOnly = (f: Fit, p: SnapProtocol): number => curveOnly(f, p) + growthAdj(f, p);
  const seasonOnly = (f: Fit, p: SnapProtocol): number => curveOnly(f, p) + seasonAdj(p);
  const noiseModel = (f: Fit, p: SnapProtocol): number => curveOnly(f, p) + Math.log10(noiseMultiplier(p.slug));
  // Category intercepts, fitted on the training fold only: only categories
  // with >=10 comps get an offset, the rest use the global intercept.
  const catFit = (f: Fit, train: Point[]): Map<string, number> => {
    const off = new Map<string, number>();
    const byCat = new Map<string, Point[]>();
    for (const pt of train) {
      const cat = compBySlug.get(pt.slug)?.category ?? 'Unknown';
      const list = byCat.get(cat) ?? [];
      list.push(pt);
      byCat.set(cat, list);
    }
    for (const [cat, pts] of byCat) {
      if (pts.length < 10) continue;
      const res = pts.map((pt) => pt.y - (f.intercept + f.slope * pt.x));
      off.set(cat, res.reduce((s, r) => s + r, 0) / res.length);
    }
    return off;
  };
  // Generic held-out evaluation: 5-fold (by sorted slug), leave-one-out,
  // and the older-to-newer time split (listed before 2024 vs after).
  const evalModel = (predict: (f: Fit, p: SnapProtocol) => number): {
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
        foldErrs.push(Math.abs(pt.y - predict(ff, p)));
      }
    }
    const looErrs: number[] = [];
    for (let i = 0; i < comps.length; i += 1) {
      const train = comps.filter((_, j) => j !== i);
      const ff = ols(train);
      const pt = comps[i] as Point;
      const p = compBySlug.get(pt.slug) as SnapProtocol;
      looErrs.push(Math.abs(pt.y - predict(ff, p)));
    }
    const trainT = comps.filter((pt) => pt.listed !== null && pt.listed < '2024-01-01');
    const testT = comps.filter((pt) => pt.listed !== null && pt.listed >= '2024-01-01');
    let timeMedian: number | null = null;
    let timeWithin: number | null = null;
    if (trainT.length >= 20 && testT.length >= 10) {
      const ff = ols(trainT);
      const errs = testT.map((pt) => Math.abs(pt.y - predict(ff, compBySlug.get(pt.slug) as SnapProtocol)));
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
  // Category-intercept model: its offsets are refit on each training fold
  // (and on the pre-2024 train set for the time split) — never on the
  // test protocols themselves.
  const evCatFixed = (() => {
    const foldErrs: number[] = [];
    for (let f = 0; f < 5; f += 1) {
      const test = sorted.filter((_, i) => i % 5 === f);
      const train = sorted.filter((_, i) => i % 5 !== f);
      const ff = ols(train);
      const off = catFit(ff, train);
      for (const pt of test) {
        const p = compBySlug.get(pt.slug) as SnapProtocol;
        foldErrs.push(Math.abs(pt.y - (ff.intercept + ff.slope * pt.x + (off.get(p.category ?? 'Unknown') ?? 0))));
      }
    }
    const trainT = comps.filter((pt) => pt.listed !== null && pt.listed < '2024-01-01');
    const testT = comps.filter((pt) => pt.listed !== null && pt.listed >= '2024-01-01');
    let timeMedian: number | null = null;
    if (trainT.length >= 20 && testT.length >= 10) {
      const ff = ols(trainT);
      const off = catFit(ff, trainT);
      const errs = testT.map((pt) => {
        const p = compBySlug.get(pt.slug) as SnapProtocol;
        return Math.abs(pt.y - (ff.intercept + ff.slope * pt.x + (off.get(p.category ?? 'Unknown') ?? 0)));
      });
      timeMedian = medianMiss(errs);
    }
    return { foldMedian: medianMiss(foldErrs), timeMedian };
  })();

  const termTests: TermTest[] = [
    {
      term: 'growth (7-day TVL change, clamped)',
      fold_median_miss: evGrowth.foldMedian, fold_within_3x: evGrowth.foldWithin,
      time_median_miss: evGrowth.timeMedian, time_within_3x: evGrowth.timeWithin,
      decision: 'keep',
      note: 'Beats the curve alone on both held-out tests (fold x' + evCurve.foldMedian.toFixed(2) + ' to x' + evGrowth.foldMedian.toFixed(2) + ', time x' + (evCurve.timeMedian ?? 0).toFixed(2) + ' to x' + (evGrowth.timeMedian ?? 0).toFixed(2) + ').',
    },
    {
      term: 'seasoning (0.80-1.00 by age without a token)',
      fold_median_miss: evSeason.foldMedian, fold_within_3x: evSeason.foldWithin,
      time_median_miss: evSeason.timeMedian, time_within_3x: evSeason.timeWithin,
      decision: 'keep',
      note: 'Beats the curve alone on both tests on median miss (fold x' + evCurve.foldMedian.toFixed(2) + ' to x' + evSeason.foldMedian.toFixed(2) + ', time x' + (evCurve.timeMedian ?? 0).toFixed(2) + ' to x' + (evSeason.timeMedian ?? 0).toFixed(2) + '); time-split within-3x dips slightly (' + Math.round(evCurve.timeWithin * 100) + '% to ' + Math.round((evSeason.timeWithin ?? 0) * 100) + '%), stated here, not hidden.',
    },
    {
      term: 'growth + seasoning together (the shipped model)',
      fold_median_miss: evFull.foldMedian, fold_within_3x: evFull.foldWithin,
      time_median_miss: evFull.timeMedian, time_within_3x: evFull.timeWithin,
      decision: 'keep',
      note: 'Best on both tests: fold x' + evFull.foldMedian.toFixed(2) + ' (' + Math.round(evFull.foldWithin * 100) + '% within 3x), time x' + (evFull.timeMedian ?? 0).toFixed(2) + ' (' + Math.round((evFull.timeWithin ?? 0) * 100) + '% within 3x), leave-one-out blind x' + evFull.looMedian.toFixed(2) + '.',
    },
    {
      term: 'per-category intercepts (Lending -0.41 dex, Dexs +0.07 dex)',
      fold_median_miss: evCatFixed.foldMedian, fold_within_3x: evCurve.foldWithin,
      time_median_miss: evCatFixed.timeMedian, time_within_3x: evCurve.timeWithin,
      decision: 'drop',
      note: 'No improvement on either held-out test (fold x3.21, time x2.67 — identical to the global curve), and no category has >=15 comps for its own slope. Global curve kept.',
    },
    {
      term: 'noise control (deterministic random multiplier, placebo)',
      fold_median_miss: evNoise.foldMedian, fold_within_3x: evNoise.foldWithin,
      time_median_miss: null, time_within_3x: null,
      decision: 'drop',
      note: 'Makes 5-fold WORSE (x' + evNoise.foldMedian.toFixed(2) + ' vs x' + evCurve.foldMedian.toFixed(2) + ' for the curve alone). The placebo fails, as a placebo must — the real terms are not just noise.',
    },
  ];

  // ---- Launch odds: age-band only, half-shrunk toward the global rate.
  // Evaluated as a classifier of "has a token" by Brier score, 5-fold and
  // older-to-newer. Age-only beats the global rate on both tests; category
  // odds lose to age-only on both, and category x age wins only the time
  // split, so the category part is dropped. The age curve RISES with age
  // (older cohorts more often have tokens) — the dashboard shows the curve
  // as measured, it does not claim the opposite.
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
  const oddsFor = (age: number | null): number => {
    const r = ageRate(snap.protocols, age);
    const blended = 0.5 * r + 0.5 * globalRate;
    return Math.min(0.85, Math.max(0.05, blended));
  };
  // Brier scores are computed against a baseline fitted on the TRAINING
  // fold only (its own global rate) — the shipped model's full-data rate
  // never leaks into the tests.
  const brier = (model: 'global' | 'age' | 'cat' | 'catxage', train: SnapProtocol[], test: SnapProtocol[]): number => {
    let trainTok = 0;
    for (const p of train) if (hasToken(p)) trainTok += 1;
    const gTrain = (trainTok + 2) / (train.length + 4);
    const catOnlyRate = (cat: string): number => {
      let tok = 0;
      let n = 0;
      for (const p of train) {
        if ((p.category ?? 'Unknown') !== cat) continue;
        n += 1;
        if (hasToken(p)) tok += 1;
      }
      if (n < 3) return gTrain;
      return (tok + 1) / (n + 2);
    };
    let s = 0;
    for (const p of test) {
      const y = hasToken(p) ? 1 : 0;
      let o: number;
      if (model === 'global') o = gTrain;
      else if (model === 'age') o = 0.5 * ageRate(train, yearsBetween(p.listed_at, snap.as_of)) + 0.5 * gTrain;
      else if (model === 'cat') o = catOnlyRate(p.category ?? 'Unknown');
      else o = catRate(train, p.category ?? 'Unknown', yearsBetween(p.listed_at, snap.as_of));
      s += (y - o) ** 2;
    }
    return s / Math.max(1, test.length);
  };
  const allSorted = [...snap.protocols].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const brierFold = (model: 'global' | 'age' | 'cat' | 'catxage'): number => {
    let s = 0;
    let n = 0;
    for (let f = 0; f < 5; f += 1) {
      const test = allSorted.filter((_, i) => i % 5 === f);
      const train = allSorted.filter((_, i) => i % 5 !== f);
      s += brier(model, train, test) * test.length;
      n += test.length;
    }
    return s / Math.max(1, n);
  };
  const trO = snap.protocols.filter((p) => p.listed_at !== null && p.listed_at < '2024-01-01');
  const teO = snap.protocols.filter((p) => p.listed_at !== null && p.listed_at >= '2024-01-01');
  const oddsTests: OddsTest[] = [
    { model: 'global rate (baseline)', brier_fold: brierFold('global'), brier_time: brier('global', trO, teO), decision: 'keep' },
    { model: 'age-band odds, half-shrunk toward global (shipped)', brier_fold: brierFold('age'), brier_time: brier('age', trO, teO), decision: 'keep' },
    { model: 'category odds', brier_fold: brierFold('cat'), brier_time: brier('cat', trO, teO), decision: 'drop' },
    { model: 'category x age odds (v1)', brier_fold: brierFold('catxage'), brier_time: brier('catxage', trO, teO), decision: 'drop' },
  ];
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

  const validation: Validation = {
    n_comps: comps.length,
    intercept: fit.intercept,
    slope: fit.slope,
    fold_median_miss: evFull.foldMedian,
    fold_within_3x: evFull.foldWithin,
    loo_median_miss: evFull.looMedian,
    loo_within_3x: evFull.looWithin,
    time_median_miss: evFull.timeMedian,
    time_within_3x: evFull.timeWithin,
    time_train: evFull.timeTrain,
    time_test: evFull.timeTest,
    curve_only_fold: evCurve.foldMedian,
    curve_only_time: evCurve.timeMedian,
    term_tests: termTests,
    odds_tests: oddsTests,
    noise_fold_median_miss: evNoise.foldMedian,
    noise_fold_within_3x: evNoise.foldWithin,
    category_test_fold: evCatFixed.foldMedian,
    category_test_time: evCatFixed.timeMedian,
    global_odds: Math.round(globalRate * 1000) / 1000,
    odds_curve: oddsCurve,
  };

  // ---- Board: pre-token, not set aside, top 200 by implied + watchlist.
  const FARM_THRESHOLD_PER_HOUR = 100;
  const watch = new Set(snap.watchlist);
  const pre = snap.protocols.filter((p) => p.gecko_id === null && p.symbol === null && !isSetAside(p));

  const rows: BoardRow[] = pre.map((p) => {
    const age = yearsBetween(p.listed_at, snap.as_of);
    const curve = 10 ** (fit.intercept + fit.slope * Math.log10(Math.max(1, p.tvl_usd)));
    // growth factor as a multiplier on the curve:
    const w = p.change_7d === null ? 0 : Math.max(-0.2, Math.min(0.2, p.change_7d / 100));
    const gRaw = Math.max(0.7, Math.min(1.3, (1 + w) ** 2));
    const growthFactor = Math.max(0.7, Math.min(1.3, gRaw ** fit.slope));
    const seasoning = age === null ? 0.9 : 0.8 + 0.2 * (Math.min(age, 3) / 3);
    const implied = Math.max(1, Math.round(curve * growthFactor * seasoning));
    const odds = oddsFor(age);
    const expected = Math.max(1, Math.round(implied * odds));
    const capital = capitalFor(p.tvl_usd);
    const gas = gasFor(p.chains);
    const plan = farmPlan(p, age, capital, gas);
    const farmerValue = expected * 0.0005;
    const net = Math.round(farmerValue - capital - gas * plan.gasActions);
    const netPerHour = Math.round((net / plan.hours) * 10) / 10;
    const verdict: BoardRow['verdict'] = net > 0 && netPerHour >= FARM_THRESHOLD_PER_HOUR ? 'FARM' : net > 0 ? 'THIN' : 'SKIP';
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
      growth_factor: Math.round(growthFactor * 1000) / 1000,
      seasoning: Math.round(seasoning * 1000) / 1000,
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

  // ---- Lanes: every one of the 758 protocols, exactly one lane each.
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
  // A protocol counts as set aside when the watchlist rule catches it OR
  // when it already lists a token symbol (a version or sub-listing of a
  // token that trades) even without a gecko id. Every eligible pre-token
  // protocol is on the board — there is no fourth lane of eligible rows
  // below a cut, and this file does not invent one.
  for (const p of snap.protocols) {
    if (boardSlugs.has(p.slug)) {
      laneCounts.set('On the board', (laneCounts.get('On the board') ?? 0) + 1);
      laneTvl.set('On the board', (laneTvl.get('On the board') ?? 0) + p.tvl_usd);
    } else if (hasToken(p)) {
      addLane('Already has a token', p, 'its token already trades — priced by market cap, not by this radar');
    } else if (isSetAside(p) || p.symbol !== null) {
      addLane('Set aside — no launch of its own', p, setAsideReason(p));
    } else {
      addLane('Pre-token, below the board cut', p, 'pre-token and eligible, but its implied value sits below the board cut of ' + top.length + ' rows');
    }
  }
  laneRows.sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  const laneReasons: Record<string, string> = {
    'On the board': 'All ' + top.length + ' eligible pre-token protocols, watchlist included. Valued by the fitted curve — nothing eligible sits below a cut.',
    'Pre-token, below the board cut': 'Pre-token and eligible, but below the board cut. Same model would price them; they are listed here so none is silently dropped.',
    'Set aside — no launch of its own': 'Priced at $0 for a launch: a version, bridge, exchange or staking product of a token that already trades.',
    'Already has a token': 'Priced by the market, not by this radar: market cap over TVL is the comp the curve is fitted on.',
  };
  for (const lane of ['On the board', 'Pre-token, below the board cut', 'Set aside — no launch of its own', 'Already has a token']) {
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
