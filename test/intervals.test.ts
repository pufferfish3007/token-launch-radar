// 80% conformal intervals (lib/intervals.ts): the point estimate
// never moves, the interval only says how wide the honest range is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calibrateIntervals, conformalQuantile, foldResiduals, intervalUsd } from '../lib/intervals.ts';
import { buildModel, V3_SPEC } from '../lib/fit.ts';
import { compPoints, V3_RULES } from '../lib/comps.ts';
import { parseSnapshot } from '../lib/snapshot.ts';
import { evalModel, medianMiss } from '../lib/validate.ts';
import { buildRadar } from '../lib/radar.ts';
import { fixtureSnapshot } from './fixtures.ts';
import type { CompPoint } from '../lib/comps.ts';
import type { SnapProtocol } from '../lib/types.ts';

test('conformalQuantile uses the finite-sample correction', () => {
  // n=10, level 0.8: k = ceil(11*0.8) = 9 -> 9th smallest.
  assert.equal(conformalQuantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.8), 9);
  assert.equal(conformalQuantile([1, 2, 3], 0.8), 3); // k = ceil(3.2) = 4, capped at 3
  assert.equal(conformalQuantile([], 0.8), 0);
});

test('intervalUsd always contains the point estimate', () => {
  for (const [pred, h] of [[7.5, 0.7], [9.0, 1.2], [6.0, 0], [8.3, 0.05]] as [number, number][]) {
    const { lo, hi } = intervalUsd(pred, h);
    const implied = Math.max(1, Math.round(10 ** pred));
    assert.ok(lo <= implied && implied <= hi, `pred ${pred} h ${h}: ${lo} <= ${implied} <= ${hi}`);
    assert.ok(lo >= 1 && hi >= lo);
  }
});

test('intervals on the fixture: widths follow band SDs, coverage sane, board rows contained', () => {
  const snap = fixtureSnapshot();
  const protos = new Map(snap.protocols.map((p) => [p.slug, p]));
  const comps = compPoints(snap, V3_RULES);
  assert.ok(comps.length >= 20, `fixture has ${comps.length} comps`);
  const build = (train: CompPoint[]) => {
    const m = buildModel(V3_SPEC, train, protos, snap.as_of);
    return (p: SnapProtocol) => m.predict(p);
  };
  const full = buildModel(V3_SPEC, comps, protos, snap.as_of);
  const cal = calibrateIntervals(comps, protos, snap.as_of, (p) => full.predict(p), build);
  assert.equal(cal.level, 0.8);
  assert.ok(cal.q > 0, `q ${cal.q}`);
  // Widths monotone in the band SDs (the normalised form guarantees it).
  const bySd = [...cal.bands].sort((a, b) => a.sd - b.sd);
  for (let i = 1; i < bySd.length; i += 1) {
    assert.ok((bySd[i] as { halfWidth: number }).halfWidth >= (bySd[i - 1] as { halfWidth: number }).halfWidth - 1e-12,
      `half-width not monotone in SD: ${JSON.stringify(bySd.map((b) => [b.band, b.sd, b.halfWidth]))}`);
  }
  // Coverage is a proportion in a sane range on 30 comps (noisy by design).
  assert.ok(cal.coverageInSample >= 0.5 && cal.coverageInSample <= 1, `in-sample ${cal.coverageInSample}`);
  assert.ok(cal.coverageFold >= 0.5 && cal.coverageFold <= 1, `fold ${cal.coverageFold}`);
  // The fold loop mirrors lib/validate.ts exactly.
  const ev = evalModel(build, comps, protos, true);
  const errs = [...foldResiduals(comps, protos, build).values()].map((r) => Math.abs(r));
  assert.ok(Math.abs(medianMiss(errs) - ev.foldMedian) < 1e-9, `fold median ${medianMiss(errs)} vs ${ev.foldMedian}`);
  // Board rows: every interval contains its implied value.
  const radar = buildRadar(snap);
  for (const r of radar.board) {
    assert.ok(r.iv_lo_usd <= r.implied_value_usd && r.implied_value_usd <= r.iv_hi_usd,
      `${r.slug}: ${r.iv_lo_usd} <= ${r.implied_value_usd} <= ${r.iv_hi_usd}`);
    assert.ok(r.iv_lo_usd >= 1);
  }
  assert.ok(radar.validation.interval.coverage_fold >= 0.5, 'validation record carries the interval');
});

const kitSnap = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'token-radar-01', 'token-radar-01-kit', 'input', 'snapshot.json');
test('intervals on the sealed snapshot: 80% nominal, 80% blind, <1y and unknown widest', { skip: !existsSync(kitSnap) }, () => {
  const snap = parseSnapshot(readFileSync(kitSnap, 'utf8'));
  const protos = new Map(snap.protocols.map((p) => [p.slug, p]));
  const comps = compPoints(snap, V3_RULES);
  const build = (train: CompPoint[]) => {
    const m = buildModel(V3_SPEC, train, protos, snap.as_of);
    return (p: SnapProtocol) => m.predict(p);
  };
  const full = buildModel(V3_SPEC, comps, protos, snap.as_of);
  const cal = calibrateIntervals(comps, protos, snap.as_of, (p) => full.predict(p), build);
  const band = (b: string) => cal.bands.find((x) => x.band === b) as { halfWidth: number; sd: number; n: number };
  // The diagnosis (docs/YOUNG-COMPS.md): <1y and unknown are the hard
  // groups, 1-2y the most stable. Widths must say so.
  assert.ok(band('<1y').halfWidth > band('1-2y').halfWidth, `<1y ${band('<1y').halfWidth} vs 1-2y ${band('1-2y').halfWidth}`);
  assert.ok(band('unknown').halfWidth > band('1-2y').halfWidth, `unknown ${band('unknown').halfWidth} vs 1-2y ${band('1-2y').halfWidth}`);
  assert.ok(band('<1y').halfWidth > band('3y+').halfWidth, `<1y vs 3y+`);
  // The claim is "80% interval" only because both coverages land there.
  assert.ok(Math.abs(cal.coverageInSample - 0.8) <= 0.05, `in-sample coverage ${cal.coverageInSample}`);
  assert.ok(Math.abs(cal.coverageFold - 0.8) <= 0.05, `blind coverage ${cal.coverageFold}`);
  assert.ok(cal.q > 1 && cal.q < 1.6, `q ${cal.q}`);
});
