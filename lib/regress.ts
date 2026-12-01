// Small regressions, kept in one place so no fitting formula is
// written twice: plain OLS, weighted OLS, Huber robust regression
// (v5 §7.1) and the multi-feature least squares used by the curved
// shapes. Pure functions of their inputs — no randomness, so two
// runs agree.

import type { CompPoint } from './comps.ts';
import { leastSquares, median } from './util.ts';

export interface OlsFit {
  intercept: number;
  slope: number;
}

export function ols(points: CompPoint[]): OlsFit {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) * (p.x - mx);
  }
  const slope = den === 0 ? 0 : num / den;
  return { intercept: my - slope * mx, slope };
}

/** Weighted OLS: the workhorse of the Huber fit below. */
export function wols(points: CompPoint[], w: number[]): OlsFit {
  let sw = 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < points.length; i += 1) {
    const wi = w[i] as number;
    sw += wi;
    mx += wi * (points[i] as CompPoint).x;
    my += wi * (points[i] as CompPoint).y;
  }
  mx /= Math.max(1e-12, sw);
  my /= Math.max(1e-12, sw);
  let num = 0;
  let den = 0;
  for (let i = 0; i < points.length; i += 1) {
    const wi = w[i] as number;
    const pt = points[i] as CompPoint;
    num += wi * (pt.x - mx) * (pt.y - my);
    den += wi * (pt.x - mx) * (pt.x - mx);
  }
  const slope = den === 0 ? 0 : num / den;
  return { intercept: my - slope * mx, slope };
}

/** Huber robust regression: iteratively reweighted least squares
 *  with the standard c=1.345 tuning constant and a MAD scale, 50
 *  fixed iterations from the OLS start. An outlier comp gets a
 *  weight below 1 instead of dragging the line. Deterministic. */
export function huberOls(points: CompPoint[], c = 1.345, iters = 50): OlsFit {
  let fit = ols(points);
  for (let it = 0; it < iters; it += 1) {
    const res = points.map((p) => p.y - (fit.intercept + fit.slope * p.x));
    const s = 1.4826 * median(res.map((r) => Math.abs(r)));
    const scale = s > 1e-9 ? s : 1;
    const w = res.map((r) => (Math.abs(r) <= c * scale ? 1 : (c * scale) / Math.abs(r)));
    fit = wols(points, w);
  }
  return fit;
}

/** Least squares for a small feature matrix (thin wrapper over the
 *  generic solver in util.ts). */
export function olsMulti(points: CompPoint[], features: (pt: CompPoint) => number[]): number[] {
  return leastSquares(points.map(features), points.map((p) => p.y));
}
