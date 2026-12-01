// Uncertainty intervals for the implied value: split-conformal 80%
// intervals, calibrated per age band. The point estimate never moves
// — the interval only says how wide the honest range around it is.
//
// Method (normalised conformal prediction, the fynix39 pattern from
// docs/ATM.md): for each live-token comp, take the residual of the
// SHIPPED model under 5-fold cross-fitting (the prediction for a comp
// comes from a model that never saw it — the same fold assignment as
// lib/validate.ts, so the fold median miss from this loop must match
// the validation record). Score each comp by |residual| / SD of its
// age band, take the 80% conformal quantile q of the pooled scores
// (finite-sample corrected), and give band g the half-width
// h_g = q * SD_g. Widths are therefore monotone in the band's residual
// SD by construction: <1y and unknown — the two hard groups from
// docs/YOUNG-COMPS.md — get the widest intervals, 1-2y the narrowest.
// A plain per-band quantile was tried first and REJECTED: with n=10-29
// per band the order statistics are so noisy that 2-3y (SD 0.719) came
// out wider than <1y (SD 0.944), which contradicts the measured
// variances. The normalised form fixes the ordering while staying
// conformal: the pooled score quantile is still an 80% conformal
// quantile, only the difficulty function is the band SD.
//
// Coverage is reported twice, honestly: in-sample (full-fit residuals
// against the shipped half-widths) and blind (5-fold: each comp's
// interval is calibrated on the OTHER comps only — q and the band SDs
// both leave it out — and its own prediction never saw it). The claim
// is "80% interval" only because both numbers land on 80% (see
// docs/VALIDATION.md); if they did not, the claim would say so.

import type { SnapProtocol } from './types.ts';
import type { CompPoint } from './comps.ts';
import { ageBand, stdev, yearsBetween } from './util.ts';

export const INTERVAL_LEVEL = 0.8;

export const AGE_BANDS = ['<1y', '1-2y', '2-3y', '3y+', 'unknown'] as const;

export function bandOf(p: SnapProtocol, asOf: string): string {
  return ageBand(yearsBetween(p.listed_at, asOf));
}

/** The conformal quantile with the finite-sample correction: the
 *  k-th smallest value, k = ceil((n+1) * level), capped at n. Input
 *  must already be sorted ascending. */
export function conformalQuantile(sortedAsc: number[], level: number): number {
  if (sortedAsc.length === 0) return 0;
  const k = Math.min(sortedAsc.length, Math.ceil((sortedAsc.length + 1) * level));
  return sortedAsc[k - 1] as number;
}

export interface IntervalBand {
  band: string;
  n: number;
  halfWidth: number;
  sd: number;
  widthRatio: number;
  coverageFold: number;
}

export interface IntervalCalibration {
  level: number;
  q: number;
  bands: IntervalBand[];
  coverageInSample: number;
  coverageFold: number;
}

function scoreOf(absResidual: number, sd: number): number {
  if (sd > 1e-12) return absResidual / sd;
  return absResidual > 1e-12 ? 1e9 : 0;
}

/** 5-fold out-of-fold residuals, same assignment as lib/validate.ts:
 *  comps sorted by slug, fold f holds out every 5th comp. Exported
 *  so the test suite can check this loop's fold median miss against
 *  lib/validate.ts — the two must agree, or the fold builder does not
 *  mirror the shipped model. */
export function foldResiduals(
  comps: CompPoint[],
  protos: Map<string, SnapProtocol>,
  build: (train: CompPoint[]) => (p: SnapProtocol) => number,
): Map<string, number> {
  const sorted = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const out = new Map<string, number>();
  for (let f = 0; f < 5; f += 1) {
    const test = sorted.filter((_, i) => i % 5 === f);
    const train = sorted.filter((_, i) => i % 5 !== f);
    const predict = build(train);
    for (const pt of test) {
      const p = protos.get(pt.slug) as SnapProtocol;
      out.set(pt.slug, pt.y - predict(p));
    }
  }
  return out;
}

/** Calibrate the intervals on the shipped model. `predictFull` is the
 *  shipped predictor (full fit); `build` refits the SAME shipped spec
 *  on a training subset, for the 5-fold out-of-fold residuals. The
 *  fold builder must mirror the shipped model — the test suite checks
 *  the fold median miss from this loop against the validation record. */
export function calibrateIntervals(
  comps: CompPoint[],
  protos: Map<string, SnapProtocol>,
  asOf: string,
  predictFull: (p: SnapProtocol) => number,
  build: (train: CompPoint[]) => (p: SnapProtocol) => number,
): IntervalCalibration {
  const foldResidual = foldResiduals(comps, protos, build);
  const rows = comps.map((pt) => {
    const p = protos.get(pt.slug) as SnapProtocol;
    return {
      slug: pt.slug,
      band: bandOf(p, asOf),
      rFull: pt.y - predictFull(p),
      rFold: foldResidual.get(pt.slug) as number,
    };
  });

  // Band SDs from the fold residuals, pooled score quantile q. A
  // band with fewer than 2 comps has no measurable SD of its own, so
  // it falls back to the pooled SD — a zero-width interval would claim
  // a false precision. (On the sealed snapshot every band has n>=10,
  // so the fallback never fires there.)
  const pooledSd = stdev(rows.map((r) => r.rFold));
  const sdByBand = new Map<string, number>();
  for (const b of AGE_BANDS) {
    const xs = rows.filter((r) => r.band === b).map((r) => r.rFold);
    sdByBand.set(b, xs.length >= 2 ? stdev(xs) : pooledSd);
  }
  const scores = rows.map((r) => scoreOf(Math.abs(r.rFold), sdByBand.get(r.band) as number));
  const q = conformalQuantile([...scores].sort((a, b) => a - b), INTERVAL_LEVEL);
  const halfWidth = (band: string): number => q * (sdByBand.get(band) as number);

  // In-sample coverage: full-fit residuals against the shipped widths.
  let inHits = 0;
  for (const r of rows) if (Math.abs(r.rFull) <= halfWidth(r.band) + 1e-12) inHits += 1;

  // Blind coverage: leave-one-out over the whole calibration — for
  // each comp, q and its band's SD are recomputed without it, and its
  // own prediction never saw it (fold residual).
  let foldHits = 0;
  const bandHits = new Map<string, number>();
  for (const r of rows) {
    const others = rows.filter((x) => x.slug !== r.slug);
    const pooledMinus = stdev(others.map((x) => x.rFold));
    const sdMinus = new Map<string, number>();
    for (const b of AGE_BANDS) {
      const xs = others.filter((x) => x.band === b).map((x) => x.rFold);
      sdMinus.set(b, xs.length >= 2 ? stdev(xs) : pooledMinus);
    }
    const qMinus = conformalQuantile(
      others.map((x) => scoreOf(Math.abs(x.rFold), sdMinus.get(x.band) as number)).sort((a, b) => a - b),
      INTERVAL_LEVEL,
    );
    const h = qMinus * (sdMinus.get(r.band) as number);
    const hit = Math.abs(r.rFold) <= h + 1e-12;
    if (hit) {
      foldHits += 1;
      bandHits.set(r.band, (bandHits.get(r.band) ?? 0) + 1);
    }
  }

  // Bands keep raw values: the board uses them unrounded, and the
  // validation record rounds them when it maps this calibration.
  const bands: IntervalBand[] = AGE_BANDS.map((b) => {
    const n = rows.filter((r) => r.band === b).length;
    const h = halfWidth(b);
    return {
      band: b,
      n,
      halfWidth: h,
      sd: sdByBand.get(b) as number,
      widthRatio: 10 ** (2 * h),
      coverageFold: (bandHits.get(b) ?? 0) / Math.max(1, n),
    };
  });
  return {
    level: INTERVAL_LEVEL,
    q,
    bands,
    coverageInSample: inHits / Math.max(1, rows.length),
    coverageFold: foldHits / Math.max(1, rows.length),
  };
}

/** The interval for one point prediction (log10 FDV): [pred - h,
 *  pred + h] in log space, as integer dollars. floor/ceil guarantee
 *  the rounded point estimate sits inside: lo <= implied <= hi. */
export function intervalUsd(predictedLog: number, halfWidth: number): { lo: number; hi: number } {
  const lo = Math.max(1, Math.floor(10 ** (predictedLog - halfWidth)));
  const hi = Math.max(1, Math.ceil(10 ** (predictedLog + halfWidth)));
  return { lo, hi };
}
