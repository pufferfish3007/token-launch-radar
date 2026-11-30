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

// ---------------------------------------------------------------- graph

/** Relationship graph over the board: two protocols are linked when
 *  they share a chain (weight 2 per shared chain) or a category
 *  (weight 1). Each node keeps its 4 strongest neighbours, so the
 *  graph stays readable. Positions are a deterministic radial layout:
 *  categories take angular sectors by size, rank sets the radius, so
 *  the same snapshot always draws the same picture. This is a graph
 *  of shared infrastructure, not of transactions — the snapshot
 *  carries no transactions. */
export function buildGraph(rows: BoardRow[]): GraphData {
  const cats = new Map<string, BoardRow[]>();
  for (const r of rows) {
    const list = cats.get(r.category) ?? [];
    list.push(r);
    cats.set(r.category, list);
  }
  const catOrder = [...cats.entries()].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
  const W = 900;
  const H = 600;
  const cx = W / 2;
  const cy = H / 2;
  const maxLog = Math.max(...rows.map((r) => Math.log10(Math.max(1, r.tvl_usd))));
  const nodes: GraphData['nodes'] = [];
  let angle = -Math.PI / 2;
  const total = rows.length;
  for (const [cat, list] of catOrder) {
    const span = (list.length / total) * Math.PI * 2;
    const sorted = [...list].sort((a, b) => a.rank - b.rank);
    sorted.forEach((r, i) => {
      const a = angle + ((i + 0.5) / list.length) * span;
      const rad = 60 + ((r.rank - 1) / Math.max(1, total - 1)) * 230;
      const x = Math.round(cx + rad * Math.cos(a));
      const y = Math.round(cy + rad * Math.sin(a) * 0.72);
      nodes.push({
        slug: r.slug, name: r.name, x, y,
        r: Math.round((3 + 7 * (Math.log10(Math.max(1, r.tvl_usd)) / maxLog)) * 10) / 10,
        verdict: r.verdict, category: cat,
      });
    });
    angle += span;
  }
  const chainSets = new Map<string, Set<string>>();
  for (const r of rows) chainSets.set(r.slug, new Set(r.chains));
  const edgeKeys = new Set<string>();
  const edges: GraphData['edges'] = [];
  for (const r of rows) {
    const scored: { slug: string; score: number; shared: number; sameCat: boolean }[] = [];
    for (const o of rows) {
      if (o.slug === r.slug) continue;
      const a = chainSets.get(r.slug) as Set<string>;
      const b = chainSets.get(o.slug) as Set<string>;
      let shared = 0;
      for (const c of a) if (b.has(c)) shared += 1;
      if (shared === 0 && o.category !== r.category) continue;
      const sameCat = o.category === r.category;
      const tvlClose = 1 - Math.abs(Math.log10(o.tvl_usd) - Math.log10(r.tvl_usd)) / 6;
      scored.push({ slug: o.slug, score: 2 * shared + (sameCat ? 1 : 0) + Math.max(0, tvlClose), shared, sameCat });
    }
    scored.sort((x, y) => y.score - x.score || (x.slug < y.slug ? -1 : 1));
    for (const s of scored.slice(0, 4)) {
      const key = [r.slug, s.slug].sort().join('|');
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push({ a: r.slug, b: s.slug, shared_chains: s.shared, same_category: s.sameCat });
    }
  }
  edges.sort((a, b) => (a.a < b.a ? -1 : a.a > b.a ? 1 : a.b < b.b ? -1 : 1));
  return { nodes, edges };
}

// ---------------------------------------------------------------- flows

/** TVL flows, lane to chain. ALLOCATION RULE, stated, not measured:
 *  a protocol's TVL is split equally across its chains, because the
 *  snapshot records no per-chain TVL. Links are shown only for the
 *  top 8 chains by TVL, so the picture stays readable. */
export function buildFlows(snap: Snapshot, laneOf: (p: SnapProtocol) => string): FlowData {
  const laneTvl = new Map<string, { tvl: number; count: number }>();
  const chainTvl = new Map<string, { tvl: number; count: number }>();
  const linkTvl = new Map<string, number>();
  for (const p of snap.protocols) {
    const lane = laneOf(p);
    const le = laneTvl.get(lane) ?? { tvl: 0, count: 0 };
    le.tvl += p.tvl_usd;
    le.count += 1;
    laneTvl.set(lane, le);
    const share = p.tvl_usd / Math.max(1, p.chains.length);
    for (const c of p.chains) {
      const ce = chainTvl.get(c) ?? { tvl: 0, count: 0 };
      ce.tvl += share;
      ce.count += 1;
      chainTvl.set(c, ce);
      const key = `${lane}|${c}`;
      linkTvl.set(key, (linkTvl.get(key) ?? 0) + share);
    }
  }
  const chains = [...chainTvl.entries()]
    .map(([chain, v]) => ({ chain, tvl_usd: Math.round(v.tvl), count: v.count }))
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, 8);
  const topChains = new Set(chains.map((c) => c.chain));
  const links: FlowData['links'] = [];
  for (const [key, tvl] of linkTvl) {
    const [from, to] = key.split('|') as [string, string];
    if (!topChains.has(to)) continue;
    links.push({ from, to, tvl_usd: Math.round(tvl) });
  }
  links.sort((a, b) => b.tvl_usd - a.tvl_usd);
  return {
    lanes: [...laneTvl.entries()].map(([lane, v]) => ({ lane, tvl_usd: Math.round(v.tvl), count: v.count })),
    chains,
    links,
  };
}

// ---------------------------------------------------------------- signals

/** Outlier signals: growth more than two standard deviations from its
 *  category's mean 7-day change, TVL above its category's 95th
 *  percentile, and single-chain protocols over $1B TVL. Each signal
 *  names its rule and its strength, so a reader can check it. */
export function buildSignals(snap: Snapshot, board: BoardRow[]): Signal[] {
  const out: Signal[] = [];
  const byCat = new Map<string, SnapProtocol[]>();
  for (const p of snap.protocols) {
    const list = byCat.get(p.category ?? 'Unknown') ?? [];
    list.push(p);
    byCat.set(p.category ?? 'Unknown', list);
  }
  // Growth outliers, per category.
  const growth: Signal[] = [];
  for (const [cat, list] of byCat) {
    const ch = list.map((p) => p.change_7d).filter((x): x is number => x !== null);
    if (ch.length < 5) continue;
    const m = ch.reduce((a, b) => a + b, 0) / ch.length;
    const sd = stdev(ch);
    if (sd === 0) continue;
    for (const p of list) {
      if (p.change_7d === null) continue;
      const z = (p.change_7d - m) / sd;
      if (Math.abs(z) > 2) {
        growth.push({
          slug: p.slug, name: p.name, kind: 'growth-outlier',
          detail: `${cat}: 7-day change ${p.change_7d}% vs category mean ${m.toFixed(1)}% (z=${z.toFixed(1)})`,
          strength: Math.round(Math.abs(z) * 10) / 10,
        });
      }
    }
  }
  growth.sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...growth.slice(0, 12));
  // TVL outliers, per category.
  const tvlOut: Signal[] = [];
  for (const [cat, list] of byCat) {
    const tvls = list.map((p) => p.tvl_usd).sort((a, b) => a - b);
    const p95 = percentile(tvls, 0.95);
    for (const p of list) {
      if (p.tvl_usd >= p95 && list.length >= 5) {
        tvlOut.push({
          slug: p.slug, name: p.name, kind: 'tvl-outlier',
          detail: `${cat}: TVL $${Math.round(p.tvl_usd / 1e6)}M, at or above the category's 95th percentile ($${Math.round(p95 / 1e6)}M)`,
          strength: Math.round((p.tvl_usd / Math.max(1, p95)) * 10) / 10,
        });
      }
    }
  }
  tvlOut.sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...tvlOut.slice(0, 8));
  // Single-chain whales.
  const whales = board
    .filter((r) => r.chains.length === 1 && r.tvl_usd >= 1_000_000_000)
    .map((r) => ({
      slug: r.slug, name: r.name, kind: 'single-chain-whale',
      detail: `TVL $${Math.round(r.tvl_usd / 1e6)}M on one chain (${r.chains[0]}) — all of it in one place`,
      strength: Math.round((r.tvl_usd / 1e9) * 10) / 10,
    }))
    .sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...whales.slice(0, 10));
  out.sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  return out.slice(0, 30);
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
