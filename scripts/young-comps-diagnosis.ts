// Diagnostic research: WHY are young comps hard to value?
//
//   node scripts/young-comps-diagnosis.ts --input <snapshot.json>
//
// This is RESEARCH, not a ship candidate. It does not touch the shipped
// model (lib/fit.ts, the pipeline) — it only reads the snapshot and the
// shipped model's predictions, and reports numbers. Every number below
// comes from the 10 sealed snapshot fields; nothing is invented.
//
// Background (verified in v6, docs/VALIDATION.md): the test-set median
// miss grows monotonically as the test set gets younger (x2.23 at
// cutoff 2024-01 -> x2.03 -> x2.80 -> x4.65 -> x6.80 at 2025-10), for
// the baseline AND for the age-regime model. 27 comps are young (<2y),
// 63 old-or-unknown (22 with unknown listed_at). The age-regime
// hypothesis is already DROPped on all cutoffs.
//
// Hypotheses tested here (H1-H7):
//   H1 TVL instability — young comps' TVL moves wildly (change_7d).
//   H2 hype-driven FDV — young FDV is biased / more dispersed.
//   H3 heteroskedasticity — residual variance explodes somewhere.
//   H4 category/chain mix — young comps sit in hard-to-fit segments.
//   H5 unknown age — the 22 dateless comps contaminate the age story.
//   H6 outliers/leverage — a few young comps drive the whole gap.
//   H7 feature scan — does ANY available field explain the residual?
//     Anything that screens (|Spearman| >= 0.25, fixed a priori) is
//     tested as a residual-regression candidate through the SAME gate
//     as every other candidate (win 5-fold AND time-split vs baseline,
//     x0.01 tie band) — or dropped.

import { readFileSync } from 'node:fs';
import { parseSnapshot } from '../lib/snapshot.ts';
import { compPoints, V3_RULES, type CompPoint } from '../lib/comps.ts';
import { buildModel, V3_SPEC, type ModelSpec } from '../lib/fit.ts';
import { evalModel, medianMiss, within3 } from '../lib/validate.ts';
import { ols } from '../lib/regress.ts';
import { mean, median, stdev, yearsBetween } from '../lib/util.ts';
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
const x = (n: number): string => 'x' + n.toFixed(2);
const f2 = (n: number): string => n.toFixed(2);
const f3 = (n: number): string => n.toFixed(3);

// ---- small stats (local: no lib helper for these) ------------------
function pearson(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 3) return NaN;
  const ma = mean(a.slice(0, n));
  const mb = mean(b.slice(0, n));
  let cov = 0, va = 0, vb = 0;
  for (let i = 0; i < n; i += 1) {
    cov += ((a[i] as number) - ma) * ((b[i] as number) - mb);
    va += ((a[i] as number) - ma) ** 2;
    vb += ((b[i] as number) - mb) ** 2;
  }
  return va === 0 || vb === 0 ? NaN : cov / Math.sqrt(va * vb);
}
function ranks(v: number[]): number[] {
  const order = v.map((val, i) => ({ val, i })).sort((p, q) => p.val - q.val);
  const r = new Array<number>(v.length).fill(0);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && (order[j + 1] as { val: number }).val === (order[i] as { val: number }).val) j += 1;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k += 1) r[(order[k] as { i: number }).i] = avg;
    i = j + 1;
  }
  return r;
}
function spearman(a: number[], b: number[]): number {
  return pearson(ranks(a), ranks(b));
}
/** Pearson r with a t-statistic on n-2 dof (two-sided |t|>2 is the
 *  usual bar; with n~27-90 this is a rough guide, not a proof). */
function corrReport(a: number[], b: number[]): string {
  const n = Math.min(a.length, b.length);
  const r = pearson(a, b);
  const rho = spearman(a, b);
  const t = Number.isNaN(r) || n < 4 ? NaN : (r * Math.sqrt(n - 2)) / Math.sqrt(Math.max(1e-12, 1 - r * r));
  return `n=${n} Pearson r=${Number.isNaN(r) ? 'n/a' : r.toFixed(3)} (t=${Number.isNaN(t) ? 'n/a' : t.toFixed(2)}) Spearman rho=${Number.isNaN(rho) ? 'n/a' : rho.toFixed(3)}`;
}
function iqr(xs: number[]): [number, number, number] {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number): number => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] as number;
  return [q(0.25), q(0.5), q(0.75)];
}
function se(xs: number[]): number {
  return xs.length < 2 ? NaN : stdev(xs) / Math.sqrt(xs.length);
}

// ---- per-comp rows ---------------------------------------------------
export type AgeBand = '<1y' | '1-2y' | '2-3y' | '3y+' | 'unknown';
function bandOf(age: number | null): AgeBand {
  if (age === null) return 'unknown';
  if (age < 1) return '<1y';
  if (age < 2) return '1-2y';
  if (age < 3) return '2-3y';
  return '3y+';
}
interface Row {
  slug: string; age: number | null; band: AgeBand; cat: string; nChains: number;
  chg: number | null; absChg: number | null; x: number; y: number; logRatio: number;
  r: number; rOls: number; foldErr: number; foldSigned: number;
}

// Full-fit shipped model (descriptive residuals, NOT a ship test).
const fullModel = buildModel(V3_SPEC, comps, protos, asOf);
const plainFit = ols(comps);
// 5-fold out-of-sample errors (same folds as lib/validate: sorted slugs, i%5).
function foldErrors(build: (train: CompPoint[]) => (p: SnapProtocol) => number): Map<string, number> {
  const sorted = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const out = new Map<string, number>();
  for (let f = 0; f < 5; f += 1) {
    const test = sorted.filter((_, i) => i % 5 === f);
    const train = sorted.filter((_, i) => i % 5 !== f);
    const predict = build(train);
    for (const pt of test) out.set(pt.slug, pt.y - predict(protos.get(pt.slug) as SnapProtocol));
  }
  return out;
}
const foldSigned = foldErrors((train) => {
  const m = buildModel(V3_SPEC, train, protos, asOf);
  return (p) => m.predict(p);
});

const rows: Row[] = comps.map((pt) => {
  const p = protos.get(pt.slug) as SnapProtocol;
  const age = yearsBetween(p.listed_at, asOf);
  return {
    slug: pt.slug,
    age,
    band: bandOf(age),
    cat: p.category ?? 'Unknown',
    nChains: Math.max(1, p.chains.length),
    chg: p.change_7d,
    absChg: p.change_7d === null ? null : Math.abs(p.change_7d),
    x: pt.x,
    y: pt.y,
    logRatio: pt.y - pt.x,
    r: pt.y - fullModel.predict(p),
    rOls: pt.y - (plainFit.intercept + plainFit.slope * pt.x),
    foldErr: Math.abs(foldSigned.get(pt.slug) as number),
    foldSigned: foldSigned.get(pt.slug) as number,
  };
});
const young = rows.filter((r) => r.age !== null && r.age < 2);
const oldKnown = rows.filter((r) => r.age !== null && r.age >= 2);
const unknown = rows.filter((r) => r.age === null);
const oldAll = rows.filter((r) => r.age === null || r.age >= 2);
const byBand = (b: AgeBand): Row[] => rows.filter((r) => r.band === b);

console.log(`snapshot as_of=${asOf} comps=${rows.length} young(<2y)=${young.length} old-known=${oldKnown.length} unknown-age=${unknown.length}`);
console.log(`full-fit shipped model: intercept ${fullModel.intercept.toFixed(3)} slope ${fullModel.slope.toFixed(3)} | plain OLS: intercept ${plainFit.intercept.toFixed(3)} slope ${plainFit.slope.toFixed(3)}`);
console.log(`change_7d missing among comps: ${rows.filter((r) => r.chg === null).length} (young ${young.filter((r) => r.chg === null).length}, old-known ${oldKnown.filter((r) => r.chg === null).length}, unknown ${unknown.filter((r) => r.chg === null).length})`);

// ---- A. the headline gap, reproduced ---------------------------------
console.log('\n== A. the gap, reproduced (5-fold out-of-sample, shipped model) ==');
for (const b of ['<1y', '1-2y', '2-3y', '3y+', 'unknown'] as AgeBand[]) {
  const rs = byBand(b);
  if (rs.length === 0) continue;
  console.log(`${b} (n=${rs.length}): fold median miss ${x(medianMiss(rs.map((r) => r.foldErr)))} mean |err| ${median(rs.map((r) => r.foldErr)).toFixed(3)} log (mean ${mean(rs.map((r) => r.foldErr)).toFixed(3)}) within-3x ${Math.round(within3(rs.map((r) => r.foldErr)) * 100)}%`);
}
console.log(`young (<2y, n=${young.length}): fold median miss ${x(medianMiss(young.map((r) => r.foldErr)))} mean |err| ${mean(young.map((r) => r.foldErr)).toFixed(3)} log`);
console.log(`old-known (n=${oldKnown.length}): fold median miss ${x(medianMiss(oldKnown.map((r) => r.foldErr)))} mean |err| ${mean(oldKnown.map((r) => r.foldErr)).toFixed(3)} log`);
console.log(`old-or-unknown (n=${oldAll.length}): fold median miss ${x(medianMiss(oldAll.map((r) => r.foldErr)))} mean |err| ${mean(oldAll.map((r) => r.foldErr)).toFixed(3)} log`);
console.log(`in-sample residual SD: young ${stdev(young.map((r) => r.r)).toFixed(3)} old-known ${stdev(oldKnown.map((r) => r.r)).toFixed(3)} unknown ${stdev(unknown.map((r) => r.r)).toFixed(3)} log units`);

// ---- H1. TVL instability (change_7d) ---------------------------------
console.log('\n== H1. TVL instability: change_7d by age band ==');
for (const label of ['young(<2y)', 'old-known', 'unknown', '<1y', '1-2y', '2-3y', '3y+'] as const) {
  const rs = label === 'young(<2y)' ? young : label === 'old-known' ? oldKnown : label === 'unknown' ? unknown : byBand(label as AgeBand);
  const ch = rs.map((r) => r.chg).filter((c): c is number => c !== null);
  const ab = ch.map((c) => Math.abs(c));
  const [q1, med, q3] = iqr(ch);
  console.log(`${label} (n=${rs.length}, chg known ${ch.length}): change_7d median ${med.toFixed(1)}% IQR [${q1.toFixed(1)}, ${q3.toFixed(1)}] SD ${stdev(ch).toFixed(1)} | |chg| median ${median(ab).toFixed(1)}% share |chg|>20% ${Math.round((ab.filter((v) => v > 20).length / Math.max(1, ab.length)) * 100)}% share |chg|>50% ${Math.round((ab.filter((v) => v > 50).length / Math.max(1, ab.length)) * 100)}% range [${Math.min(...ch).toFixed(0)}, ${Math.max(...ch).toFixed(0)}]`);
}
console.log('-- residual vs change_7d (in-sample signed residual r; |r| = magnitude) --');
for (const [label, rs] of [['all', rows], ['young(<2y)', young], ['<1y', byBand('<1y')], ['old-known', oldKnown], ['unknown', unknown]] as [string, Row[]][]) {
  const withChg = rs.filter((r) => r.chg !== null);
  console.log(`${label}: r vs change_7d -> ${corrReport(withChg.map((r) => r.chg as number), withChg.map((r) => r.r))}`);
  console.log(`${label}: r vs |change_7d| -> ${corrReport(withChg.map((r) => r.absChg as number), withChg.map((r) => r.r))}`);
  console.log(`${label}: |r| vs |change_7d| -> ${corrReport(withChg.map((r) => r.absChg as number), withChg.map((r) => Math.abs(r.r)))}`);
}
// Median |r| by |change_7d| tercile, within young comps (is the wild-TVL young the bad one?).
{
  const ys = young.filter((r) => r.absChg !== null).sort((a, b) => (a.absChg as number) - (b.absChg as number));
  const third = Math.floor(ys.length / 3);
  const groups = [ys.slice(0, third), ys.slice(third, 2 * third), ys.slice(2 * third)];
  groups.forEach((g, i) => {
    console.log(`young |chg| tercile ${i + 1} (n=${g.length}, |chg| ${(g[0]?.absChg as number).toFixed(0)}-${(g[g.length - 1]?.absChg as number).toFixed(0)}%): median |r| ${median(g.map((r) => Math.abs(r.r))).toFixed(3)} log, mean |r| ${mean(g.map((r) => Math.abs(r.r))).toFixed(3)}`);
  });
}

// ---- H2. hype-driven FDV: bias + ratio spread -----------------------
console.log('\n== H2. hype-driven FDV: bias (signed residual) and mcap/TVL spread ==');
console.log('r > 0 means the token trades ABOVE the TVL-implied value (model under-predicts); r < 0 means below.');
for (const [label, rs] of [['<1y', byBand('<1y')], ['1-2y', byBand('1-2y')], ['2-3y', byBand('2-3y')], ['3y+', byBand('3y+')], ['unknown', unknown], ['young(<2y)', young], ['old-known', oldKnown]] as [string, Row[]][]) {
  const s = rs.map((r) => r.r);
  console.log(`${label} (n=${rs.length}): mean signed r ${mean(s).toFixed(3)} log (x${(10 ** mean(s)).toFixed(2)} bias, SE ${se(s).toFixed(3)}, t=${(mean(s) / Math.max(1e-9, se(s))).toFixed(2)}) median signed ${median(s).toFixed(3)} share r>+0.5: ${Math.round((s.filter((v) => v > 0.5).length / s.length) * 100)}% share r<-0.5: ${Math.round((s.filter((v) => v < -0.5).length / s.length) * 100)}%`);
}
console.log('-- log10(mcap/TVL) spread by band (ratio dispersion, not level) --');
for (const [label, rs] of [['<1y', byBand('<1y')], ['1-2y', byBand('1-2y')], ['2-3y', byBand('2-3y')], ['3y+', byBand('3y+')], ['unknown', unknown], ['young(<2y)', young], ['old-known', oldKnown]] as [string, Row[]][]) {
  const lr = rs.map((r) => r.logRatio);
  const [q1, med, q3] = iqr(lr);
  console.log(`${label} (n=${rs.length}): log-ratio median ${med.toFixed(2)} IQR [${q1.toFixed(2)}, ${q3.toFixed(2)}] SD ${stdev(lr).toFixed(3)} (variance ratio vs old-known: ${(stdev(lr) ** 2 / stdev(oldKnown.map((r) => r.logRatio)) ** 2).toFixed(2)})`);
}

// ---- H3. heteroskedasticity: where does variance explode? -----------
console.log('\n== H3. heteroskedasticity: residual SD by band, by TVL, by category ==');
for (const [label, rs] of [['<1y', byBand('<1y')], ['1-2y', byBand('1-2y')], ['2-3y', byBand('2-3y')], ['3y+', byBand('3y+')], ['unknown', unknown], ['young(<2y)', young], ['old-known', oldKnown], ['all', rows]] as [string, Row[]][]) {
  console.log(`${label} (n=${rs.length}): in-sample resid SD ${stdev(rs.map((r) => r.r)).toFixed(3)} | fold-OOS |err| SD ${stdev(rs.map((r) => r.foldErr)).toFixed(3)}`);
}
{
  const xs = rows.map((r) => r.x).sort((a, b) => a - b);
  const t1 = xs[Math.floor(xs.length / 3)] as number;
  const t2 = xs[Math.floor((2 * xs.length) / 3)] as number;
  console.log(`TVL terciles (logTVL < ${t1.toFixed(2)} / ${t1.toFixed(2)}-${t2.toFixed(2)} / > ${t2.toFixed(2)}):`);
  for (const [label, rs] of [['low TVL', rows.filter((r) => r.x < t1)], ['mid TVL', rows.filter((r) => r.x >= t1 && r.x < t2)], ['high TVL', rows.filter((r) => r.x >= t2)]] as [string, Row[]][]) {
    console.log(`  ${label} (n=${rs.length}, young ${rs.filter((r) => r.age !== null && r.age < 2).length}): resid SD ${stdev(rs.map((r) => r.r)).toFixed(3)} median |r| ${median(rs.map((r) => Math.abs(r.r))).toFixed(3)}`);
  }
  console.log('  age x TVL cells (young/old-known x low/high TVL, median |r|):');
  for (const [al, arows] of [['young', young], ['old-known', oldKnown]] as [string, Row[]][]) {
    for (const [tl, tro] of [['low TVL', arows.filter((r) => r.x < t1)], ['high TVL', arows.filter((r) => r.x >= t2)]] as [string, Row[]][]) {
      if (tro.length >= 3) console.log(`    ${al} x ${tl}: n=${tro.length} resid SD ${stdev(tro.map((r) => r.r)).toFixed(3)} median |r| ${median(tro.map((r) => Math.abs(r.r))).toFixed(3)}`);
    }
  }
}
{
  const known = rows.filter((r) => r.age !== null);
  console.log(`|r| vs age (known-age n=${known.length}): ${corrReport(known.map((r) => r.age as number), known.map((r) => Math.abs(r.r)))}`);
  console.log(`|r| vs logTVL (all n=${rows.length}): ${corrReport(rows.map((r) => r.x), rows.map((r) => Math.abs(r.r)))}`);
  console.log(`signed r vs logTVL (all): ${corrReport(rows.map((r) => r.x), rows.map((r) => r.r))}`);
  console.log(`signed r vs age (known-age): ${corrReport(known.map((r) => r.age as number), known.map((r) => r.r))}`);
}
console.log('-- residual SD by category (n>=5) --');
{
  const byCat = new Map<string, Row[]>();
  for (const r of rows) {
    const l = byCat.get(r.cat) ?? [];
    l.push(r);
    byCat.set(r.cat, l);
  }
  const cats = [...byCat.entries()].filter(([, rs]) => rs.length >= 5).sort((a, b) => b[1].length - a[1].length);
  for (const [cat, rs] of cats) {
    const yng = rs.filter((r) => r.age !== null && r.age < 2).length;
    console.log(`  ${cat} (n=${rs.length}, young ${yng}): resid SD ${stdev(rs.map((r) => r.r)).toFixed(3)} median |r| ${median(rs.map((r) => Math.abs(r.r))).toFixed(3)} mean signed ${mean(rs.map((r) => r.r)).toFixed(3)}`);
  }
}

// ---- H4. category / chain mix ---------------------------------------
console.log('\n== H4. mix: do young comps sit in hard segments? ==');
{
  const dist = (rs: Row[]): [string, number][] => {
    const m = new Map<string, number>();
    for (const r of rs) m.set(r.cat, (m.get(r.cat) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  console.log(`young categories: ${dist(young).slice(0, 6).map(([c, n]) => `${c} ${n}`).join(', ')}`);
  console.log(`old-known categories: ${dist(oldKnown).slice(0, 6).map(([c, n]) => `${c} ${n}`).join(', ')}`);
  console.log(`unknown categories: ${dist(unknown).slice(0, 6).map(([c, n]) => `${c} ${n}`).join(', ')}`);
  const chainDist = (rs: Row[]): string => {
    const counts = [0, 0, 0, 0];
    for (const r of rs) counts[Math.min(3, r.nChains - 1)] = (counts[Math.min(3, r.nChains - 1)] as number) + 1;
    return `1 chain ${counts[0]}, 2 chains ${counts[1]}, 3 chains ${counts[2]}, 4+ chains ${counts[3]}`;
  };
  console.log(`chains young: ${chainDist(young)} (median ${median(young.map((r) => r.nChains))})`);
  console.log(`chains old-known: ${chainDist(oldKnown)} (median ${median(oldKnown.map((r) => r.nChains))})`);
  console.log(`chains unknown: ${chainDist(unknown)} (median ${median(unknown.map((r) => r.nChains))})`);
  console.log('-- median |r| by chain count (all comps, then young only) --');
  for (const n of [1, 2, 3, 4]) {
    const all = rows.filter((r) => (n === 4 ? r.nChains >= 4 : r.nChains === n));
    const yng = all.filter((r) => r.age !== null && r.age < 2);
    if (all.length >= 3) console.log(`  ${n === 4 ? '4+' : n} chain(s): all n=${all.length} median |r| ${median(all.map((r) => Math.abs(r.r))).toFixed(3)} resid SD ${stdev(all.map((r) => r.r)).toFixed(3)} | young n=${yng.length}${yng.length >= 3 ? ` median |r| ${median(yng.map((r) => Math.abs(r.r))).toFixed(3)}` : ''}`);
  }
  console.log('-- young residual by category (n>=3 young in category) vs old in same category --');
  const byCat = new Map<string, Row[]>();
  for (const r of rows) {
    const l = byCat.get(r.cat) ?? [];
    l.push(r);
    byCat.set(r.cat, l);
  }
  for (const [cat, rs] of [...byCat.entries()].sort((a, b) => b[1].length - a[1].length)) {
    const yng = rs.filter((r) => r.age !== null && r.age < 2);
    const old = rs.filter((r) => r.age !== null && r.age >= 2);
    if (yng.length >= 3) console.log(`  ${cat}: young n=${yng.length} median |r| ${median(yng.map((r) => Math.abs(r.r))).toFixed(3)} | old n=${old.length}${old.length >= 3 ? ` median |r| ${median(old.map((r) => Math.abs(r.r))).toFixed(3)}` : ' (too few old to compare)'}`);
  }
}

// ---- H5. unknown-age comps ------------------------------------------
console.log('\n== H5. unknown-age comps (n=22): young-like or old-like? ==');
{
  const ch = unknown.map((r) => r.chg).filter((c): c is number => c !== null);
  const [q1, med, q3] = iqr(unknown.map((r) => r.logRatio));
  console.log(`resid: median |r| ${median(unknown.map((r) => Math.abs(r.r))).toFixed(3)} SD ${stdev(unknown.map((r) => r.r)).toFixed(3)} mean signed ${mean(unknown.map((r) => r.r)).toFixed(3)} (young: median |r| ${median(young.map((r) => Math.abs(r.r))).toFixed(3)} SD ${stdev(young.map((r) => r.r)).toFixed(3)} mean ${mean(young.map((r) => r.r)).toFixed(3)}; old-known: median |r| ${median(oldKnown.map((r) => Math.abs(r.r))).toFixed(3)} SD ${stdev(oldKnown.map((r) => r.r)).toFixed(3)} mean ${mean(oldKnown.map((r) => r.r)).toFixed(3)})`);
  console.log(`fold-OOS: unknown median miss ${x(medianMiss(unknown.map((r) => r.foldErr)))} mean |err| ${mean(unknown.map((r) => r.foldErr)).toFixed(3)} (young ${x(medianMiss(young.map((r) => r.foldErr)))} / ${mean(young.map((r) => r.foldErr)).toFixed(3)}; old-known ${x(medianMiss(oldKnown.map((r) => r.foldErr)))} / ${mean(oldKnown.map((r) => r.foldErr)).toFixed(3)})`);
  console.log(`change_7d: median ${median(ch).toFixed(1)}% |chg| median ${median(ch.map((c) => Math.abs(c))).toFixed(1)}% (young |chg| median ${median(young.filter((r) => r.absChg !== null).map((r) => r.absChg as number)).toFixed(1)}%; old-known ${median(oldKnown.filter((r) => r.absChg !== null).map((r) => r.absChg as number)).toFixed(1)}%)`);
  console.log(`logTVL: median ${median(unknown.map((r) => r.x)).toFixed(2)} (young ${median(young.map((r) => r.x)).toFixed(2)}; old-known ${median(oldKnown.map((r) => r.x)).toFixed(2)})`);
  console.log(`log-ratio: median ${med.toFixed(2)} IQR [${q1.toFixed(2)}, ${q3.toFixed(2)}] SD ${stdev(unknown.map((r) => r.logRatio)).toFixed(3)} (young SD ${stdev(young.map((r) => r.logRatio)).toFixed(3)}; old-known SD ${stdev(oldKnown.map((r) => r.logRatio)).toFixed(3)})`);
  console.log(`gap sensitivity — fold mean |err| young vs old-KNOWN-only: ${mean(young.map((r) => r.foldErr)).toFixed(3)} vs ${mean(oldKnown.map((r) => r.foldErr)).toFixed(3)} (gap ${(mean(young.map((r) => r.foldErr)) - mean(oldKnown.map((r) => r.foldErr))).toFixed(3)} log)`);
  console.log(`gap sensitivity — fold mean |err| young vs old-INCLUDING-unknown: ${mean(young.map((r) => r.foldErr)).toFixed(3)} vs ${mean(oldAll.map((r) => r.foldErr)).toFixed(3)} (gap ${(mean(young.map((r) => r.foldErr)) - mean(oldAll.map((r) => r.foldErr))).toFixed(3)} log)`);
}

// ---- H6. outliers & leverage ----------------------------------------
console.log('\n== H6. outliers & leverage: is the young gap a few comps? ==');
{
  const topYoung = [...young].sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 8);
  console.log('top young comps by |in-sample residual|:');
  for (const r of topYoung) {
    console.log(`  ${r.slug} age=${r.age?.toFixed(2)}y cat=${r.cat} chains=${r.nChains} chg=${r.chg === null ? 'null' : `${r.chg.toFixed(0)}%`} logTVL=${r.x.toFixed(2)} r=${r.r.toFixed(3)} (x${(10 ** Math.abs(r.r)).toFixed(2)} miss) foldErr=${r.foldErr.toFixed(3)}`);
  }
  const dropTop = (rs: Row[], k: number): Row[] => {
    const drop = new Set([...rs].sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, k).map((r) => r.slug));
    return rs.filter((r) => !drop.has(r.slug));
  };
  for (const k of [1, 3, 5]) {
    const yLeft = dropTop(young, k);
    console.log(`young without top-${k} |r|: n=${yLeft.length} median |r| ${median(yLeft.map((r) => Math.abs(r.r))).toFixed(3)} (was ${median(young.map((r) => Math.abs(r.r))).toFixed(3)}) SD ${stdev(yLeft.map((r) => r.r)).toFixed(3)} (was ${stdev(young.map((r) => r.r)).toFixed(3)}) | fold mean |err| ${mean(yLeft.map((r) => r.foldErr)).toFixed(3)} (was ${mean(young.map((r) => r.foldErr)).toFixed(3)}) vs old-known fold mean ${mean(oldKnown.map((r) => r.foldErr)).toFixed(3)}`);
  }
  const topShare = (rs: Row[], k: number): number => {
    const ss = [...rs].sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
    const tot = rs.reduce((s, r) => s + r.r * r.r, 0);
    return ss.slice(0, k).reduce((s, r) => s + r.r * r.r, 0) / tot;
  };
  console.log(`share of young residual sum-of-squares in top-1/3/5: ${(topShare(young, 1) * 100).toFixed(0)}% / ${(topShare(young, 3) * 100).toFixed(0)}% / ${(topShare(young, 5) * 100).toFixed(0)}% (old-known top-3 share: ${(topShare(oldKnown, 3) * 100).toFixed(0)}%)`);
  // Leverage: distance of logTVL from the comps' mean logTVL.
  const mx = mean(rows.map((r) => r.x));
  console.log(`|r| vs |logTVL - mean logTVL| (leverage): ${corrReport(rows.map((r) => Math.abs(r.x - mx)), rows.map((r) => Math.abs(r.r)))}`);
  console.log(`young logTVL range [${Math.min(...young.map((r) => r.x)).toFixed(2)}, ${Math.max(...young.map((r) => r.x)).toFixed(2)}] vs old-known [${Math.min(...oldKnown.map((r) => r.x)).toFixed(2)}, ${Math.max(...oldKnown.map((r) => r.x)).toFixed(2)}]; young in bottom TVL decile: ${young.filter((r) => r.x < rows.map((q) => q.x).sort((a, b) => a - b)[Math.floor(rows.length * 0.1)] as number).length} of ${young.length}`);
  console.log(`xsy check (v6's single-comp fold-win killer): ${(() => {
    const xsy = rows.find((r) => r.slug === 'xsy');
    return xsy ? `age=${xsy.age?.toFixed(2)}y r=${xsy.r.toFixed(3)} foldErr=${xsy.foldErr.toFixed(3)} chg=${xsy.chg} cat=${xsy.cat}` : 'not a comp';
  })()}`);
}

// ---- H7. feature scan + candidate gate -------------------------------
console.log('\n== H7. feature scan: does ANY available field explain the residual? ==');
console.log('Screening rule (fixed a priori): |Spearman rho| >= 0.25 on the signed in-sample residual screens a feature in for a gate test.');
interface Screen { name: string; rho: number; r: number; n: number }
const screens: Screen[] = [];
{
  const known = rows.filter((r) => r.age !== null);
  const pairs: [string, number[], number[]][] = [
    ['change_7d (signed)', rows.filter((r) => r.chg !== null).map((r) => r.chg as number), rows.filter((r) => r.chg !== null).map((r) => r.r)],
    ['|change_7d|', rows.filter((r) => r.absChg !== null).map((r) => r.absChg as number), rows.filter((r) => r.absChg !== null).map((r) => r.r)],
    ['|change_7d| vs |r|', rows.filter((r) => r.absChg !== null).map((r) => r.absChg as number), rows.filter((r) => r.absChg !== null).map((r) => Math.abs(r.r))],
    ['logTVL', rows.map((r) => r.x), rows.map((r) => r.r)],
    ['log mcap', rows.map((r) => r.y), rows.map((r) => r.r)],
    ['chain count', rows.map((r) => r.nChains), rows.map((r) => r.r)],
    ['age (known-age only)', known.map((r) => r.age as number), known.map((r) => r.r)],
    ['age vs |r| (known-age)', known.map((r) => r.age as number), known.map((r) => Math.abs(r.r))],
    ['|change_7d| (young only)', young.filter((r) => r.absChg !== null).map((r) => r.absChg as number), young.filter((r) => r.absChg !== null).map((r) => r.r)],
    ['|change_7d| vs |r| (young only)', young.filter((r) => r.absChg !== null).map((r) => r.absChg as number), young.filter((r) => r.absChg !== null).map((r) => Math.abs(r.r))],
    ['change_7d (young only)', young.filter((r) => r.chg !== null).map((r) => r.chg as number), young.filter((r) => r.chg !== null).map((r) => r.r)],
    ['logTVL (young only)', young.map((r) => r.x), young.map((r) => r.r)],
    ['chain count (young only)', young.map((r) => r.nChains), young.map((r) => r.r)],
  ];
  for (const [name, a, b] of pairs) {
    const rho = spearman(a, b);
    const r = pearson(a, b);
    screens.push({ name, rho, r, n: a.length });
    console.log(`  ${name}: ${corrReport(a, b)}${Math.abs(rho) >= 0.25 ? '  <-- SCREENS IN' : ''}`);
  }
  // Category mean-residual table (n>=5): a category offset is a feature too.
  const byCat = new Map<string, Row[]>();
  for (const r of rows) {
    const l = byCat.get(r.cat) ?? [];
    l.push(r);
    byCat.set(r.cat, l);
  }
  console.log('  category mean signed residual (n>=5; a persistent offset would show here):');
  for (const [cat, rs] of [...byCat.entries()].filter(([, rs]) => rs.length >= 5).sort((a, b) => Math.abs(mean(b[1].map((r) => r.r))) - Math.abs(mean(a[1].map((r) => r.r))))) {
    console.log(`    ${cat} n=${rs.length}: mean r ${mean(rs.map((r) => r.r)).toFixed(3)} (SE ${se(rs.map((r) => r.r)).toFixed(3)}) median |r| ${median(rs.map((r) => Math.abs(r.r))).toFixed(3)}`);
  }
}

// Gate-test every screened-in feature as a residual-regression term on
// top of the shipped V3 model (same pattern as the v4 HHI term: fit the
// term on the TRAIN residuals only, then add it to the prediction).
// Standard gate: win 5-fold AND the 2024-01-01 time split vs baseline
// beyond the x0.01 band. The 2025-10-01 split (all-young test set) is
// reported as a second, young-focused check: a candidate that claims to
// fix young comps must not lose there either.
type Build = (train: CompPoint[]) => (p: SnapProtocol) => number;
function evalTimeAt(cutoff: string, build: Build): { median: number | null; within: number | null; nTest: number } {
  const train = comps.filter((pt) => pt.listed !== null && pt.listed < cutoff);
  const test = comps.filter((pt) => pt.listed !== null && pt.listed >= cutoff);
  if (train.length < 20 || test.length < 10) return { median: null, within: null, nTest: test.length };
  const predict = build(train);
  const errs = test.map((pt) => Math.abs(pt.y - predict(protos.get(pt.slug) as SnapProtocol)));
  return { median: medianMiss(errs), within: within3(errs), nTest: test.length };
}
function residualTermBuild(feat: (p: SnapProtocol) => number): Build {
  return (train) => {
    const base = buildModel(V3_SPEC, train, protos, asOf);
    const feats = train.map((pt) => feat(protos.get(pt.slug) as SnapProtocol));
    const res = train.map((pt) => pt.y - base.predict(protos.get(pt.slug) as SnapProtocol));
    const mf = mean(feats);
    const mr = mean(res);
    let cov = 0, vf = 0;
    for (let i = 0; i < train.length; i += 1) {
      cov += ((feats[i] as number) - mf) * ((res[i] as number) - mr);
      vf += ((feats[i] as number) - mf) ** 2;
    }
    const b = vf === 0 ? 0 : cov / vf;
    const a = mr - b * mf;
    return (p: SnapProtocol): number => base.predict(p) + a + b * feat(p);
  };
}
const baseBuild: Build = (train) => {
  const m = buildModel(V3_SPEC, train, protos, asOf);
  return (p) => m.predict(p);
};
const baseEval = evalModel(baseBuild, comps, protos, true);
const baseT24 = evalTimeAt('2024-01-01', baseBuild);
const baseT2510 = evalTimeAt('2025-10-01', baseBuild);
console.log(`\nbaseline (gate reference): fold ${x(baseEval.foldMedian)} time2024 ${baseT24.median === null ? 'n/a' : x(baseT24.median)} (n=${baseT24.nTest}) time2025-10 ${baseT2510.median === null ? 'n/a' : x(baseT2510.median)} (n=${baseT2510.nTest})`);
{
  const trainMedianAge = median(rows.filter((r) => r.age !== null).map((r) => r.age as number));
  // [candidate name, screen key it must match, feature, force-test]
  // force-test = true means POST-HOC sensitivity (not pre-registered):
  // run through the gate anyway and label it as such — a post-hoc win
  // would still need independent confirmation before anyone ships it.
  const feats: [string, string, (p: SnapProtocol) => number, boolean][] = [
    ['|change_7d|', '|change_7d|', (p) => (p.change_7d === null ? 0 : Math.abs(p.change_7d)), false],
    ['change_7d (signed)', 'change_7d (signed)', (p) => (p.change_7d === null ? 0 : p.change_7d), false],
    ['age (unknown -> train median)', 'age (known-age only)', (p) => yearsBetween(p.listed_at, asOf) ?? trainMedianAge, false],
    ['|change_7d| x young(<2y)', '|change_7d| (young only)', (p) => {
      const age = yearsBetween(p.listed_at, asOf);
      return age !== null && age < 2 ? (p.change_7d === null ? 0 : Math.abs(p.change_7d)) : 0;
    }, false],
    ['logTVL x young(<2y)', 'logTVL (young only)', (p) => {
      const age = yearsBetween(p.listed_at, asOf);
      return age !== null && age < 2 ? Math.log10(Math.max(1, p.tvl_usd)) : 0;
    }, false],
    // Chain count screened in ONLY in its young-only pairing (rho=-0.316,
    // n=27). The young-interacted form is genuinely new: v4's HHI terms
    // were global (all comps); this one says chains matter only when young.
    ['chain count x young(<2y)', 'chain count (young only)', (p) => {
      const age = yearsBetween(p.listed_at, asOf);
      return age !== null && age < 2 ? Math.max(1, p.chains.length) : 0;
    }, false],
    ['log10(chain count) x young(<2y)', 'chain count (young only)', (p) => {
      const age = yearsBetween(p.listed_at, asOf);
      return age !== null && age < 2 ? Math.log10(Math.max(1, p.chains.length)) : 0;
    }, false],
    // POST-HOC: the young |chg| tercile split (H1) showed median |r|
    // 0.32/0.30/0.75 across terciles even though the correlations are
    // ~0. Test the |chg| terms anyway as a labelled sensitivity check.
    ['|change_7d| (POST-HOC tercile sensitivity)', '', (p) => (p.change_7d === null ? 0 : Math.abs(p.change_7d)), true],
    ['|change_7d| x young (POST-HOC tercile sensitivity)', '', (p) => {
      const age = yearsBetween(p.listed_at, asOf);
      return age !== null && age < 2 ? (p.change_7d === null ? 0 : Math.abs(p.change_7d)) : 0;
    }, true],
  ];
  const screenedIn = new Set(screens.filter((s) => Math.abs(s.rho) >= 0.25).map((s) => s.name));
  console.log('screened in by |rho|>=0.25:', [...screenedIn].join('; ') || '(none)');
  for (const [name, key, feat, force] of feats) {
    if (!force && !screenedIn.has(key)) {
      console.log(`candidate [${name}]: NOT TESTED — did not screen in (|rho| < 0.25 on every pairing)`);
      continue;
    }
    const ev = evalModel(residualTermBuild(feat), comps, protos, true);
    const t24 = evalTimeAt('2024-01-01', residualTermBuild(feat));
    const t2510 = evalTimeAt('2025-10-01', residualTermBuild(feat));
    const winFold = ev.foldMedian < baseEval.foldMedian - 0.01;
    const winT24 = t24.median !== null && baseT24.median !== null && t24.median < baseT24.median - 0.01;
    const winT2510 = t2510.median !== null && baseT2510.median !== null && t2510.median < baseT2510.median - 0.01;
    console.log(`candidate [${name}]: fold ${x(ev.foldMedian)} (${winFold ? 'WIN' : 'lose'}) time2024 ${t24.median === null ? 'n/a' : x(t24.median)} (${winT24 ? 'WIN' : 'lose'}) time2025-10 ${t2510.median === null ? 'n/a' : x(t2510.median)} (${winT2510 ? 'WIN' : 'lose'}) => ${winFold && winT24 ? 'WINS STANDARD GATE' : 'DROP'}`);
  }
  console.log('chain count: NOT re-tested — v4 already tested both HHI forms (logn, invn) and both lost the fold; a third test of the same term would be a repeat, not a new hypothesis.');
}

// ---- I. quantification: what explains the young gap? -----------------
console.log('\n== I. quantification: what explains the young-vs-old gap? ==');
{
  // Gap definitions (fold out-of-sample, log units):
  const gapMean = mean(young.map((r) => r.foldErr)) - mean(oldKnown.map((r) => r.foldErr));
  const gapMed = median(young.map((r) => r.foldErr)) - median(oldKnown.map((r) => r.foldErr));
  console.log(`gap to explain (fold OOS): mean |err| young ${mean(young.map((r) => r.foldErr)).toFixed(3)} vs old-known ${mean(oldKnown.map((r) => r.foldErr)).toFixed(3)} = +${gapMean.toFixed(3)} log; median |err| gap ${gapMed.toFixed(3)} log (young median is LOWER: fold median miss young ${x(medianMiss(young.map((r) => r.foldErr)))} vs old ${x(medianMiss(oldKnown.map((r) => r.foldErr)))})`);
  console.log(`gap to explain (time-split, test-set median miss): x2.23 (2024-01, test mean age ~2y) -> x6.80 (2025-10, test all <1.1y). In-sample resid SD gap: young ${stdev(young.map((r) => r.r)).toFixed(3)} vs old-known ${stdev(oldKnown.map((r) => r.r)).toFixed(3)} = +${(stdev(young.map((r) => r.r)) - stdev(oldKnown.map((r) => r.r))).toFixed(3)} log.`);
  // (a) TVL volatility: R^2 of |r| on |change_7d| within young.
  const yChg = young.filter((r) => r.absChg !== null);
  const rhoAbs = pearson(yChg.map((r) => r.absChg as number), yChg.map((r) => Math.abs(r.r)));
  console.log(`(a) volatility: within young, corr(|change_7d|, |r|) r=${Number.isNaN(rhoAbs) ? 'n/a' : rhoAbs.toFixed(3)} -> R^2=${Number.isNaN(rhoAbs) ? 'n/a' : (rhoAbs ** 2).toFixed(3)} of |residual| variance. |change_7d| median young ${median(yChg.map((r) => r.absChg as number)).toFixed(1)}% vs old-known ${median(oldKnown.filter((r) => r.absChg !== null).map((r) => r.absChg as number)).toFixed(1)}%.`);
  // (b) outliers: share of young squared-residual mass in top-3 (computed in H6, repeated here for the ledger).
  const ss = [...young].sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  const tot = young.reduce((s, r) => s + r.r * r.r, 0);
  console.log(`(b) outliers: top-3 young comps hold ${(ss.slice(0, 3).reduce((s, r) => s + r.r * r.r, 0) / tot * 100).toFixed(0)}% of young residual sum-of-squares; dropping them moves young median |r| ${median(young.map((r) => Math.abs(r.r))).toFixed(3)} -> ${median(ss.slice(3).map((r) => Math.abs(r.r))).toFixed(3)} and fold mean |err| ${mean(young.map((r) => r.foldErr)).toFixed(3)} -> ${mean(ss.slice(3).map((r) => r.foldErr)).toFixed(3)}.`);
  // (c) category mix: standardise young to the old-known category mix.
  const byCatOld = new Map<string, number>();
  for (const r of oldKnown) byCatOld.set(r.cat, (byCatOld.get(r.cat) ?? 0) + 1);
  const youngByCat = new Map<string, Row[]>();
  for (const r of young) {
    const l = youngByCat.get(r.cat) ?? [];
    l.push(r);
    youngByCat.set(r.cat, l);
  }
  let wSum = 0, wMed = 0;
  for (const [cat, nOld] of byCatOld) {
    const ys = youngByCat.get(cat);
    if (ys && ys.length >= 2) {
      const w = nOld / oldKnown.length;
      wSum += w;
      wMed += w * median(ys.map((r) => Math.abs(r.r)));
    }
  }
  console.log(`(c) category mix: young median |r| reweighted to old-known category shares = ${(wMed / Math.max(1e-9, wSum)).toFixed(3)} (vs unweighted ${median(young.map((r) => Math.abs(r.r))).toFixed(3)}); old-known median |r| = ${median(oldKnown.map((r) => Math.abs(r.r))).toFixed(3)}. Categories covering ${Math.round(wSum * 100)}% of old-known weight had >=2 young comps.`);
  // (d) TVL level: young vs old at matched TVL (within the middle tercile).
  const xs = rows.map((r) => r.x).sort((a, b) => a - b);
  const t1 = xs[Math.floor(xs.length / 3)] as number;
  const t2 = xs[Math.floor((2 * xs.length) / 3)] as number;
  const yMid = young.filter((r) => r.x >= t1 && r.x < t2);
  const oMid = oldKnown.filter((r) => r.x >= t1 && r.x < t2);
  console.log(`(d) TVL level: middle-TVL tercile — young n=${yMid.length} median |r| ${yMid.length ? median(yMid.map((r) => Math.abs(r.r))).toFixed(3) : 'n/a'} vs old-known n=${oMid.length} median |r| ${oMid.length ? median(oMid.map((r) => Math.abs(r.r))).toFixed(3) : 'n/a'}. Young median logTVL ${median(young.map((r) => r.x)).toFixed(2)} vs old-known ${median(oldKnown.map((r) => r.x)).toFixed(2)}.`);
  // (e) bias: how much of the gap is a level shift vs spread?
  console.log(`(e) level vs spread: young mean signed r ${mean(young.map((r) => r.r)).toFixed(3)} (SE ${se(young.map((r) => r.r)).toFixed(3)}) vs old-known ${mean(oldKnown.map((r) => r.r)).toFixed(3)} (SE ${se(oldKnown.map((r) => r.r)).toFixed(3)}) — the level gap is ${(mean(young.map((r) => r.r)) - mean(oldKnown.map((r) => r.r))).toFixed(3)} log, the SD gap is ${(stdev(young.map((r) => r.r)) - stdev(oldKnown.map((r) => r.r))).toFixed(3)} log.`);
}
console.log('\nDone. No shipped file was modified by this script.');
