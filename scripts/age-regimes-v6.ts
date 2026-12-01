// v6 age-regime investigation — can the two-age-regime hypothesis
// be tested fairly, and does it win?
//
//   node scripts/age-regimes-v6.ts --input <snapshot.json>
//
// PRE-REGISTERED DESIGN (decided from COUNTS only, before any error
// number was seen; see scripts/age-regime-diagnosis.ts):
//   - Age is always measured at the snapshot date (as_of), for train
//     and test alike: that is how the shipped model uses age (the
//     linear seasoning does the same), and with one snapshot there is
//     no other age to measure. The time split varies only WHICH comps
//     are in train vs test (by listed date). Regime assignment uses
//     only a comp's own listed_at + as_of — no test information.
//   - PRIMARY time split: cutoff 2025-10-01 — the ONLY quarterly
//     cutoff where the young regime is trainable under the
//     pre-registered min-15 rule (train 58: young 17, old 41;
//     test 10, all young). Any earlier cutoff leaves the young
//     regime empty or below 15 (degenerate); any later cutoff leaves
//     fewer than 10 test comps.
//   - PRIMARY GATE (all three must hold, ties are losses, x0.01 band):
//       (1) 5-fold median miss beats the v3 baseline,
//       (2) time-split (2025-10-01) median miss beats the baseline,
//       (3) LOO median miss is not worse than the baseline (+0.01).
//   - Supporting (reported, not gate): rolling-origin table, fold
//     decomposition by regime, age-cutoff sensitivity 1.5/2/2.5/3y,
//     era control, random-regime placebo, per-regime diagnostics +
//     Chow test, influence check on the fold win.
//   - The 1.5y cutoff is expected to be untestable under min-15
//     (only 8 young in the primary-split train, ~13 per fold train):
//     it is reported as UNTESTABLE, not as a loss.

import { readFileSync } from 'node:fs';
import { parseSnapshot } from '../lib/snapshot.ts';
import { compPoints, V3_RULES, type CompPoint } from '../lib/comps.ts';
import { buildModel, V3_SPEC, type ModelSpec } from '../lib/fit.ts';
import { ageRegimeBuild, eraRegimeBuild } from '../lib/candidates.ts';
import { beatsBase, evalModel, medianMiss, within3 } from '../lib/validate.ts';
import { ols, olsMulti } from '../lib/regress.ts';
import { yearsBetween, median } from '../lib/util.ts';
import type { SnapProtocol } from '../lib/types.ts';

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1] as string;
  return fallback;
}

const snap = parseSnapshot(readFileSync(arg('input', '/input/snapshot.json'), 'utf8'));
const protos = new Map<string, SnapProtocol>();
for (const p of snap.protocols) protos.set(p.slug, p);
const comps = compPoints(snap, V3_RULES);
const asOf = snap.as_of;
const fmt = (x: number | null): string => (x === null ? 'n/a' : 'x' + x.toFixed(2));

const ageOf = (slug: string): number | null => yearsBetween((protos.get(slug) as SnapProtocol).listed_at, asOf);
const isYoung = (slug: string, cut = 2): boolean => {
  const a = ageOf(slug);
  return a !== null && a < cut;
};

type Build = (train: CompPoint[]) => (p: SnapProtocol) => number;
const specBuild = (spec: ModelSpec): Build => (train) => {
  const m = buildModel(spec, train, protos, asOf);
  return (p) => m.predict(p);
};
const baseBuild: Build = specBuild(V3_SPEC);
const regimeBuild = (cut = 2): Build => (train) => ageRegimeBuild(train, protos, asOf, V3_SPEC, cut, 15);
const eraBuild: Build = (train) => eraRegimeBuild(train, protos, asOf);

// Deterministic random-regime placebo: FNV-1a hash of the slug,
// regime A/B split ~50/50. Same min-15 fallback rule as the real
// regimes, so the placebo is judged by the same machinery.
function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
const placeboBuild: Build = (train) => {
  const a = train.filter((pt) => fnv(pt.slug) % 2 === 0);
  const b = train.filter((pt) => fnv(pt.slug) % 2 === 1);
  const global = buildModel(V3_SPEC, train, protos, asOf);
  const mA = a.length >= 15 ? buildModel(V3_SPEC, a, protos, asOf) : null;
  const mB = b.length >= 15 ? buildModel(V3_SPEC, b, protos, asOf) : null;
  return (p: SnapProtocol): number => {
    if (fnv(p.slug) % 2 === 0 && mA !== null) return mA.predict(p);
    if (fnv(p.slug) % 2 === 1 && mB !== null) return mB.predict(p);
    return global.predict(p);
  };
};

// ---- time split at an arbitrary cutoff (mirrors evalModel) -------
function evalTimeAt(cutoff: string, build: Build): { median: number | null; within: number | null; nTrain: number; nTest: number; nTrainYoung: number; nTestYoung: number } {
  const train = comps.filter((pt) => pt.listed !== null && pt.listed < cutoff);
  const test = comps.filter((pt) => pt.listed !== null && pt.listed >= cutoff);
  if (train.length < 20 || test.length < 10) return { median: null, within: null, nTrain: train.length, nTest: test.length, nTrainYoung: train.filter((pt) => isYoung(pt.slug)).length, nTestYoung: test.filter((pt) => isYoung(pt.slug)).length };
  const predict = build(train);
  const errs = test.map((pt) => Math.abs(pt.y - predict(protos.get(pt.slug) as SnapProtocol)));
  return { median: medianMiss(errs), within: within3(errs), nTrain: train.length, nTest: test.length, nTrainYoung: train.filter((pt) => isYoung(pt.slug)).length, nTestYoung: test.filter((pt) => isYoung(pt.slug)).length };
}

// ---- detailed 5-fold (same folds as evalModel: sorted slugs, i%5),
// returning per-comp errors so the win can be decomposed by regime --
function evalFoldDetailed(build: Build, subset?: CompPoint[]): { errs: { slug: string; err: number; young: boolean }[] } {
  const cs = [...(subset ?? comps)].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const errs: { slug: string; err: number; young: boolean }[] = [];
  for (let f = 0; f < 5; f += 1) {
    const test = cs.filter((_, i) => i % 5 === f);
    const train = cs.filter((_, i) => i % 5 !== f);
    const predict = build(train);
    for (const pt of test) {
      errs.push({ slug: pt.slug, err: Math.abs(pt.y - predict(protos.get(pt.slug) as SnapProtocol)), young: isYoung(pt.slug) });
    }
  }
  return { errs };
}
const foldMedian = (errs: { err: number }[]): number => medianMiss(errs.map((e) => e.err));

console.log('== regression check (must match v5: base fold x2.92 / time24 x2.23, regimes fold x2.69) ==');
{
  const evB = evalModel(baseBuild, comps, protos);
  const evR = evalModel(regimeBuild(2), comps, protos);
  console.log(`baseline:      fold ${fmt(evB.foldMedian)} time24 ${fmt(evB.timeMedian)} loo ${fmt(evB.looMedian)}`);
  console.log(`age regimes 2y: fold ${fmt(evR.foldMedian)} time24 ${fmt(evR.timeMedian)} loo ${fmt(evR.looMedian)}`);
}

const PRIMARY_CUTOFF = '2025-10-01';
console.log(`\n== PRIMARY GATE: fold + time split at ${PRIMARY_CUTOFF} + LOO ==`);
{
  const tB = evalTimeAt(PRIMARY_CUTOFF, baseBuild);
  const tR = evalTimeAt(PRIMARY_CUTOFF, regimeBuild(2));
  console.log(`baseline:      time@${PRIMARY_CUTOFF} ${fmt(tB.median)} (${Math.round((tB.within ?? 0) * 100)}% in 3x) train=${tB.nTrain} (young ${tB.nTrainYoung}) test=${tB.nTest} (young ${tB.nTestYoung})`);
  console.log(`age regimes 2y: time@${PRIMARY_CUTOFF} ${fmt(tR.median)} (${Math.round((tR.within ?? 0) * 100)}% in 3x) train=${tR.nTrain} (young ${tR.nTrainYoung}) test=${tR.nTest} (young ${tR.nTestYoung})`);
  const evB = evalModel(baseBuild, comps, protos);
  const evR = evalModel(regimeBuild(2), comps, protos);
  const winFold = evR.foldMedian < evB.foldMedian - 0.01;
  const winTime = tR.median !== null && tB.median !== null && tR.median < tB.median - 0.01;
  const okLoo = evR.looMedian <= evB.looMedian + 0.01;
  console.log(`GATE: fold ${winFold ? 'WIN' : 'LOSE'} (${fmt(evR.foldMedian)} vs ${fmt(evB.foldMedian)}) | time ${winTime ? 'WIN' : 'LOSE'} (${fmt(tR.median)} vs ${fmt(tB.median)}) | loo ${okLoo ? 'OK' : 'WORSE'} (${fmt(evR.looMedian)} vs ${fmt(evB.looMedian)})`);
  console.log(`  => ${winFold && winTime && okLoo ? 'SHIP — all three gate conditions hold' : 'DROP — at least one gate condition fails'}`);
}

console.log('\n== rolling-origin table (all cutoffs; degenerate = a regime below min-15 or test <10) ==');
for (const cutoff of ['2024-01-01', '2024-07-01', '2025-01-01', '2025-04-01', '2025-07-01', '2025-10-01', '2026-01-01']) {
  const tB = evalTimeAt(cutoff, baseBuild);
  const tR = evalTimeAt(cutoff, regimeBuild(2));
  const deg = tR.nTrainYoung < 15 || tR.nTest < 10;
  console.log(`${cutoff}: base ${fmt(tB.median)} regimes ${fmt(tR.median)}  train=${tR.nTrain} (young ${tR.nTrainYoung}) test=${tR.nTest} (young ${tR.nTestYoung})${deg ? '  [DEGENERATE: young regime untrained or test <10 — expect tie]' : ''}`);
}

console.log('\n== fold decomposition by regime (where does the fold win live?) ==');
{
  const dB = evalFoldDetailed(baseBuild);
  const dR = evalFoldDetailed(regimeBuild(2));
  const bySlug = new Map(dB.errs.map((e) => [e.slug, e.err]));
  const youngB = dB.errs.filter((e) => e.young);
  const oldB = dB.errs.filter((e) => !e.young);
  const youngR = dR.errs.filter((e) => e.young);
  const oldR = dR.errs.filter((e) => !e.young);
  console.log(`young test comps (n=${youngB.length}): base ${fmt(foldMedian(youngB))} regimes ${fmt(foldMedian(youngR))}`);
  console.log(`old/unknown test comps (n=${oldB.length}): base ${fmt(foldMedian(oldB))} regimes ${fmt(foldMedian(oldR))}`);
  // Per-comp improvement on young comps (log-error difference).
  const diffs = youngR.map((e) => ({ slug: e.slug, d: (bySlug.get(e.slug) as number) - e.err })).sort((a, b) => b.d - a.d);
  const improved = diffs.filter((d) => d.d > 0.005).length;
  const worsened = diffs.filter((d) => d.d < -0.005).length;
  console.log(`young comps: improved ${improved}, worsened ${worsened}, unchanged ${diffs.length - improved - worsened}; median log-err change ${(median(diffs.map((d) => d.d)) ?? 0).toFixed(3)}`);
  console.log(`top improvers: ${diffs.slice(0, 3).map((d) => `${d.slug} +${d.d.toFixed(2)}`).join(', ')}`);
  console.log(`top worseners: ${diffs.slice(-3).reverse().map((d) => `${d.slug} ${d.d.toFixed(2)}`).join(', ')}`);
  // Influence check: drop the single most-improving young comp entirely and re-run the fold.
  const top = diffs[0]?.slug;
  if (top) {
    const sub = comps.filter((pt) => pt.slug !== top);
    const sB = evalFoldDetailed(baseBuild, sub);
    const sR = evalFoldDetailed(regimeBuild(2), sub);
    console.log(`influence: without ${top} (best improver), fold base ${fmt(foldMedian(sB.errs))} regimes ${fmt(foldMedian(sR.errs))} — win ${foldMedian(sR.errs) < foldMedian(sB.errs) - 0.01 ? 'survives' : 'does NOT survive'} without it`);
  }
}

console.log('\n== age-cutoff sensitivity (fold + primary time split) ==');
for (const cut of [1.5, 2, 2.5, 3]) {
  const ev = evalModel(regimeBuild(cut), comps, protos, true);
  const tB = evalTimeAt(PRIMARY_CUTOFF, baseBuild);
  const tR = evalTimeAt(PRIMARY_CUTOFF, regimeBuild(cut));
  const tr = comps.filter((pt) => pt.listed !== null && pt.listed < PRIMARY_CUTOFF);
  const trY = tr.filter((pt) => isYoung(pt.slug, cut)).length;
  const deg = trY < 15 ? ' [DEGENERATE on primary split: young train <15, falls back — expect tie]' : '';
  console.log(`cut ${cut}y: fold ${fmt(ev.foldMedian)} (base x2.92)  time@${PRIMARY_CUTOFF} ${fmt(tR.median)} (base ${fmt(tB.median)})  young-in-primary-train=${trY}${deg}`);
}

console.log('\n== era control (listing era <2022 vs 2022+) on fold + primary time split ==');
{
  const evE = evalModel(eraBuild, comps, protos, true);
  const tE = evalTimeAt(PRIMARY_CUTOFF, eraBuild);
  const tB = evalTimeAt(PRIMARY_CUTOFF, baseBuild);
  const evB = evalModel(baseBuild, comps, protos, true);
  console.log(`era regimes: fold ${fmt(evE.foldMedian)} (base ${fmt(evB.foldMedian)})  time@${PRIMARY_CUTOFF} ${fmt(tE.median)} (base ${fmt(tB.median)})`);
  console.log(`  -> ${beatsBase(evE.foldMedian, tE.median, evB.foldMedian, tB.median) ? 'WINS both — the age story is in trouble' : 'does not win both — age, not era, as in v5'}`);
}

console.log('\n== random-regime placebo (deterministic FNV hash split) on fold + primary time split ==');
{
  const evP = evalModel(placeboBuild, comps, protos, true);
  const tP = evalTimeAt(PRIMARY_CUTOFF, placeboBuild);
  const tB = evalTimeAt(PRIMARY_CUTOFF, baseBuild);
  const evB = evalModel(baseBuild, comps, protos, true);
  console.log(`placebo: fold ${fmt(evP.foldMedian)} (base ${fmt(evB.foldMedian)})  time@${PRIMARY_CUTOFF} ${fmt(tP.median)} (base ${fmt(tB.median)})`);
  console.log(`  -> ${beatsBase(evP.foldMedian, tP.median, evB.foldMedian, tB.median) ? 'WINS both — placebo failure, investigate' : 'does not win both — placebo fails as it must'}`);
}

console.log('\n== per-regime diagnostics (fitted on ALL 90 comps, shipped rule: unknown age -> old regime) ==');
{
  const fitRegime = (pts: CompPoint[]): { n: number; intercept: number; slope: number; residSd: number } => {
    const f = ols(pts);
    const res = pts.map((pt) => pt.y - (f.intercept + f.slope * pt.x));
    const sd = Math.sqrt(res.reduce((s, r) => s + r * r, 0) / Math.max(1, pts.length - 2));
    return { n: pts.length, intercept: f.intercept, slope: f.slope, residSd: sd };
  };
  const youngPts = comps.filter((pt) => isYoung(pt.slug, 2));
  const oldPts = comps.filter((pt) => !isYoung(pt.slug, 2));
  const knownOld = oldPts.filter((pt) => ageOf(pt.slug) !== null);
  const y = fitRegime(youngPts);
  const o = fitRegime(oldPts);
  const ok = fitRegime(knownOld);
  const g = fitRegime(comps);
  console.log(`young (<2y, n=${y.n}): intercept ${y.intercept.toFixed(3)} slope ${y.slope.toFixed(3)} resid SD ${y.residSd.toFixed(3)}`);
  console.log(`old-or-unknown (n=${o.n}, of which unknown age ${o.n - ok.n}): intercept ${o.intercept.toFixed(3)} slope ${o.slope.toFixed(3)} resid SD ${o.residSd.toFixed(3)}`);
  console.log(`old known-age only (n=${ok.n}): intercept ${ok.intercept.toFixed(3)} slope ${ok.slope.toFixed(3)} resid SD ${ok.residSd.toFixed(3)}`);
  console.log(`global (n=${g.n}): intercept ${g.intercept.toFixed(3)} slope ${g.slope.toFixed(3)} resid SD ${g.residSd.toFixed(3)}`);
  // Full buildModel regime curves (base curve + growth + seasoning are
  // fitted per regime; report the base intercept/slope).
  const mY = buildModel(V3_SPEC, youngPts, protos, asOf);
  const mO = buildModel(V3_SPEC, oldPts, protos, asOf);
  const mG = buildModel(V3_SPEC, comps, protos, asOf);
  console.log(`buildModel base curves — young: intercept ${mY.intercept.toFixed(3)} slope ${mY.slope.toFixed(3)} | old: intercept ${mO.intercept.toFixed(3)} slope ${mO.slope.toFixed(3)} | global: intercept ${mG.intercept.toFixed(3)} slope ${mG.slope.toFixed(3)}`);
  // Chow-style test on known-age comps only (n=68): y ~ 1 + xc + young + young*xc,
  // xc centred at the mean logTVL, so the young coefficient is the level
  // difference at mean TVL and the interaction is the slope difference.
  const known = comps.filter((pt) => ageOf(pt.slug) !== null);
  const mx = known.reduce((s, pt) => s + pt.x, 0) / known.length;
  const rows = known.map((pt) => {
    const yg = isYoung(pt.slug, 2) ? 1 : 0;
    const xc = pt.x - mx;
    return [1, xc, yg, yg * xc];
  });
  const ys = known.map((pt) => pt.y);
  // Least squares via lib/regress olsMulti with a real feature fn:
  const feats = (pt: CompPoint): number[] => {
    const yg = isYoung(pt.slug, 2) ? 1 : 0;
    const xc = pt.x - mx;
    return [1, xc, yg, yg * xc];
  };
  const b = olsMulti(known, feats);
  // Standard errors: sigma^2 (X'X)^-1, Gauss-Jordan inversion (4x4).
  const k = 4;
  const ata: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (const r of rows) for (let a = 0; a < k; a += 1) for (let bb = 0; bb < k; bb += 1) (ata[a] as number[])[bb] = ((ata[a] as number[])[bb] as number) + (r[a] as number) * (r[bb] as number);
  const inv: number[][] = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => (i === j ? 1 : 0)));
  const m2 = ata.map((row, i) => [...row, ...(inv[i] as number[])]);
  for (let col = 0; col < k; col += 1) {
    let piv = col;
    for (let r = col + 1; r < k; r += 1) if (Math.abs((m2[r] as number[])[col] as number) > Math.abs((m2[piv] as number[])[col] as number)) piv = r;
    const tmp = m2[col] as number[];
    m2[col] = m2[piv] as number[];
    m2[piv] = tmp;
    const div = (m2[col] as number[])[col] as number;
    for (let c = 0; c < 2 * k; c += 1) (m2[col] as number[])[c] = ((m2[col] as number[])[c] as number) / div;
    for (let r = 0; r < k; r += 1) {
      if (r === col) continue;
      const f = (m2[r] as number[])[col] as number;
      for (let c = 0; c < 2 * k; c += 1) (m2[r] as number[])[c] = ((m2[r] as number[])[c] as number) - f * ((m2[col] as number[])[c] as number);
    }
  }
  const invAta = m2.map((row) => row.slice(k));
  const res = known.map((pt, i) => ys[i] as number - (b[0] as number) - (b[1] as number) * (rows[i] as number[])[1] - (b[2] as number) * (rows[i] as number[])[2] - (b[3] as number) * (rows[i] as number[])[3]);
  const rss = res.reduce((s, r) => s + r * r, 0);
  const sigma2 = rss / Math.max(1, known.length - k);
  const se = (j: number): number => Math.sqrt(Math.max(0, sigma2 * ((invAta[j] as number[])[j] as number)));
  const t = (j: number): number => (b[j] as number) / Math.max(1e-12, se(j));
  console.log(`Chow (known-age n=${known.length}, centred at mean logTVL ${mx.toFixed(2)}): level diff (young-old) ${(b[2] as number).toFixed(3)} (SE ${se(2).toFixed(3)}, t=${t(2).toFixed(2)}) | slope diff ${(b[3] as number).toFixed(3)} (SE ${se(3).toFixed(3)}, t=${t(3).toFixed(2)}) | residual SD ${Math.sqrt(sigma2).toFixed(3)}`);
  console.log('  (rule of thumb: |t| > 2 is the usual significance bar on 64 dof; a real regime difference needs both a t beyond that AND a practically large coefficient.)');
}
