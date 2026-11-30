// v4 experiment runner. Tests every §5 hypothesis against the v3
// shipped model on BOTH held-out tests (5-fold and older-to-newer
// time split), beyond a x0.01 tie band. Nothing here ships anything:
// it prints a table; lib/radar.ts applies the same gate at run time
// and docs/VALIDATION.md records the outcome.
//
//   node scripts/experiments.ts --input <snapshot.json>
//
// Pre-registered before any v4 number was seen: the gate (win both
// tests or drop), the growth-exponent grid {1, 1.5, 2, 2.5, 3}, the
// ensemble's fixed equal thirds, and the comps-ablation caveat — an
// ablation changes the test sets too, so its numbers are judged
// against the v3 baseline with that imperfection stated.

import { readFileSync } from 'node:fs';
import { parseSnapshot } from '../lib/snapshot.ts';
import { compPoints, V3_RULES, type RuleSet } from '../lib/comps.ts';
import { buildModel, ensemblePredict, V3_SPEC, type ModelSpec } from '../lib/fit.ts';
import { oddsFold, oddsTimeSplit, type OddsModel } from '../lib/odds.ts';
import { beatsBase, evalModel, noisePredict, permutedPredict } from '../lib/validate.ts';
import { ols } from '../lib/fit.ts';
import type { SnapProtocol } from '../lib/types.ts';
import type { CompPoint } from '../lib/comps.ts';

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1] as string;
  return fallback;
}

const snap = parseSnapshot(readFileSync(arg('input', '/input/snapshot.json'), 'utf8'));
const protos = new Map<string, SnapProtocol>();
for (const p of snap.protocols) protos.set(p.slug, p);

const fmt = (x: number | null): string => (x === null ? 'n/a' : 'x' + x.toFixed(2));
const fmt4 = (x: number): string => x.toFixed(4);

function runValue(
  label: string,
  comps: CompPoint[],
  build: (train: CompPoint[]) => (p: SnapProtocol) => number,
): { fold: number; time: number | null } {
  const ev = evalModel(build, comps, protos);
  console.log(`${label.padEnd(44)} fold ${fmt(ev.foldMedian)} (${Math.round(ev.foldWithin * 100)}% in 3x)  time ${fmt(ev.timeMedian)}${ev.timeWithin === null ? '' : ` (${Math.round(ev.timeWithin * 100)}% in 3x)`}  loo ${fmt(ev.looMedian)}  n=${comps.length} trainT=${ev.timeTrain} testT=${ev.timeTest}`);
  return { fold: ev.foldMedian, time: ev.timeMedian };
}

const v3comps = compPoints(snap, V3_RULES);
const specBuild = (spec: ModelSpec) => (train: CompPoint[]) => {
  const m = buildModel(spec, train, protos, snap.as_of);
  return (p: SnapProtocol) => m.predict(p);
};

console.log('== v3 baseline (regression check: must read fold x2.92, time x2.23) ==');
const base = runValue('v3 model (linear, growth^2, linear season)', v3comps, specBuild(V3_SPEC));
const curveOnly = runValue('curve only', v3comps, (train) => {
  const f = ols(train);
  return (p: SnapProtocol) => f.intercept + f.slope * Math.log10(Math.max(1, p.tvl_usd));
});

console.log('\n== §5.1 comps ablations (each changes the test set too — see caveat) ==');
const ablations: [string, RuleSet][] = [
  ['no gecko rule', { ...V3_RULES, gecko: false }],
  ['no badcat rule', { ...V3_RULES, badcat: false }],
  ['no version rule', { ...V3_RULES, version: false }],
  ['ratio wide [0.0005, 200]', { ...V3_RULES, ratio: 'wide' }],
  ['no ratio rule', { ...V3_RULES, ratio: 'none' }],
];
for (const [label, rules] of ablations) {
  const c = compPoints(snap, rules);
  const r = runValue(`${label} (n=${c.length})`, c, specBuild(V3_SPEC));
  console.log(`    -> ${beatsBase(r.fold, r.time, base.fold, base.time) ? 'WINS both tests' : 'does not win both tests'} vs v3 baseline`);
}

console.log('\n== §5.2 curve shape ==');
for (const shape of ['quad', 'piecewise'] as const) {
  const r = runValue(`curve: ${shape}`, v3comps, specBuild({ ...V3_SPEC, curve: shape }));
  console.log(`    -> ${beatsBase(r.fold, r.time, base.fold, base.time) ? 'WINS both tests' : 'does not win both tests'}`);
}

console.log('\n== §5.3 chain concentration (HHI term) ==');
for (const hhi of ['logn', 'invn'] as const) {
  const r = runValue(`HHI term: ${hhi}`, v3comps, specBuild({ ...V3_SPEC, hhi }));
  console.log(`    -> ${beatsBase(r.fold, r.time, base.fold, base.time) ? 'WINS both tests' : 'does not win both tests'}`);
}

console.log('\n== §5.4 fitted growth exponent ==');
for (const exp of [1, 1.5, 2, 2.5, 3]) {
  const r = runValue(`growth exponent ${exp}`, v3comps, specBuild({ ...V3_SPEC, growthExp: exp }));
  console.log(`    -> ${beatsBase(r.fold, r.time, base.fold, base.time) ? 'WINS both tests' : 'does not win both tests'}`);
}

console.log('\n== §5.5 category x chain pooled offsets ==');
for (const k of [5, 10, 20]) {
  const r = runValue(`pooled catchain k=${k}`, v3comps, specBuild({ ...V3_SPEC, poolK: k, poolScope: 'catchain' }));
  console.log(`    -> ${beatsBase(r.fold, r.time, base.fold, base.time) ? 'WINS both tests' : 'does not win both tests'}`);
}

console.log('\n== v3 candidates re-run (regression check) ==');
for (const k of [5, 10, 20]) {
  const r = runValue(`pooled category k=${k}`, v3comps, specBuild({ ...V3_SPEC, poolK: k, poolScope: 'category' }));
  console.log(`    -> ${beatsBase(r.fold, r.time, base.fold, base.time) ? 'WINS both tests' : 'does not win both tests'}`);
}
{
  const r = runValue('ensemble 0.5 global + 0.5 pooled k=10', v3comps, (train) => {
    const m1 = buildModel(V3_SPEC, train, protos, snap.as_of);
    const m2 = buildModel({ ...V3_SPEC, poolK: 10, poolScope: 'category' }, train, protos, snap.as_of);
    return ensemblePredict([m1, m2], [0.5, 0.5]);
  });
  console.log(`    -> ${beatsBase(r.fold, r.time, base.fold, base.time) ? 'WINS both tests' : 'does not win both tests'}`);
}
{
  const r = runValue('winsorized growth (train p5/p95)', v3comps, (train) => {
    const ch = train.map((pt) => protos.get(pt.slug)?.change_7d ?? null).filter((x): x is number => x !== null).sort((a, b) => a - b);
    const lo = ch.length < 10 ? -20 : ch[Math.floor(0.05 * (ch.length - 1))] as number;
    const hi = ch.length < 10 ? 20 : ch[Math.floor(0.95 * (ch.length - 1))] as number;
    const m = buildModel({ ...V3_SPEC, growthLo: lo, growthHi: hi }, train, protos, snap.as_of);
    return (p: SnapProtocol) => m.predict(p);
  });
  console.log(`    -> ${beatsBase(r.fold, r.time, base.fold, base.time) ? 'WINS both tests' : 'does not win both tests'}`);
}
{
  const r = runValue('hazard-shaped seasoning', v3comps, specBuild({ ...V3_SPEC, season: 'hazard' }));
  console.log(`    -> ${beatsBase(r.fold, r.time, base.fold, base.time) ? 'WINS both tests' : 'does not win both tests'}`);
}

console.log('\n== §5.6 three-model ensemble (fixed equal thirds) ==');
{
  const r = runValue('ensemble: global + pooled k=10 + piecewise', v3comps, (train) => {
    const m1 = buildModel(V3_SPEC, train, protos, snap.as_of);
    const m2 = buildModel({ ...V3_SPEC, poolK: 10, poolScope: 'category' }, train, protos, snap.as_of);
    const m3 = buildModel({ ...V3_SPEC, curve: 'piecewise' }, train, protos, snap.as_of);
    return ensemblePredict([m1, m2, m3], [1 / 3, 1 / 3, 1 / 3]);
  });
  console.log(`    -> ${beatsBase(r.fold, r.time, base.fold, base.time) ? 'WINS both tests' : 'does not win both tests'}`);
}

console.log('\n== placebos (must fail) ==');
{
  const ev = evalModel((train) => noisePredict(ols(train)), v3comps, protos);
  console.log(`noise control: fold ${fmt(ev.foldMedian)} (curve-only ${fmt(curveOnly.fold)}) -> ${ev.foldMedian > curveOnly.fold ? 'FAILS as a placebo must' : 'DOES NOT FAIL — investigate'}`);
}
{
  const ev = evalModel((train) => permutedPredict(train), v3comps, protos);
  console.log(`label permutation: fold ${fmt(ev.foldMedian)} (curve-only ${fmt(curveOnly.fold)}) -> ${ev.foldMedian > curveOnly.fold ? 'FAILS as a placebo must' : 'DOES NOT FAIL — investigate'}`);
}

console.log('\n== §5.7 odds with chain effect (Brier / log-loss, lower is better) ==');
const oddsBase = { f: oddsFold('age075', snap.protocols, snap.as_of), t: oddsTimeSplit('age075', snap.protocols, snap.as_of) };
console.log(`v3 odds (age075): fold Brier ${fmt4(oddsBase.f.brier)} logloss ${fmt4(oddsBase.f.logloss)} | time Brier ${fmt4(oddsBase.t.brier)} logloss ${fmt4(oddsBase.t.logloss)}`);
for (const m of ['age075chain', 'age075top'] as OddsModel[]) {
  const f = oddsFold(m, snap.protocols, snap.as_of);
  const t = oddsTimeSplit(m, snap.protocols, snap.as_of);
  const wins = f.brier < oddsBase.f.brier && t.brier < oddsBase.t.brier && f.logloss < oddsBase.f.logloss && t.logloss < oddsBase.t.logloss;
  console.log(`${m}: fold Brier ${fmt4(f.brier)} logloss ${fmt4(f.logloss)} | time Brier ${fmt4(t.brier)} logloss ${fmt4(t.logloss)} -> ${wins ? 'WINS all four' : 'does not win all four'}`);
}
