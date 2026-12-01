// Held-out evaluation and the gating rule. Every candidate — value
// term, odds model, comps ablation — is judged here, on the same two
// tests, and ships only if it wins BOTH beyond a x0.01 tie band.
// A win on one test and a loss on the other is a loss; a tie is not a
// win. Every evaluation refits on the training fold only, so no test
// protocol ever contributes to its own prediction.

import type { SnapProtocol } from './types.ts';
import type { CompPoint } from './comps.ts';
import { ols } from './regress.ts';
import { noiseMultiplier } from './util.ts';

export function medianMiss(errs: number[]): number {
  const s = [...errs].sort((a, b) => a - b);
  return 10 ** (s[Math.floor(s.length / 2)] ?? 0);
}

export function within3(errs: number[]): number {
  return errs.filter((e) => 10 ** e <= 3).length / Math.max(1, errs.length);
}

export interface EvalResult {
  foldMedian: number;
  foldWithin: number;
  looMedian: number;
  looWithin: number;
  timeMedian: number | null;
  timeWithin: number | null;
  timeTrain: number;
  timeTest: number;
}

/** Evaluate a model builder on the comps. The builder receives the
 *  training points and returns a predictor of log10(FDV) — it is
 *  called once per fold, once per left-out comp, and once for the
 *  time split, so anything it fits comes from the training set only.
 *  v5 efficiency: `skipLoo` skips the leave-one-out loop. The LOO
 *  numbers are only ever reported for the SHIPPED model (the
 *  candidate tables show fold and time-split only), so screening
 *  candidates without LOO changes no reported number and cuts about
 *  90% of a screening evaluation (90 of 96 model builds are LOO). */
export function evalModel(
  build: (train: CompPoint[]) => (p: SnapProtocol) => number,
  comps: CompPoint[],
  protos: Map<string, SnapProtocol>,
  skipLoo = false,
): EvalResult {
  const sorted = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const foldErrs: number[] = [];
  for (let f = 0; f < 5; f += 1) {
    const test = sorted.filter((_, i) => i % 5 === f);
    const train = sorted.filter((_, i) => i % 5 !== f);
    const predict = build(train);
    for (const pt of test) {
      const p = protos.get(pt.slug) as SnapProtocol;
      foldErrs.push(Math.abs(pt.y - predict(p)));
    }
  }
  const looErrs: number[] = [];
  if (!skipLoo) {
    for (let i = 0; i < comps.length; i += 1) {
      const train = comps.filter((_, j) => j !== i);
      const predict = build(train);
      const pt = comps[i] as CompPoint;
      const p = protos.get(pt.slug) as SnapProtocol;
      looErrs.push(Math.abs(pt.y - predict(p)));
    }
  }
  const trainT = comps.filter((pt) => pt.listed !== null && pt.listed < '2024-01-01');
  const testT = comps.filter((pt) => pt.listed !== null && pt.listed >= '2024-01-01');
  let timeMedian: number | null = null;
  let timeWithin: number | null = null;
  if (trainT.length >= 20 && testT.length >= 10) {
    const predict = build(trainT);
    const errs = testT.map((pt) => Math.abs(pt.y - predict(protos.get(pt.slug) as SnapProtocol)));
    timeMedian = medianMiss(errs);
    timeWithin = within3(errs);
  }
  return {
    foldMedian: medianMiss(foldErrs), foldWithin: within3(foldErrs),
    // -1 is the sentinel for "not computed" when skipLoo is set:
    // a real median miss is always >= 1, so -1 can never be read
    // as a result. Only the shipped model's LOO is ever reported.
    looMedian: skipLoo ? -1 : medianMiss(looErrs),
    looWithin: skipLoo ? -1 : within3(looErrs),
    timeMedian, timeWithin, timeTrain: trainT.length, timeTest: testT.length,
  };
}

/** The gate: strictly better than the base on BOTH tests, beyond the
 *  x0.01 tie band. Null time results never win. */
export function beatsBase(fold: number, time: number | null, baseFold: number, baseTime: number | null): boolean {
  return fold < baseFold - 0.01 && time !== null && baseTime !== null && time < baseTime - 0.01;
}

/** Noise placebo: the curve plus a deterministic random multiplier per
 *  slug. It must make held-out error worse — a placebo must fail. */
export function noisePredict(fit: { intercept: number; slope: number }): (p: SnapProtocol) => number {
  return (p: SnapProtocol): number =>
    fit.intercept + fit.slope * Math.log10(Math.max(1, p.tvl_usd)) + Math.log10(noiseMultiplier(p.slug));
}

/** Label-permutation placebo: FDV labels rotated by a fixed 37 places
 *  among the sorted comps, curve refit on the shuffled labels. A model
 *  that still "works" here is fitting noise, not value. */
export function permutedPredict(train: CompPoint[]): (p: SnapProtocol) => number {
  const ys = train.map((pt) => pt.y);
  const shuffled = train.map((pt, i) => ({ ...pt, y: ys[(i + 37) % ys.length] as number }));
  const f = ols(shuffled);
  return (p: SnapProtocol): number => f.intercept + f.slope * Math.log10(Math.max(1, p.tvl_usd));
}
