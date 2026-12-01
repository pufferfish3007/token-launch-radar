// Lanes, labels, the relationship graph, TVL flows, outlier signals
// and chain/category aggregates. Everything here is derived from the
// snapshot's ten fields by rules written as code — no name is ever
// placed by hand, and every rule is documented in docs/ENTITIES.md
// and docs/GRAPH.md, including the one allocation assumption the flows
// make (a protocol's TVL is split equally across its chains).

import type {
  BoardRow, CategoryAgg, ChainAgg, FlowData, GraphData, LabelDef,
  LaneRow, LaneSummary, Signal, Snapshot, SnapProtocol,
} from './types.ts';
import { hasToken } from './snapshot.ts';
import { median, percentile, stdev } from './util.ts';

const BAD_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);

const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isVersioned(name: string): boolean {
  return VERSION_TAIL.test(name);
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

/** Every one of the 758 protocols, exactly one lane each. */
export function classifyLanes(snap: Snapshot, boardSlugs: Set<string>, boardSize: number): { lanes: LaneSummary[]; laneRows: LaneRow[] } {
  const lanes: LaneSummary[] = [];
  const laneRows: LaneRow[] = [];
  const laneCounts = new Map<string, number>();
  const laneTvl = new Map<string, number>();
  const addLane = (lane: string, p: SnapProtocol, reason: string) => {
    laneCounts.set(lane, (laneCounts.get(lane) ?? 0) + 1);
    laneTvl.set(lane, (laneTvl.get(lane) ?? 0) + p.tvl_usd);
    laneRows.push({ slug: p.slug, name: p.name, lane, reason, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd });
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
      addLane('Pre-token, below the board cut', p, 'pre-token and eligible, but its implied value sits below the board cut of ' + boardSize + ' rows');
    }
  }
  laneRows.sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  const laneReasons: Record<string, string> = {
    'On the board': 'All ' + boardSize + ' eligible pre-token protocols, watchlist included. Valued by the fitted curve — nothing eligible sits below a cut.',
    'Pre-token, below the board cut': 'Pre-token and eligible, but below the board cut. Same model would price them; they are listed here so none is silently dropped.',
    'Token-adjacent — no launch of its own': 'Priced at $0 for a launch: a version, bridge, staking or wrapped product of a token that already trades, or a listing of such a symbol.',
    'Exchange — not a launch candidate': 'Centralised exchange products (CEX category or an exchange name). They hold TVL but are not protocols that could issue their own token.',
    'Already has a token': 'Priced by the market, not by this radar: market cap over TVL is the comp the curve is fitted on.',
  };
  for (const lane of ['On the board', 'Pre-token, below the board cut', 'Token-adjacent — no launch of its own', 'Exchange — not a launch candidate', 'Already has a token']) {
    const count = laneCounts.get(lane) ?? 0;
    if (count > 0) lanes.push({ lane, count, reason: laneReasons[lane] as string });
  }
  return { lanes, laneRows };
}

// ---------------------------------------------------------------- labels

export interface LabelContext {
  age: number | null;
  catComps: number;
  watchlist: boolean;
  tvlP95: number;
}

/** Derived labels, one rule each. A label is a fact about the
 *  snapshot's fields, never an identity: 'whale-tvl' means the TVL is
 *  above the 95th percentile, nothing more. */
export function labelsFor(p: SnapProtocol, ctx: LabelContext): string[] {
  const out: string[] = [];
  if (ctx.watchlist) out.push('watchlist');
  if (p.chains.length >= 3) out.push('multi-chain');
  if (p.chains.length === 1) out.push('single-chain');
  if (p.change_7d !== null && p.change_7d >= 10) out.push('fast-grower');
  if (p.change_7d !== null && p.change_7d <= -10) out.push('falling');
  if (ctx.age !== null && ctx.age >= 3) out.push('seasoned');
  if (ctx.age !== null && ctx.age < 1) out.push('new-listing');
  if (p.tvl_usd >= ctx.tvlP95) out.push('whale-tvl');
  if (ctx.catComps < 3) out.push('thin-evidence');
  return out;
}

export const LABEL_RULES: Record<string, string> = {
  'watchlist': 'on the snapshot watchlist (TVL ≥ $50M, no token recorded, not a wrapped/staked/bridged product)',
  'multi-chain': 'runs on 3 or more chains',
  'single-chain': 'runs on exactly 1 chain — concentrated, not diversified',
  'fast-grower': 'TVL up 10% or more in 7 days',
  'falling': 'TVL down 10% or more in 7 days',
  'seasoned': 'tracked for 3 years or more without a token',
  'new-listing': 'tracked for under a year',
  'whale-tvl': 'TVL at or above the 95th percentile of all 758 protocols',
  'thin-evidence': 'its category has fewer than 3 live-token comps behind the curve',
};

export function buildLabels(rows: BoardRow[]): LabelDef[] {
  const counts = new Map<string, number>();
  for (const r of rows) for (const l of r.labels) counts.set(l, (counts.get(l) ?? 0) + 1);
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count, rule: LABEL_RULES[label] ?? '' }))
    .sort((a, b) => b.count - a.count || (a.label < b.label ? -1 : 1));
}

// ---------------------------------------------------------------- aggregates

export function buildChainAggs(snap: Snapshot, board: BoardRow[]): ChainAgg[] {
  const byChain = new Map<string, { n: number; tvl: number; board: BoardRow[] }>();
  for (const p of snap.protocols) {
    for (const c of p.chains) {
      const e = byChain.get(c) ?? { n: 0, tvl: 0, board: [] as BoardRow[] };
      e.n += 1;
      e.tvl += p.tvl_usd / p.chains.length;
      byChain.set(c, e);
    }
  }
  const boardBySlug = new Map(board.map((r) => [r.slug, r]));
  for (const r of board) {
    for (const c of r.chains) {
      const e = byChain.get(c);
      if (e) e.board.push(r);
    }
  }
  return [...byChain.entries()]
    .map(([chain, e]) => ({
      chain,
      n_protocols: e.n,
      n_board: e.board.length,
      tvl_usd: Math.round(e.tvl),
      median_odds: e.board.length === 0 ? null : Math.round(median(e.board.map((r) => r.launch_odds)) * 1000) / 1000,
      top_farm: e.board.filter((r) => r.verdict === 'FARM').sort((a, b) => a.rank - b.rank).slice(0, 3).map((r) => r.slug),
    }))
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, 20);
}

export function buildCategoryAggs(snap: Snapshot, board: BoardRow[], catComps: Map<string, number>): CategoryAgg[] {
  const byCat = new Map<string, { n: number; tvl: number; board: BoardRow[] }>();
  for (const p of snap.protocols) {
    const cat = p.category ?? 'Unknown';
    const e = byCat.get(cat) ?? { n: 0, tvl: 0, board: [] as BoardRow[] };
    e.n += 1;
    e.tvl += p.tvl_usd;
    byCat.set(cat, e);
  }
  for (const r of board) {
    const e = byCat.get(r.category);
    if (e) e.board.push(r);
  }
  return [...byCat.entries()]
    .map(([category, e]) => ({
      category,
      n_protocols: e.n,
      n_board: e.board.length,
      tvl_usd: Math.round(e.tvl),
      median_odds: e.board.length === 0 ? null : Math.round(median(e.board.map((r) => r.launch_odds)) * 1000) / 1000,
      n_comps: catComps.get(category) ?? 0,
      top_farm: e.board.filter((r) => r.verdict === 'FARM').sort((a, b) => a.rank - b.rank).slice(0, 3).map((r) => r.slug),
    }))
    .sort((a, b) => b.tvl_usd - a.tvl_usd);
}
