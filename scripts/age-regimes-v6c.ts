// v6 follow-up 2 — is the 2.5y time-split evidence broad-based or
// a median artifact? The primary-split (n=10) median win rests on
// 3/10 comps improving and the median comp itself; and on every
// time split the regime models' within-3x share is equal or WORSE
// than baseline despite better medians. This script checks:
//   (1) per-comp errors at 2025-07-01 (n=16, the other
//       non-degenerate split 2.5y won) and 2025-04-01 (n=22, where
//       3y lost),
//   (2) fold within-3x and mean log-error for base/2y/2.5y/3y,
//   (3) mean log-error on each non-degenerate time split.
//   node scripts/age-regimes-v6c.ts --input <snapshot.json>

import { readFileSync } from 'node:fs';
import { parseSnapshot } from '../lib/snapshot.ts';
import { compPoints, V3_RULES, type CompPoint } from '../lib/comps.ts';
import { buildModel, V3_SPEC, type ModelSpec } from '../lib/fit.ts';
import { ageRegimeBuild } from '../lib/candidates.ts';
import { medianMiss, within3 } from '../lib/validate.ts';
import { yearsBetween } from '../lib/util.ts';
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

type Build = (train: CompPoint[]) => (p: SnapProtocol) => number;
const specBuild = (spec: ModelSpec): Build => (train) => {
  const m = buildModel(spec, train, protos, asOf);
  return (p) => m.predict(p);
};
const baseBuild: Build = specBuild(V3_SPEC);
const regimeBuild = (cut: number): Build => (train) => ageRegimeBuild(train, protos, asOf, V3_SPEC, cut, 15);

function perCompTable(cutoff: string, ageCuts: number[]): void {
  const train = comps.filter((pt) => pt.listed !== null && pt.listed < cutoff);
  const test = comps.filter((pt) => pt.listed !== null && pt.listed >= cutoff);
  console.log(`\n== time split ${cutoff} per-comp (test n=${test.length}) ==`);
  const preds: Record<string, (p: SnapProtocol) => number> = { base: baseBuild(train) };
  for (const c of ageCuts) preds[`${c}y`] = regimeBuild(c)(train);
  const improved: Record<string, number> = {};
  for (const c of ageCuts) improved[`${c}y`] = 0;
  for (const pt of test) {
    const p = protos.get(pt.slug) as SnapProtocol;
    const errs: Record<string, number> = {};
    for (const [k, pr] of Object.entries(preds)) errs[k] = Math.abs(pt.y - pr(p));
    const cells = Object.entries(errs).map(([k, e]) => `${k} x${(10 ** e).toFixed(2)}`).join('  ');
    for (const c of ageCuts) if ((errs.base as number) - (errs[`${c}y`] as number) > 0.005) improved[`${c}y`] = (improved[`${c}y`] as number) + 1;
    console.log(`  ${pt.slug.padEnd(16)} age=${(ageOf(pt.slug) as number).toFixed(2)}y  ${cells}`);
  }
  for (const c of ageCuts) console.log(`  improved vs base: ${c}y ${improved[`${c}y`]}/${test.length}`);
}

perCompTable('2025-07-01', [2.5, 3]);
perCompTable('2025-04-01', [3]);

console.log('\n== fold: median, within-3x, mean log-error ==');
{
  const foldStats = (build: Build): { med: number; w3: number; mean: number } => {
    const cs = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : 1));
    const errs: number[] = [];
    for (let f = 0; f < 5; f += 1) {
      const test = cs.filter((_, i) => i % 5 === f);
      const train = cs.filter((_, i) => i % 5 !== f);
      const predict = build(train);
      for (const pt of test) errs.push(Math.abs(pt.y - predict(protos.get(pt.slug) as SnapProtocol)));
    }
    return { med: medianMiss(errs), w3: within3(errs), mean: errs.reduce((s, e) => s + e, 0) / errs.length };
  };
  for (const [label, build] of [['base', baseBuild], ['2y', regimeBuild(2)], ['2.5y', regimeBuild(2.5)], ['3y', regimeBuild(3)]] as [string, Build][]) {
    const s = foldStats(build);
    console.log(`  ${label.padEnd(5)} median ${fmt(s.med)}  within-3x ${Math.round(s.w3 * 100)}%  mean log-err ${s.mean.toFixed(3)} (x${(10 ** s.mean).toFixed(2)})`);
  }
}

console.log('\n== time splits: median, within-3x, mean log-error ==');
for (const cutoff of ['2025-04-01', '2025-07-01', '2025-10-01']) {
  const train = comps.filter((pt) => pt.listed !== null && pt.listed < cutoff);
  const test = comps.filter((pt) => pt.listed !== null && pt.listed >= cutoff);
  for (const [label, build] of [['base', baseBuild], ['2.5y', regimeBuild(2.5)], ['3y', regimeBuild(3)]] as [string, Build][]) {
    const predict = build(train);
    const errs = test.map((pt) => Math.abs(pt.y - predict(protos.get(pt.slug) as SnapProtocol)));
    console.log(`  ${cutoff} ${label.padEnd(5)} median ${fmt(medianMiss(errs))}  within-3x ${Math.round(within3(errs) * 100)}%  mean log-err ${(errs.reduce((s, e) => s + e, 0) / errs.length).toFixed(3)}  n=${test.length}`);
  }
}
