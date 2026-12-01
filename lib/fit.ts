// The valuation model: a log-log curve on live-token comps, adjusted by
// the protocol's own growth and seasoning, with optional pooled offsets,
// a chain-concentration term, and ensembles. Every shape is a parameter
// of ModelSpec, so the experiment runner can test one shape at a time
// against the v3 model with the same two-test gate — nothing here
// decides what ships; the gate in lib/validate.ts does.
//
//   log10(FDV) = base(log10 TVL) + growthAdj + seasonAdj + poolOffset
//                + hhiTerm
//   base       linear, quadratic, or piecewise (break at the train
//              comps' median log10 TVL)
//   growthAdj  localSlope x log10(clamp((1+w)^exp)) — w is the 7-day
//              TVL change, clamped to [growthLo, growthHi] percent
//   seasonAdj  linear in age (0.80-1.00) or hazard-shaped from the
//              age-band token rate
//   poolOffset mean residual per category (or category x first chain),
//              shrunk by n/(n+k) toward zero
//   hhiTerm    residual regression on chain concentration: log10 of the
//              chain count, or its inverse — fitted on the train set

import type { SnapProtocol } from './types.ts';
import type { CompPoint } from './comps.ts';
import { clamp, median, yearsBetween } from './util.ts';
import { huberOls, ols, olsMulti } from './regress.ts';
import { bandRates } from './odds.ts';

export type { OlsFit } from './regress.ts';

export interface ModelSpec {
  curve: 'linear' | 'quad' | 'piecewise';
  growth: boolean;
  growthExp: number;
  growthLo: number;
  growthHi: number;
  season: 'linear' | 'hazard' | 'none';
  poolK: number | null;
  poolScope: 'category' | 'catchain';
  poolMinN: number;
  hhi: 'none' | 'logn' | 'invn';
  /** v5 §7.1: Huber robust base curve instead of OLS (linear only). */
  robust: 'none' | 'huber';
  /** v5 §7.2: residual regression on (logTVL - mean) x log(growth). */
  inter: boolean;
  /** v5 §7.3: pool shrinkage k learned from the train set
   *  (within/between residual variance) instead of a fixed grid. */
  poolEB: boolean;
}

/** The v3 shipped model, as a spec: one global line, growth squared
 *  and clamped to ±20%, linear seasoning, no pooling, no HHI term. */
export const V3_SPEC: ModelSpec = {
  curve: 'linear', growth: true, growthExp: 2, growthLo: -20, growthHi: 20,
  season: 'linear', poolK: null, poolScope: 'category', poolMinN: 0, hhi: 'none',
  robust: 'none', inter: false, poolEB: false,
};

export interface BuiltModel {
  predict(p: SnapProtocol): number;
  curveValue(tvl: number): number;
  growthFactor(p: SnapProtocol): number;
  seasoning(p: SnapProtocol): number;
  intercept: number;
  slope: number;
  describe(): string;
}

function poolKey(p: SnapProtocol, scope: 'category' | 'catchain'): string {
  const cat = p.category ?? 'Unknown';
  return scope === 'catchain' ? `${cat}|${p.chains[0] ?? 'none'}` : cat;
}

function hhiFeature(p: SnapProtocol, mode: 'logn' | 'invn'): number {
  const n = Math.max(1, p.chains.length);
  return mode === 'logn' ? Math.log10(n) : 1 / n;
}

export function buildModel(
  spec: ModelSpec,
  train: CompPoint[],
  protos: Map<string, SnapProtocol>,
  asOf: string,
): BuiltModel {
  const xs = train.map((pt) => pt.x);
  const xBreak = median(xs);
  // Base curve: linear OLS, quadratic OLS, or piecewise OLS with the
  // break at the train comps' median log10(TVL).
  let base: (x: number) => number;
  let localSlope: (x: number) => number;
  let intercept = 0;
  let slope = 0;
  if (spec.curve === 'quad') {
    const c = olsMulti(train, (pt) => [1, pt.x, pt.x * pt.x]);
    const [a, b, cc] = [c[0] as number, c[1] as number, c[2] as number];
    intercept = a;
    slope = b;
    base = (x) => a + b * x + cc * x * x;
    localSlope = (x) => b + 2 * cc * x;
  } else if (spec.curve === 'piecewise') {
    const c = olsMulti(train, (pt) => [1, pt.x, Math.max(0, pt.x - xBreak)]);
    const [a, b, cc] = [c[0] as number, c[1] as number, c[2] as number];
    intercept = a;
    slope = b;
    base = (x) => a + b * x + cc * Math.max(0, x - xBreak);
    localSlope = (x) => b + (x > xBreak ? cc : 0);
  } else {
    // v5 §7.1: Huber replaces OLS only on the linear curve; the
    // quadratic/piecewise shapes keep OLS so one change is tested
    // at a time.
    const f = spec.robust === 'huber' ? huberOls(train) : ols(train);
    intercept = f.intercept;
    slope = f.slope;
    base = (x) => f.intercept + f.slope * x;
    localSlope = () => f.slope;
  }

  const growthLog = (p: SnapProtocol): number => {
    if (!spec.growth) return 0;
    const w = p.change_7d === null ? 0 : clamp(p.change_7d / 100, spec.growthLo / 100, spec.growthHi / 100);
    return Math.log10(clamp((1 + w) ** spec.growthExp, 0.7, 1.3));
  };
  const growthAdj = (p: SnapProtocol): number => {
    if (!spec.growth) return 0;
    return localSlope(Math.log10(Math.max(1, p.tvl_usd))) * growthLog(p);
  };
  const growthFactor = (p: SnapProtocol): number => {
    if (!spec.growth) return 1;
    const w = p.change_7d === null ? 0 : clamp(p.change_7d / 100, spec.growthLo / 100, spec.growthHi / 100);
    const g = clamp((1 + w) ** spec.growthExp, 0.7, 1.3);
    return clamp(g ** localSlope(Math.log10(Math.max(1, p.tvl_usd))), 0.7, 1.3);
  };

  const trainProtos = train.map((pt) => protos.get(pt.slug) as SnapProtocol);
  const rates = spec.season === 'hazard' ? bandRates(trainProtos, asOf) : null;
  const seasonAdj = (p: SnapProtocol): number => {
    const age = yearsBetween(p.listed_at, asOf);
    if (spec.season === 'none') return 0;
    if (spec.season === 'linear') {
      return Math.log10(age === null ? 0.9 : 0.8 + 0.2 * (Math.min(age, 3) / 3));
    }
    const vals = [...(rates as Map<string, number>).values()];
    const mn = Math.min(...vals);
    const mx = Math.max(...vals);
    const band = age === null ? 'unknown' : age < 1 ? '<1y' : age < 2 ? '1-2y' : age < 3 ? '2-3y' : '3y+';
    let rate: number;
    if (band === 'unknown') {
      let tok = 0;
      for (const q of trainProtos) if (q.gecko_id !== null && q.symbol !== null) tok += 1;
      rate = (tok + 1) / (trainProtos.length + 2);
    } else {
      rate = (rates as Map<string, number>).get(band) as number;
    }
    const pos = mx > mn ? clamp((rate - mn) / (mx - mn), 0, 1) : 0.5;
    return Math.log10(0.8 + 0.2 * pos);
  };
  const seasoning = (p: SnapProtocol): number => {
    if (spec.season === 'none') return 1;
    const age = yearsBetween(p.listed_at, asOf);
    if (spec.season === 'linear') return age === null ? 0.9 : 0.8 + 0.2 * (Math.min(age, 3) / 3);
    return 10 ** seasonAdj(p);
  };

  // Pooled offsets: mean residual of base+growth+season per group,
  // shrunk by n/(n+k) toward zero. v5 §7.3: with poolEB the shrinkage
  // k is LEARNED from the train set (method of moments: within-group
  // residual variance over between-group variance of the group means,
  // clamped to [1, 50]) instead of taken from a fixed grid.
  let offsets: Map<string, number> | null = null;
  let poolKEffective: number | null = null;
  if (spec.poolK !== null || spec.poolEB) {
    const byGroup = new Map<string, number[]>();
    for (const pt of train) {
      const p = protos.get(pt.slug) as SnapProtocol;
      const r = pt.y - (base(pt.x) + growthAdj(p) + seasonAdj(p));
      const key = poolKey(p, spec.poolScope);
      const list = byGroup.get(key) ?? [];
      list.push(r);
      byGroup.set(key, list);
    }
    let k = spec.poolK as number;
    if (spec.poolEB) {
      const means: number[] = [];
      let within = 0;
      let groups = 0;
      for (const list of byGroup.values()) {
        if (list.length < 2) continue;
        const m = list.reduce((a, b) => a + b, 0) / list.length;
        means.push(m);
        within += list.reduce((a, r) => a + (r - m) * (r - m), 0) / (list.length - 1);
        groups += 1;
      }
      const gm = means.length === 0 ? 0 : means.reduce((a, b) => a + b, 0) / means.length;
      const between = means.length < 2 ? 0 : means.reduce((a, m) => a + (m - gm) * (m - gm), 0) / (means.length - 1);
      k = between < 1e-12 ? 50 : clamp((within / Math.max(1, groups)) / between, 1, 50);
      poolKEffective = Math.round(k * 100) / 100;
    }
    offsets = new Map<string, number>();
    for (const [key, list] of byGroup) {
      // poolMinN: groups smaller than this get no offset at all (the
      // v2 record's raw category intercepts used min 10 comps).
      if (list.length < spec.poolMinN) continue;
      const mean = list.reduce((a, b) => a + b, 0) / list.length;
      offsets.set(key, mean * (list.length / (list.length + k)));
    }
  }

  // Chain-concentration term: regress the remaining residual on the
  // centred HHI feature, on the train set only.
  let hhiCoef = 0;
  let hhiMean = 0;
  if (spec.hhi !== 'none') {
    const feats = train.map((pt) => {
      const p = protos.get(pt.slug) as SnapProtocol;
      const r = pt.y - (base(pt.x) + growthAdj(p) + seasonAdj(p) + (offsets?.get(poolKey(p, spec.poolScope)) ?? 0));
      return { h: hhiFeature(p, spec.hhi as 'logn' | 'invn'), r };
    });
    hhiMean = feats.reduce((s, f) => s + f.h, 0) / Math.max(1, feats.length);
    let num = 0;
    let den = 0;
    for (const f of feats) {
      num += (f.h - hhiMean) * f.r;
      den += (f.h - hhiMean) * (f.h - hhiMean);
    }
    hhiCoef = den === 0 ? 0 : num / den;
  }

  // v5 §7.2: TVL x growth interaction — does growth change the
  // slope? A centred feature, fitted on the train residuals like
  // the HHI term: one more residual regression, not a refit.
  let interCoef = 0;
  let interXMean = 0;
  if (spec.inter) {
    interXMean = train.reduce((s, pt) => s + pt.x, 0) / Math.max(1, train.length);
    let num = 0;
    let den = 0;
    for (const pt of train) {
      const p = protos.get(pt.slug) as SnapProtocol;
      const f = (pt.x - interXMean) * growthLog(p);
      const r = pt.y - (base(pt.x) + growthAdj(p) + seasonAdj(p)
        + (offsets?.get(poolKey(p, spec.poolScope)) ?? 0)
        + (spec.hhi !== 'none' ? hhiCoef * (hhiFeature(p, spec.hhi as 'logn' | 'invn') - hhiMean) : 0));
      num += f * r;
      den += f * f;
    }
    interCoef = den === 0 ? 0 : num / den;
  }

  const predict = (p: SnapProtocol): number => {
    const x = Math.log10(Math.max(1, p.tvl_usd));
    let v = base(x) + growthAdj(p) + seasonAdj(p);
    if (offsets !== null) v += offsets.get(poolKey(p, spec.poolScope)) ?? 0;
    if (spec.hhi !== 'none') v += hhiCoef * (hhiFeature(p, spec.hhi as 'logn' | 'invn') - hhiMean);
    if (spec.inter) v += interCoef * (x - interXMean) * growthLog(p);
    return v;
  };

  return {
    predict,
    curveValue: (tvl: number) => Math.max(1, 10 ** base(Math.log10(Math.max(1, tvl)))),
    growthFactor,
    seasoning,
    intercept,
    slope,
    describe: () => {
      const parts = [`${spec.curve} curve${spec.robust === 'huber' ? ' (Huber robust)' : ''}`];
      parts.push(spec.growth ? `growth^${spec.growthExp} [${spec.growthLo}%, ${spec.growthHi}%]` : 'no growth term');
      parts.push(`${spec.season} seasoning`);
      if (spec.poolK !== null || spec.poolEB) parts.push(`pooled ${spec.poolScope} offsets (k=${spec.poolEB ? `EB ${poolKEffective}` : spec.poolK}${spec.poolMinN > 0 ? `, min n=${spec.poolMinN}` : ''})`);
      if (spec.hhi !== 'none') parts.push(`HHI term (${spec.hhi}, coef ${hhiCoef.toFixed(3)})`);
      if (spec.inter) parts.push(`TVL x growth interaction (coef ${interCoef.toFixed(3)})`);
      return parts.join(' + ');
    },
  };
}

/** Log-space weighted average of built models. Weights are fixed a
 *  priori by the caller — never fitted to the held-out results. */
export function ensemblePredict(models: BuiltModel[], weights: number[]): (p: SnapProtocol) => number {
  return (p: SnapProtocol): number => {
    let v = 0;
    let w = 0;
    for (let i = 0; i < models.length; i += 1) {
      const wi = weights[i] as number;
      v += wi * (models[i] as BuiltModel).predict(p);
      w += wi;
    }
    return v / Math.max(1e-9, w);
  };
}
