// v6 follow-up — the sensitivity grid found 2.5y and 3y winning
// BOTH the fold and the (n=10) primary time split, while the
// pre-registered 2y hypothesis lost the time split. That is a
// selection effect until proven otherwise: the grid was a sensitivity
// analysis, and picking its best cutoff after seeing the numbers
// inflates the false-positive risk. So 2.5y/3y are treated here as
// NEW hypotheses that must earn their own confirmation:
//   (1) the same primary gate (fold + primary time + LOO not worse),
//   (2) consistency across OTHER non-degenerate time splits
//       (rolling origin — 2.5y/3y have more of them than 2y does,
//       because their young regimes are trainable at earlier cutoffs),
//   (3) per-comp evidence on the n=10 primary split (a median over
//       10 comps can turn on a single comp),
//   (4) the fold-win decomposition and influence check, as for 2y.
//   node scripts/age-regimes-v6b.ts --input <snapshot.json>

import { readFileSync } from 'node:fs';
import { parseSnapshot } from '../lib/snapshot.ts';
import { compPoints, V3_RULES, type CompPoint } from '../lib/comps.ts';
import { buildModel, V3_SPEC, type ModelSpec } from '../lib/fit.ts';
import { ageRegimeBuild } from '../lib/candidates.ts';
import { evalModel, medianMiss, within3 } from '../lib/validate.ts';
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
const isYoung = (slug: string, cut: number): boolean => {
  const a = ageOf(slug);
  return a !== null && a < cut;
};
type Build = (train: CompPoint[]) => (p: SnapProtocol) => number;
const specBuild = (spec: ModelSpec): Build => (train) => {
  const m = buildModel(spec, train, protos, asOf);
  return (p) => m.predict(p);
};
const baseBuild: Build = specBuild(V3_SPEC);
const regimeBuild = (cut: number): Build => (train) => ageRegimeBuild(train, protos, asOf, V3_SPEC, cut, 15);

function evalTimeAt(cutoff: string, build: Build, ageCut: number): { median: number | null; within: number | null; nTrain: number; nTest: number; nTrainYoung: number } {
  const train = comps.filter((pt) => pt.listed !== null && pt.listed < cutoff);
  const test = comps.filter((pt) => pt.listed !== null && pt.listed >= cutoff);
  const nTrainYoung = train.filter((pt) => isYoung(pt.slug, ageCut)).length;
  if (train.length < 20 || test.length < 10) return { median: null, within: null, nTrain: train.length, nTest: test.length, nTrainYoung };
  const predict = build(train);
  const errs = test.map((pt) => Math.abs(pt.y - predict(protos.get(pt.slug) as SnapProtocol)));
  return { median: medianMiss(errs), within: within3(errs), nTrain: train.length, nTest: test.length, nTrainYoung };
}

const CUTOFFS = ['2024-01-01', '2024-07-01', '2025-01-01', '2025-04-01', '2025-07-01', '2025-10-01', '2026-01-01'];
for (const ageCut of [2.5, 3]) {
  console.log(`\n== rolling-origin for age cutoff ${ageCut}y (base vs regimes) ==`);
  for (const cutoff of CUTOFFS) {
    const tB = evalTimeAt(cutoff, baseBuild, ageCut);
    const tR = evalTimeAt(cutoff, regimeBuild(ageCut), ageCut);
    const deg = tR.nTrainYoung < 15 || tR.nTest < 10;
    const verdict = tR.median === null || tB.median === null ? 'n/a (test <10)' : tR.median < (tB.median as number) - 0.01 ? 'regimes WIN' : tR.median > (tB.median as number) + 0.01 ? 'regimes LOSE' : 'tie';
    console.log(`${cutoff}: base ${fmt(tB.median)} regimes ${fmt(tR.median)} (in3x ${tB.within === null ? 'n/a' : Math.round(tB.within * 100) + '%'} vs ${tR.within === null ? 'n/a' : Math.round(tR.within * 100) + '%'}) train=${tR.nTrain} (young ${tR.nTrainYoung}) test=${tR.nTest} ${deg ? '[DEGENERATE]' : `[${verdict}]`}`);
  }
}

console.log('\n== primary split (2025-10-01) per-comp absolute log-errors ==');
{
  const cutoff = '2025-10-01';
  const train = comps.filter((pt) => pt.listed !== null && pt.listed < cutoff);
  const test = comps.filter((pt) => pt.listed !== null && pt.listed >= cutoff);
  const preds: Record<string, (p: SnapProtocol) => number> = {
    base: baseBuild(train),
    '2y': regimeBuild(2)(train),
    '2.5y': regimeBuild(2.5)(train),
    '3y': regimeBuild(3)(train),
  };
  let imp25 = 0;
  let imp3 = 0;
  for (const pt of test) {
    const p = protos.get(pt.slug) as SnapProtocol;
    const errs: Record<string, number> = {};
    for (const [k, pr] of Object.entries(preds)) errs[k] = Math.abs(pt.y - pr(p));
    const d25 = (errs.base as number) - (errs['2.5y'] as number);
    const d3 = (errs.base as number) - (errs['3y'] as number);
    if (d25 > 0.005) imp25 += 1;
    if (d3 > 0.005) imp3 += 1;
    console.log(`  ${pt.slug.padEnd(16)} age=${(ageOf(pt.slug) as number).toFixed(2)}y  base x${(10 ** (errs.base as number)).toFixed(2)}  2y x${(10 ** (errs['2y'] as number)).toFixed(2)}  2.5y x${(10 ** (errs['2.5y'] as number)).toFixed(2)}  3y x${(10 ** (errs['3y'] as number)).toFixed(2)}`);
  }
  console.log(`  comps improved vs base: 2.5y ${imp25}/10, 3y ${imp3}/10`);
}

console.log('\n== fold decomposition for 2.5y and 3y (same folds as evalModel) ==');
for (const ageCut of [2.5, 3]) {
  const foldDetailed = (build: Build): { slug: string; err: number; young: boolean }[] => {
    const cs = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : 1));
    const errs: { slug: string; err: number; young: boolean }[] = [];
    for (let f = 0; f < 5; f += 1) {
      const test = cs.filter((_, i) => i % 5 === f);
      const train = cs.filter((_, i) => i % 5 !== f);
      const predict = build(train);
      for (const pt of test) errs.push({ slug: pt.slug, err: Math.abs(pt.y - predict(protos.get(pt.slug) as SnapProtocol)), young: isYoung(pt.slug, ageCut) });
    }
    return errs;
  };
  const dB = foldDetailed(baseBuild);
  const dR = foldDetailed(regimeBuild(ageCut));
  const bySlug = new Map(dB.map((e) => [e.slug, e.err]));
  const med = (es: { err: number }[]): number => medianMiss(es.map((e) => e.err));
  const yB = dB.filter((e) => e.young);
  const oB = dB.filter((e) => !e.young);
  const yR = dR.filter((e) => e.young);
  const oR = dR.filter((e) => !e.young);
  console.log(`cut ${ageCut}y: young (n=${yB.length}) base ${fmt(med(yB))} regimes ${fmt(med(yR))} | old/unknown (n=${oB.length}) base ${fmt(med(oB))} regimes ${fmt(med(oR))}`);
  const diffs = dR.map((e) => ({ slug: e.slug, d: (bySlug.get(e.slug) as number) - e.err, young: e.young })).sort((a, b) => b.d - a.d);
  console.log(`  improved ${diffs.filter((d) => d.d > 0.005).length}, worsened ${diffs.filter((d) => d.d < -0.005).length}; top improver ${diffs[0]?.slug} +${(diffs[0]?.d ?? 0).toFixed(2)} (${diffs[0]?.young ? 'young' : 'old'})`);
  const top = diffs[0]?.slug;
  if (top) {
    const sub = comps.filter((pt) => pt.slug !== top);
    const subFold = (build: Build): number => {
      const cs = [...sub].sort((a, b) => (a.slug < b.slug ? -1 : 1));
      const errs: number[] = [];
      for (let f = 0; f < 5; f += 1) {
        const test = cs.filter((_, i) => i % 5 === f);
        const train = cs.filter((_, i) => i % 5 !== f);
        const predict = build(train);
        for (const pt of test) errs.push(Math.abs(pt.y - predict(protos.get(pt.slug) as SnapProtocol)));
      }
      return medianMiss(errs);
    };
    const fB = subFold(baseBuild);
    const fR = subFold(regimeBuild(ageCut));
    console.log(`  influence: without ${top}, fold base ${fmt(fB)} regimes ${fmt(fR)} — win ${fR < fB - 0.01 ? 'survives' : 'does NOT survive'} without it`);
  }
}

console.log('\n== LOO for 2.5y and 3y (gate condition 3) ==');
{
  const evB = evalModel(baseBuild, comps, protos);
  for (const ageCut of [2.5, 3]) {
    const evR = evalModel(regimeBuild(ageCut), comps, protos);
    console.log(`cut ${ageCut}y: fold ${fmt(evR.foldMedian)} (base ${fmt(evB.foldMedian)}) loo ${fmt(evR.looMedian)} (base ${fmt(evB.looMedian)}) -> loo ${evR.looMedian <= evB.looMedian + 0.01 ? 'not worse' : 'WORSE'}`);
  }
}

console.log('\n== per-regime base curves for 2.5y and 3y (all 90 comps) ==');
for (const ageCut of [2.5, 3]) {
  const youngPts = comps.filter((pt) => isYoung(pt.slug, ageCut));
  const oldPts = comps.filter((pt) => !isYoung(pt.slug, ageCut));
  const mY = buildModel(V3_SPEC, youngPts, protos, asOf);
  const mO = buildModel(V3_SPEC, oldPts, protos, asOf);
  console.log(`cut ${ageCut}y: young n=${youngPts.length} intercept ${mY.intercept.toFixed(3)} slope ${mY.slope.toFixed(3)} | old n=${oldPts.length} intercept ${mO.intercept.toFixed(3)} slope ${mO.slope.toFixed(3)}`);
}
