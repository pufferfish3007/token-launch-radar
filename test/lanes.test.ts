import test from 'node:test';
import assert from 'node:assert/strict';
import { isExchange, isSetAside, setAsideReason, classifyLanes, labelsFor } from '../lib/lanes.ts';
import { buildGraph } from '../lib/graph.ts';
import { fixtureSnapshot } from './fixtures.ts';
import type { SnapProtocol } from '../lib/types.ts';

const p = (over: Partial<SnapProtocol> & { slug: string }): SnapProtocol => ({
  name: over.slug, category: 'Lending', chains: ['Ethereum'], change_7d: 0,
  gecko_id: null, listed_at: null, mcap_usd: null, symbol: null,
  tvl_usd: 100_000_000, ...over,
});

test('set-aside rules: CEX, wrapped, staked, bridged, versioned', () => {
  assert.ok(isSetAside(p({ slug: 'binance-cex', name: 'Binance CEX', category: 'CEX' })));
  assert.ok(isSetAside(p({ slug: 'weth', name: 'Wrapped Ether' })));
  assert.ok(isSetAside(p({ slug: 'steth', name: 'Lido Staked Ether' })));
  assert.ok(isSetAside(p({ slug: 'aave-v3', name: 'Aave V3' })));
  assert.ok(isSetAside(p({ slug: 'bridge-x', name: 'Bridge X', category: 'Bridge' })));
  assert.ok(!isSetAside(p({ slug: 'aave', name: 'Aave' })));
  assert.ok(!isSetAside(p({ slug: 'usdt0', name: 'Tether USDt0' })), 'a plain stablecoin name is not set aside by name alone');
  assert.equal(setAsideReason(p({ slug: 'x', category: 'CEX' })), 'category CEX is a bridge, exchange or staking product, not a launch candidate');
  assert.equal(setAsideReason(p({ slug: 'x', name: 'Wrapped Ether' })), 'a wrapped or staked form of a token that already trades');
});

test('isExchange needs the category or the name', () => {
  assert.ok(isExchange(p({ slug: 'x', category: 'CEX' })));
  assert.ok(isExchange(p({ slug: 'binance-cex', name: 'Binance CEX', category: 'Lending' })));
  assert.ok(!isExchange(p({ slug: 'x', category: 'Lending' })));
});

test('classifyLanes accounts for every protocol exactly once', () => {
  const snap = fixtureSnapshot();
  const { lanes, laneRows } = classifyLanes(snap, new Set(['pre-0', 'pre-1']), 2);
  const total = lanes.reduce((s, l) => s + l.count, 0);
  assert.equal(total, snap.protocols.length, 'lanes sum to the snapshot');
  // Board rows are counted in the lane summary but have no lane row:
  // they are already priced on the board itself.
  assert.equal(laneRows.length, snap.protocols.length - 2, 'one lane row per non-board protocol');
  const board = lanes.find((l) => l.lane === 'On the board');
  assert.equal(board?.count, 2);
});

test('labelsFor derives labels from fields only', () => {
  const ctx = { age: 0.5, catComps: 5, watchlist: true, tvlP95: 1_000_000_000 };
  const labels = labelsFor(p({ slug: 'x', chains: ['Ethereum'], change_7d: 25, tvl_usd: 2_000_000_000 }), ctx);
  assert.ok(labels.includes('watchlist'));
  assert.ok(labels.includes('new-listing'));
  assert.ok(labels.includes('fast-grower'));
  assert.ok(labels.includes('single-chain'));
  assert.ok(labels.includes('whale-tvl'));
  const quiet = labelsFor(p({ slug: 'y', chains: ['Ethereum', 'Solana', 'Base'], change_7d: 0 }), { age: 4, catComps: 5, watchlist: false, tvlP95: 1_000_000_000 });
  assert.ok(quiet.includes('multi-chain'));
  assert.ok(quiet.includes('seasoned'));
  assert.ok(!quiet.includes('single-chain'));
});

test('buildGraph is deterministic and only links board rows', () => {
  const snap = fixtureSnapshot();
  const rows = snap.protocols.filter((x) => x.slug.startsWith('pre-')).map((x, i) => ({
    slug: x.slug, name: x.name, rank: i + 1, implied_value_usd: 1, expected_value_usd: 1,
    curve_value_usd: 1, tvl_usd: x.tvl_usd, category: x.category ?? 'Unknown',
    chains: x.chains, change_7d: x.change_7d, age_years: 1, launch_odds: 0.1,
    growth_factor: 1, seasoning: 1, watchlist: false, capital_usd: 500, gas_usd: 2,
    gas_actions: 3, hold_days: 7, hours_total: 1, net_usd: 1, net_per_hour_usd: 1,
    verdict: 'SKIP' as const, farm_steps: [], break_even_share: 0.01,
    break_even_implied_usd: 1, risk_score: 1, risk_label: 'low', labels: [],
  }));
  const g1 = buildGraph(rows);
  const g2 = buildGraph(rows);
  assert.equal(JSON.stringify(g1), JSON.stringify(g2), 'graph is deterministic');
  assert.equal(g1.nodes.length, rows.length);
  for (const e of g1.edges) {
    assert.ok(rows.some((r) => r.slug === e.a) && rows.some((r) => r.slug === e.b), 'edge endpoints are board rows');
  }
});
