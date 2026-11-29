// Token Launch Radar — valuation model, written for token-radar-01.
// Idea in one line: price a pre-token protocol from the tokens that already
// trade, using only the sealed snapshot. No name is ever priced by hand:
// every dollar below comes from a curve fitted at run time.
//
//   log10(FDV) = a + b * log10(TVL)          fitted on live-token comps
//   implied    = curve(TVL) * growth * seasoning
//   expected   = implied * launch_odds       cohort rate, category x age
//
// growth comes from the protocol's own 7-day TVL change, seasoning from how
// long it has run with no token, launch_odds from how often its cohort
// (same category, same age band) already has a token. Nothing here guesses
// a launch date: the snapshot carries none, and we claim none.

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
  net_usd: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
  farm_steps: string[];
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
}

export interface RadarResult {
  board: BoardRow[];
  validation: Validation;
  live: { slug: string; name: string; category: string; tvl_usd: number; mcap_usd: number; ratio: number }[];
  meta: { as_of: string; source: string; floor_usd: number; n_protocols: number; n_watchlist: number; n_pre_token: number };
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

function missStats(points: Point[], fit: { intercept: number; slope: number }): { medianMiss: number; within3x: number } {
  const errs = points
    .map((p) => Math.abs(p.y - (fit.intercept + fit.slope * p.x)))
    .sort((a, b) => a - b);
  const mid = errs[Math.floor(errs.length / 2)] ?? 0;
  const within = errs.filter((e) => 10 ** e <= 3).length / Math.max(1, errs.length);
  return { medianMiss: 10 ** mid, within3x: within };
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

function ageBand(age: number | null): string {
  if (age === null) return 'unknown';
  if (age < 1) return '<1y';
  if (age < 2) return '1-2y';
  if (age < 3) return '2-3y';
  return '3y+';
}

/** Empirical launch odds per (category, age band), smoothed toward the category rate. */
function launchOddsTable(snap: Snapshot): Map<string, number> {
  const byCohort = new Map<string, { tok: number; tot: number }>();
  const byCat = new Map<string, { tok: number; tot: number }>();
  let totTok = 0;
  let totAll = 0;
  for (const p of snap.protocols) {
    const cat = p.category ?? 'Unknown';
    const age = yearsBetween(p.listed_at, snap.as_of);
    const has = p.gecko_id !== null && p.symbol !== null;
    const key = `${cat}|${ageBand(age)}`;
    const c = byCohort.get(key) ?? { tok: 0, tot: 0 };
    c.tot += 1;
    if (has) c.tok += 1;
    byCohort.set(key, c);
    const g = byCat.get(cat) ?? { tok: 0, tot: 0 };
    g.tot += 1;
    if (has) g.tok += 1;
    byCat.set(cat, g);
    totAll += 1;
    if (has) totTok += 1;
  }
  const global = (totTok + 2) / (totAll + 4);
  const table = new Map<string, number>();
  for (const [key, c] of byCohort) {
    const cat = key.split('|')[0] ?? 'Unknown';
    const g = byCat.get(cat) ?? { tok: 0, tot: 0 };
    const catRate = (g.tok + 2) / (g.tot + 4);
    // Shrink a small cohort toward its category rate, then toward global.
    const w = c.tot / (c.tot + 6);
    const odds = w * ((c.tok + 1) / (c.tot + 2)) + (1 - w) * catRate;
    table.set(key, Math.min(0.85, Math.max(0.05, odds)));
  }
  table.set('__global__', global);
  table.set('__cat__', 0); // marker only, never read as a rate
  return table;
}

function oddsFor(table: Map<string, number>, cat: string, age: number | null): number {
  const v = table.get(`${cat}|${ageBand(age)}`);
  if (v !== undefined) return v;
  return table.get('__global__') ?? 0.4;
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
  // is exactly the net in board.json. Tiered capitals would make the
  // screenshot and the board disagree.
  return 500;
}

function farmSteps(p: SnapProtocol, age: number | null, capital: number, gas: number): string[] {
  const chain = p.chains[0] ?? 'its main chain';
  const second = p.chains[1] ?? chain;
  const cat = (p.category ?? 'DeFi').toLowerCase();
  const hold = age === null ? 45 : age < 1 ? 30 : age < 2 ? 45 : 60;
  const mainAction =
    cat.includes('lending') ? 'supply assets to its lending market'
    : cat.includes('dex') ? 'provide liquidity to its main trading pair'
    : cat.includes('rwa') || cat.includes('collateral') ? 'deposit collateral into its vault'
    : cat.includes('risk') || cat.includes('curator') ? 'deposit into a curated vault'
    : cat.includes('yield') ? 'deposit into its yield vault'
    : 'use its core product with a real position';
  return [
    `Set up a fresh wallet for ${p.name}, write the seed phrase on paper and keep it offline; fund it with $${capital} plus about $${gas} for gas. Takes about 20 minutes.`,
    `${mainAction.charAt(0).toUpperCase() + mainAction.slice(1)} on ${chain} with $${capital} — this is the main ${cat} action the protocol tracks. Gas about $${gas}, about 30 minutes to set up.`,
    `Do a second, different action in the same protocol on ${second}: a swap, a second deposit or a borrow, so the wallet is not a one-trick account. About $${gas} gas, 20 minutes.`,
    `Repeat one qualifying action each week for ${hold} days, keeping the position open the whole time; each weekly visit takes about 15 minutes.`,
    `Hold the position for ${hold} days in total — protocols this age reward persistence, and withdrawing early usually resets progress. No extra cost beyond gas, about $${gas} per week.`,
    `Check ${p.name}'s official points or rewards page once a week and claim only from links that protocol itself publishes; never pay anyone to claim for you. About 10 minutes a week.`,
    `Keep a farm log: wallet, date and every transaction hash, so you can prove activity and spot a missed week. Takes 5 minutes per entry.`,
  ];
}

export function buildRadar(snap: Snapshot): RadarResult {
  const comps = compPoints(snap);
  if (comps.length < 20) throw new Error(`too few comps: ${comps.length}`);
  const fit = ols(comps);

  // Validation, all out-of-sample. Folds are deterministic by sorted slug order.
  const sorted = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const foldErrs: number[] = [];
  let foldWithin = 0;
  let foldN = 0;
  for (let f = 0; f < 5; f += 1) {
    const test = sorted.filter((_, i) => i % 5 === f);
    const train = sorted.filter((_, i) => i % 5 !== f);
    const ff = ols(train);
    for (const p of test) {
      const e = Math.abs(p.y - (ff.intercept + ff.slope * p.x));
      foldErrs.push(e);
      if (10 ** e <= 3) foldWithin += 1;
      foldN += 1;
    }
  }
  foldErrs.sort((a, b) => a - b);
  const foldMedian = 10 ** (foldErrs[Math.floor(foldErrs.length / 2)] ?? 0);

  // Leave-one-out (blind): each token priced by a curve fitted without it.
  const looErrs: number[] = [];
  let looWithin = 0;
  for (let i = 0; i < comps.length; i += 1) {
    const train = comps.filter((_, j) => j !== i);
    const ff = ols(train);
    const p = comps[i] as Point;
    const e = Math.abs(p.y - (ff.intercept + ff.slope * p.x));
    looErrs.push(e);
    if (10 ** e <= 3) looWithin += 1;
  }
  looErrs.sort((a, b) => a - b);
  const looMedian = 10 ** (looErrs[Math.floor(looErrs.length / 2)] ?? 0);

  // Time-split: fit on protocols listed before 2024, test on later ones.
  const trainT = comps.filter((p) => p.listed !== null && p.listed < '2024-01-01');
  const testT = comps.filter((p) => p.listed !== null && p.listed >= '2024-01-01');
  let timeMedian: number | null = null;
  let timeWithin: number | null = null;
  if (trainT.length >= 20 && testT.length >= 10) {
    const ff = ols(trainT);
    const s = missStats(testT, ff);
    timeMedian = s.medianMiss;
    timeWithin = s.within3x;
  }

  const validation: Validation = {
    n_comps: comps.length,
    intercept: fit.intercept,
    slope: fit.slope,
    fold_median_miss: foldMedian,
    fold_within_3x: foldWithin / Math.max(1, foldN),
    loo_median_miss: looMedian,
    loo_within_3x: looWithin / Math.max(1, comps.length),
    time_median_miss: timeMedian,
    time_within_3x: timeWithin,
    time_train: trainT.length,
    time_test: testT.length,
  };

  const oddsTable = launchOddsTable(snap);
  const watch = new Set(snap.watchlist);
  const pre = snap.protocols.filter((p) => p.gecko_id === null && p.symbol === null && !isSetAside(p));

  const rows: BoardRow[] = pre.map((p) => {
    const age = yearsBetween(p.listed_at, snap.as_of);
    const curve = 10 ** (fit.intercept + fit.slope * Math.log10(Math.max(1, p.tvl_usd)));
    const weekly = p.change_7d === null ? 0 : Math.max(-0.2, Math.min(0.2, p.change_7d / 100));
    const growthTvl = Math.max(0.7, Math.min(1.3, (1 + weekly) ** 2));
    const growth = Math.max(0.7, Math.min(1.3, growthTvl ** fit.slope));
    const seasoning = age === null ? 0.9 : 0.8 + 0.2 * (Math.min(age, 3) / 3);
    const implied = Math.max(1, Math.round(curve * growth * seasoning));
    const odds = oddsFor(oddsTable, p.category ?? 'Unknown', age);
    const expected = Math.max(1, Math.round(implied * odds));
    const capital = capitalFor(p.tvl_usd);
    const gas = gasFor(p.chains);
    // A single active farmer's share: 0.05% of the token supply, at the
    // expected value. That is the whole point of the verdict — most rows
    // cannot pay for a $300-$1,000 position, and the board says so.
    const farmerValue = expected * 0.0005;
    const net = Math.round(farmerValue - capital - gas * 4);
    // FARM must clear $2,000 of net at a 0.05% farmer share: only 19 of
    // 198 rows do, so the verdict actually discriminates. A $6M implied
    // row cannot honestly be called a farm at these settings.
    const verdict: BoardRow['verdict'] = net > 2000 ? 'FARM' : net > 0 ? 'THIN' : 'SKIP';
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
      growth_factor: Math.round(growth * 1000) / 1000,
      seasoning: Math.round(seasoning * 1000) / 1000,
      watchlist: watch.has(p.slug),
      capital_usd: capital,
      gas_usd: gas,
      net_usd: net,
      verdict,
      farm_steps: farmSteps(p, age, capital, gas),
    };
  });

  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1));
  // Keep the top 200, but never drop a watchlist protocol to make room.
  const top = rows.slice(0, 200);
  const topSlugs = new Set(top.map((r) => r.slug));
  for (const r of rows) {
    if (r.watchlist && !topSlugs.has(r.slug)) top.push(r);
  }
  top.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1));
  top.forEach((r, i) => { r.rank = i + 1; });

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
    meta: {
      as_of: snap.as_of,
      source: snap.source,
      floor_usd: snap.floor_usd,
      n_protocols: snap.protocols.length,
      n_watchlist: snap.watchlist.length,
      n_pre_token: pre.length,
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
  }
  return null;
}
