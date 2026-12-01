// v5 candidate builders and the logistic odds (§7). Every test pins
// a property the gate relies on: robustness to outliers, the
// regime fallbacks, the calibration shift, and the logistic odds
// staying in bounds and deterministic. None of these tests asserts a
// candidate WINS — the gate decides that on the real snapshot, and
// on it every v5 candidate loses (see docs/VALIDATION.md).

import test from 'node:test';
import assert from 'node:assert/strict';
import { huberOls, ols, olsMulti, wols } from '../lib/regress.ts';
import { buildModel, V3_SPEC } from '../lib/fit.ts';
import {
  ageRegimeBuild, calibratedBuild, eraRegimeBuild, evalLogistic,
  fitLogistic, ratioBuild,
} from '../lib/candidates.ts';
import type { CompPoint } from '../lib/comps.ts';
import type { SnapProtocol } from '../lib/types.ts';
import { fixtureSnapshot } from './fixtures.ts';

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

const proto = (slug: string, listed: string, tvl = 1_000_000_000, change = 0): SnapProtocol => ({
  slug, name: slug, category: 'Lending', chains: ['Ethereum'],
  change_7d: change, gecko_id: null, listed_at: listed,
  mcap_usd: null, symbol: null, tvl_usd: tvl,
});

test('huberOls recovers the line when one point is a gross outlier', () => {
  const pts = [1, 2, 3, 4, 5].map((i) => pt(i));
  pts.push({ x: 6, y: 100, slug: 'outlier', listed: '2020-01-01' });
  const plain = ols(pts);
  const robust = huberOls(pts);
  // The outlier drags OLS far off the true slope 2; Huber stays close.
  assert.ok(Math.abs(plain.slope - 2) > 5, `OLS slope ${plain.slope} should be dragged by the outlier`);
  assert.ok(Math.abs(robust.slope - 2) < 0.6, `Huber slope ${robust.slope} should stay near 2`);
  assert.ok(Math.abs(robust.intercept - 1) < 1.5, `Huber intercept ${robust.intercept} should stay near 1`);
});

test('huberOls equals ols when there is no outlier', () => {
  const pts = [1, 2, 3, 4, 5].map((i) => pt(i));
  const plain = ols(pts);
  const robust = huberOls(pts);
  assert.ok(Math.abs(robust.slope - plain.slope) < 1e-9, `slopes ${robust.slope} vs ${plain.slope}`);
  assert.ok(Math.abs(robust.intercept - plain.intercept) < 1e-9, `intercepts differ`);
});

test('wols with zero weight ignores the point', () => {
  const pts = [pt(1), pt(2), { x: 3, y: 99, slug: 'bad', listed: '2020-01-01' }];
  const w = wols(pts, [1, 1, 0]);
  const two = ols(pts.slice(0, 2));
  assert.ok(Math.abs(w.slope - two.slope) < 1e-9, `slope ${w.slope} vs ${two.slope}`);
  assert.ok(Math.abs(w.intercept - two.intercept) < 1e-9, `intercept ${w.intercept} vs ${two.intercept}`);
});

test('olsMulti solves a two-variable plane', () => {
  // y = 1 + 2*x + 3*z, with x and z stored on the point.
  const pts: CompPoint[] = [
    { x: 0, y: 1, slug: 'a', listed: '2020-01-01' },
    { x: 1, y: 3, slug: 'b', listed: '2020-01-01' },
    { x: 0, y: 4, slug: 'c', listed: '2020-01-01' },
    { x: 1, y: 6, slug: 'd', listed: '2020-01-01' },
    { x: 2, y: 5, slug: 'e', listed: '2020-01-01' },
    { x: 1, y: 9, slug: 'f', listed: '2020-01-01' },
  ];
  // Recover z from y: z = (y - 1 - 2x) / 3 — encode it as the second
  // feature through the closure, the way fit.ts does for real terms.
  const beta = olsMulti(pts, (p) => [1, p.x, (p.y - 1 - 2 * p.x) / 3]);
  assert.ok(Math.abs((beta[0] as number) - 1) < 1e-6, `intercept ${beta[0]}`);
  assert.ok(Math.abs((beta[1] as number) - 2) < 1e-6, `x ${beta[1]}`);
  assert.ok(Math.abs((beta[2] as number) - 3) < 1e-6, `z ${beta[2]}`);
});

test('ratioBuild prices the median ratio and stays finite', () => {
  const pts = [7, 8, 9, 10].map((i) => pt(i, 3.194, 0.498));
  const predict = ratioBuild(pts, protos(pts), '2026-11-14');
  const v = predict(proto('x', '2024-01-01', 1_000_000_000));
  assert.ok(Number.isFinite(v) && v > 0, `ratio prediction ${v}`);
  // A bigger TVL prices a bigger implied value.
  const bigger = predict(proto('x', '2024-01-01', 10_000_000_000));
  assert.ok(bigger > v, `bigger TVL ${bigger} should exceed ${v}`);
});

test('ageRegimeBuild falls back to the global model when a regime is empty', () => {
  // All comps young: the old regime has nobody, so an old protocol
  // must be priced by the global model, not by an empty regime.
  const pts = [7, 8, 9, 10].map((i) => ({ ...pt(i, 3.194, 0.498), listed: '2025-06-01' }));
  const ps = protos(pts);
  const predict = ageRegimeBuild(pts, ps, '2026-11-14');
  const global = buildModel(V3_SPEC, pts, ps, '2026-11-14');
  const old = proto('old', '2020-01-01');
  assert.ok(Math.abs(predict(old) - global.predict(old)) < 1e-9, 'old protocol falls back to global');
  const young = proto('young', '2026-01-01');
  assert.ok(Number.isFinite(predict(young)), 'young protocol predicts finite');
});

test('eraRegimeBuild splits pre/post 2022 and stays finite', () => {
  const pre = [7, 8, 9].map((i) => ({ ...pt(i, 3.194, 0.498), listed: '2020-06-01' }));
  const post = [7, 8, 9].map((i) => ({ ...pt(i, 3.194, 0.498), listed: '2023-06-01' }));
  const pts = [...pre, ...post];
  const predict = eraRegimeBuild(pts, protos(pts), '2026-11-14');
  assert.ok(Number.isFinite(predict(proto('a', '2020-01-01'))), 'pre-2022 predicts finite');
  assert.ok(Number.isFinite(predict(proto('b', '2024-01-01'))), 'post-2022 predicts finite');
  assert.ok(Number.isFinite(predict(proto('c', null as unknown as string))), 'unknown date predicts finite');
});

test('calibratedBuild shifts predictions by the median residual', () => {
  const pts = [7, 8, 9, 10].map((i) => pt(i, 3.194, 0.498));
  // Push one comp's y up so the median residual is non-zero.
  pts[3] = { ...pts[3] as CompPoint, y: (pts[3] as CompPoint).y + 0.4 };
  const ps = protos(pts);
  const base = buildModel(V3_SPEC, pts, ps, '2026-11-14');
  const predict = calibratedBuild(pts, ps, '2026-11-14');
  const q = proto('x', '2024-01-01');
  const res = pts.map((pt) => pt.y - base.predict(ps.get(pt.slug) as SnapProtocol));
  const sorted = [...res].sort((a, b) => a - b);
  const med = (sorted[1] as number) + (sorted[2] as number);
  const shift = med / 2;
  assert.ok(Math.abs(predict(q) - (base.predict(q) + shift)) < 1e-9, `shift ${predict(q) - base.predict(q)} vs median residual ${shift}`);
});

test('fitLogistic outputs stay in [0.05, 0.95], rise with age, and are deterministic', () => {
  const snap = fixtureSnapshot();
  const fit = fitLogistic(snap.protocols, snap.as_of, { tvl: false, growth: false, chains: false });
  const young = fit(proto('young', '2026-06-01'));
  const old = fit(proto('old', '2020-01-01'));
  assert.ok(young >= 0.05 && young <= 0.95, `young odds ${young}`);
  assert.ok(old >= 0.05 && old <= 0.95, `old odds ${old}`);
  assert.ok(old > young, `old ${old} should exceed young ${young}`);
  const fit2 = fitLogistic(snap.protocols, snap.as_of, { tvl: false, growth: false, chains: false });
  assert.equal(fit2(proto('old', '2020-01-01')), old, 'same fit, same odds');
});

test('evalLogistic returns finite Brier and log-loss on the fixture snapshot', () => {
  const snap = fixtureSnapshot();
  const s = evalLogistic({ tvl: true, growth: true, chains: true }, snap.protocols, snap.as_of);
  assert.ok(Number.isFinite(s.brier) && s.brier >= 0 && s.brier <= 1, `fold Brier ${s.brier}`);
  assert.ok(Number.isFinite(s.logloss) && s.logloss >= 0, `fold log-loss ${s.logloss}`);
  assert.ok(Number.isFinite(s.brier_time) && s.brier_time >= 0 && s.brier_time <= 1, `time Brier ${s.brier_time}`);
  assert.ok(Number.isFinite(s.logloss_time) && s.logloss_time >= 0, `time log-loss ${s.logloss_time}`);
});
