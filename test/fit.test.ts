import test from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, V3_SPEC } from '../lib/fit.ts';
import { ols } from '../lib/regress.ts';
import type { CompPoint } from '../lib/comps.ts';
import type { SnapProtocol } from '../lib/types.ts';

// CompPoint is log-space: x = log10(TVL), y = log10(market cap).
const pt = (i: number, intercept = 1, slope = 2): CompPoint => ({
  x: i, y: intercept + slope * i, slug: `p${i}`, listed: '2020-01-01',
});

const protos = (pts: CompPoint[]): Map<string, SnapProtocol> => {
  const m = new Map<string, SnapProtocol>();
  for (const p of pts) {
    m.set(p.slug, {
      slug: p.slug, name: p.slug, category: 'Lending', chains: ['Ethereum'],
      change_7d: 0, gecko_id: 'x', listed_at: p.listed,
      mcap_usd: 10 ** p.y, symbol: 'X', tvl_usd: 10 ** p.x,
    });
  }
  return m;
};

test('ols recovers a perfect line', () => {
  const pts = [1, 2, 3, 4, 5].map((i) => pt(i));
  const f = ols(pts);
  assert.ok(Math.abs(f.intercept - 1) < 1e-9, `intercept ${f.intercept}`);
  assert.ok(Math.abs(f.slope - 2) < 1e-9, `slope ${f.slope}`);
});

test('ols with no TVL variance returns slope 0 and the mean of y', () => {
  const pts: CompPoint[] = [
    { x: 2, y: 3, slug: 'a', listed: '2020-01-01' },
    { x: 2, y: Math.log10(2000), slug: 'b', listed: '2020-01-01' },
  ];
  const f = ols(pts);
  assert.equal(f.slope, 0);
  assert.ok(Math.abs(f.intercept - (3 + Math.log10(2000)) / 2) < 1e-9, `intercept ${f.intercept}`);
});

test('v3 model: growth is clamped, seasoning is bounded, prediction rises with TVL', () => {
  const pts = [7, 8, 9, 10].map((i) => pt(i, 3.194, 0.498));
  const m = buildModel(V3_SPEC, pts, protos(pts), '2026-11-14');
  const base: SnapProtocol = {
    slug: 'x', name: 'X', category: 'Lending', chains: ['Ethereum'],
    change_7d: 0, gecko_id: null, listed_at: '2024-01-01', mcap_usd: null,
    symbol: null, tvl_usd: 1_000_000_000,
  };
  // Clamp: +100% growth must equal +20% growth.
  assert.equal(m.growthFactor({ ...base, change_7d: 100 }), m.growthFactor({ ...base, change_7d: 20 }));
  // Seasoning: a protocol listed yesterday seasons down, an old one does not.
  const young = m.seasoning({ ...base, listed_at: '2026-11-01' });
  const old = m.seasoning({ ...base, listed_at: '2020-01-01' });
  assert.ok(young < old, `young ${young} should season below old ${old}`);
  assert.ok(young >= 0.79 && young <= 1, `seasoning ${young} in [0.8, 1]`);
  assert.ok(old >= 0.99 && old <= 1.01, `old seasoning ${old} ~ 1`);
  // Prediction is monotone in TVL.
  const lo = m.predict({ ...base, tvl_usd: 100_000_000 });
  const hi = m.predict({ ...base, tvl_usd: 10_000_000_000 });
  assert.ok(hi > lo, 'prediction rises with TVL');
  // A null listed_at seasons at 0.90 — between young (0.80) and old (1.00),
  // neither punished nor rewarded for missing data.
  assert.equal(m.seasoning({ ...base, listed_at: null }), 0.9);
});
