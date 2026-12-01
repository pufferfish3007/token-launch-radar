// Token Launch Radar v5 — hypothesis builders. Each function takes a
// training set and returns a predictor, so lib/validate.ts can judge
// it on both held-out tests exactly like the v3/v4 candidates. Nothing
// here ships anything: the gate in lib/radar.ts decides, and
// docs/VALIDATION.md records every win and every loss.
//
// The v5 families (§7 of the megaprompt):
//   §7.1 Huber robust curve — via ModelSpec robust:'huber' in fit.ts
//   §7.2 TVL x growth interaction — via ModelSpec inter:true
//   §7.3 empirical-Bayes pooled offsets — via ModelSpec poolEB:true
//   §7.4 category median mcap/TVL ratio — ratioBuild below
//   §7.5 two age regimes — ageRegimeBuild below
//   §7.6 logistic launch odds — fitLogistic below
//   §7.7 median-bias calibration — calibratedBuild below
//   §7.8 richer gas sensitivity — in lib/board.ts, not a predictor

import type { SnapProtocol } from './types.ts';
import type { CompPoint } from './comps.ts';
import { buildModel, V3_SPEC, type ModelSpec } from './fit.ts';
import { hasToken } from './snapshot.ts';
import { clamp, median } from './util.ts';
import { ageBand, yearsBetween } from './util.ts';
import { clipOdds, globalRateOf, oddsPredict } from './odds.ts';
import { oddsFoldFit, oddsTimeSplitFit, type OddsScore } from './odds-eval.ts';

// ---- §7.4: category median mcap/TVL ratio -------------------------
// Predict FDV = TVL x the category's median mcap/TVL among comps,
// shrunk toward the global median ratio by (n*r_cat + 5*r_global)/(n+5)
// with the 5 fixed a priori. A different pricing basis from the
// log-log line: it prices the ratio, not the level.

export function ratioBuild(train: CompPoint[], protos: Map<string, SnapProtocol>): (p: SnapProtocol) => number {
  const ratios = train.map((pt) => {
    const q = protos.get(pt.slug) as SnapProtocol;
    return (q.mcap_usd as number) / q.tvl_usd;
  });
  const rGlobal = median(ratios);
  const byCat = new Map<string, number[]>();
  for (const pt of train) {
    const q = protos.get(pt.slug) as SnapProtocol;
    const list = byCat.get(q.category ?? 'Unknown') ?? [];
    list.push((q.mcap_usd as number) / q.tvl_usd);
    byCat.set(q.category ?? 'Unknown', list);
  }
  return (p: SnapProtocol): number => {
    const list = byCat.get(p.category ?? 'Unknown') ?? [];
    const rCat = list.length === 0 ? rGlobal : median(list);
    const r = (list.length * rCat + 5 * rGlobal) / (list.length + 5);
    return Math.log10(Math.max(1, p.tvl_usd * r));
  };
}

// ---- §7.5: two age regimes ----------------------------------------
// Fit the full v3 model separately on comps younger than `cutYears`
// and on comps `cutYears` or older (age at the snapshot date), and
// predict each protocol with its own regime's model. A regime with
// fewer than `minN` training comps falls back to the global model, so
// the builder never fits on a handful of points. Defaults (2y, 15)
// are the pre-registered v5 values; the v6 sensitivity analysis
// varies cutYears, never minN.
// NOTE, pre-registered: in the time split the training set holds only
// pre-2024 comps (all older than ~2.9y at the snapshot date), so the
// young regime is empty there and the candidate ties the time test by
// construction. That is a loss under the gate, stated here before
// any number was seen.

export function ageRegimeBuild(train: CompPoint[], protos: Map<string, SnapProtocol>, asOf: string, spec: ModelSpec = V3_SPEC, cutYears = 2, minN = 15): (p: SnapProtocol) => number {
  const young = train.filter((pt) => {
    const q = protos.get(pt.slug) as SnapProtocol;
    const age = yearsBetween(q.listed_at, asOf);
    return age !== null && age < cutYears;
  });
  const old = train.filter((pt) => {
    const q = protos.get(pt.slug) as SnapProtocol;
    const age = yearsBetween(q.listed_at, asOf);
    return age === null || age >= cutYears;
  });
  const global = buildModel(spec, train, protos, asOf);
  const mYoung = young.length >= minN ? buildModel(spec, young, protos, asOf) : null;
  const mOld = old.length >= minN ? buildModel(spec, old, protos, asOf) : null;
  return (p: SnapProtocol): number => {
    const age = yearsBetween(p.listed_at, asOf);
    if (age !== null && age < cutYears && mYoung !== null) return mYoung.predict(p);
    if ((age === null || age >= cutYears) && mOld !== null) return mOld.predict(p);
    return global.predict(p);
  };
}

// ---- §7.5b: two LISTING-ERA regimes (added after the v5 run) -----
// Why a second regime split: the age-regime candidate wins the fold
// big (x2.69) but its time test is degenerate by construction — the
// pre-2024 training set holds only old comps, so the young regime is
// empty there and the candidate ties the time test exactly. Age at the
// snapshot date is structurally untestable on any older-to-newer
// split, because a young regime can only be trained from recently
// listed comps, which are exactly the test set. The closest TESTABLE
// variant is listing era: comps listed before 2022 (pre-bear-market)
// vs 2022 and later. Both eras have training comps in the time
// split, so the time test can distinguish. The 2022 boundary is
// fixed a priori (the 2022 bear market) and is NOT re-tried at other
// years if it loses. Comps with an unknown listing date fit in
// neither regime and use the global model.

export function eraRegimeBuild(train: CompPoint[], protos: Map<string, SnapProtocol>, asOf: string): (p: SnapProtocol) => number {
  const listedOf = (pt: CompPoint): string | null => protos.get(pt.slug)?.listed_at ?? null;
  const pre = train.filter((pt) => { const l = listedOf(pt); return l !== null && l < '2022-01-01'; });
  const post = train.filter((pt) => { const l = listedOf(pt); return l !== null && l >= '2022-01-01'; });
  const global = buildModel(V3_SPEC, train, protos, asOf);
  const mPre = pre.length >= 15 ? buildModel(V3_SPEC, pre, protos, asOf) : null;
  const mPost = post.length >= 15 ? buildModel(V3_SPEC, post, protos, asOf) : null;
  return (p: SnapProtocol): number => {
    if (p.listed_at !== null && p.listed_at < '2022-01-01' && mPre !== null) return mPre.predict(p);
    if (p.listed_at !== null && p.listed_at >= '2022-01-01' && mPost !== null) return mPost.predict(p);
    return global.predict(p);
  };
}

// ---- §7.7: median-bias calibration --------------------------------
// The OLS fit centres the MEAN residual at zero, but the median
// residual can sit elsewhere — and the gate scores the MEDIAN miss.
// Shift every prediction by the training comps' median residual.
// One constant, fitted on the training set only.

export function calibratedBuild(train: CompPoint[], protos: Map<string, SnapProtocol>, asOf: string): (p: SnapProtocol) => number {
  const m = buildModel(V3_SPEC, train, protos, asOf);
  const res = train.map((pt) => pt.y - m.predict(protos.get(pt.slug) as SnapProtocol));
  const shift = median(res);
  return (p: SnapProtocol): number => m.predict(p) + shift;
}

// ---- §7.6: logistic launch odds -----------------------------------
// A logistic regression on [age-band indicators + standardised
// log10(TVL) + standardised 7-day change + chain count], fitted by
// 500 fixed steps of gradient descent with L2 penalty lambda=1 —
// constants fixed a priori, never tuned to the test results.
// Features are standardised on the TRAINING set only; the band
// indicators are not standardised. Deterministic: fixed iteration
// count, fixed step size, no randomness.

export interface LogisticOpts {
  tvl: boolean;
  growth: boolean;
  chains: boolean;
}

function sigmoid(x: number): number {
  const c = Math.max(-30, Math.min(30, x));
  return 1 / (1 + Math.exp(-c));
}

export function fitLogistic(train: SnapProtocol[], asOf: string, opts: LogisticOpts): (p: SnapProtocol) => number {
  const bands = ['<1y', '1-2y', '2-3y', '3y+', 'unknown'];
  const logTvl = train.map((p) => Math.log10(Math.max(1, p.tvl_usd)));
  const meanT = logTvl.reduce((a, b) => a + b, 0) / Math.max(1, logTvl.length);
  const sdT = Math.sqrt(logTvl.reduce((a, x) => a + (x - meanT) * (x - meanT), 0) / Math.max(1, logTvl.length)) || 1;
  const chg = train.map((p) => clamp(p.change_7d ?? 0, -50, 100));
  const meanC = chg.reduce((a, b) => a + b, 0) / Math.max(1, chg.length);
  const sdC = Math.sqrt(chg.reduce((a, x) => a + (x - meanC) * (x - meanC), 0) / Math.max(1, chg.length)) || 1;
  const feats = (p: SnapProtocol): number[] => {
    const band = ageBand(yearsBetween(p.listed_at, asOf));
    const out: number[] = bands.map((b) => (b === band ? 1 : 0));
    if (opts.tvl) out.push((Math.log10(Math.max(1, p.tvl_usd)) - meanT) / sdT);
    if (opts.growth) out.push((clamp(p.change_7d ?? 0, -50, 100) - meanC) / sdC);
    if (opts.chains) out.push((p.chains.length - 1) / 2);
    return out;
  };
  const k = 5 + (opts.tvl ? 1 : 0) + (opts.growth ? 1 : 0) + (opts.chains ? 1 : 0);
  const w = new Array<number>(k).fill(0);
  const rows = train.map((p) => ({ f: feats(p), y: hasToken(p) ? 1 : 0 }));
  const lr = 0.5;
  const lambda = 1;
  for (let it = 0; it < 500; it += 1) {
    const grad = new Array<number>(k).fill(0);
    for (const row of rows) {
      let z = 0;
      for (let j = 0; j < k; j += 1) z += (w[j] as number) * (row.f[j] as number);
      const err = sigmoid(z) - row.y;
      for (let j = 0; j < k; j += 1) grad[j] = (grad[j] as number) + err * (row.f[j] as number);
    }
    for (let j = 0; j < k; j += 1) {
      grad[j] = (grad[j] as number) / Math.max(1, rows.length) + (lambda * (w[j] as number)) / Math.max(1, rows.length);
      w[j] = (w[j] as number) - lr * (grad[j] as number);
    }
  }
  return (p: SnapProtocol): number => {
    const f = feats(p);
    let z = 0;
    for (let j = 0; j < k; j += 1) z += (w[j] as number) * (f[j] as number);
    return clipOdds(sigmoid(z));
  };
}

export function evalLogistic(opts: LogisticOpts, all: SnapProtocol[], asOf: string): OddsScore & { brier_time: number; logloss_time: number } {
  const fit = (train: SnapProtocol[], a: string): ((p: SnapProtocol) => number) => fitLogistic(train, a, opts);
  const f = oddsFoldFit(fit, all, asOf);
  const t = oddsTimeSplitFit(fit, all, asOf);
  return { brier: f.brier, logloss: f.logloss, brier_time: t.brier, logloss_time: t.logloss };
}

// ---- §7.6b: logistic odds with the v3 band fallback (added after
// the v5 run) --------------------------------------------------------
// Why: the plain logistic wins the fold on Brier and log-loss but
// collapses on the time split (Brier 0.21-0.24 vs 0.131). The cause
// is structural, not a bad fit: the time-split training set holds
// only pre-2024 protocols, so the young age bands never fire in
// training, their weights decay to zero under L2, and every young
// test protocol gets odds 0.50. The v3 odds avoid this with a stated
// convention — a band with fewer than 3 training protocols falls back
// to the full-snapshot global rate (the same small leak for every
// candidate, documented in lib/odds.ts). This variant applies exactly
// that convention: logistic where the band has data, the age075
// prediction where it does not. One variant, tested once.

export function evalLogisticFallback(opts: LogisticOpts, all: SnapProtocol[], asOf: string): OddsScore & { brier_time: number; logloss_time: number } {
  const full = globalRateOf(all);
  const fit = (train: SnapProtocol[], a: string): ((p: SnapProtocol) => number) => {
    const log = fitLogistic(train, a, opts);
    return (p: SnapProtocol): number => {
      const band = ageBand(yearsBetween(p.listed_at, a));
      let n = 0;
      for (const q of train) if (ageBand(yearsBetween(q.listed_at, a)) === band) n += 1;
      if (n < 3) return oddsPredict('age075', train, p, a, full);
      return log(p);
    };
  };
  const f = oddsFoldFit(fit, all, asOf);
  const t = oddsTimeSplitFit(fit, all, asOf);
  return { brier: f.brier, logloss: f.logloss, brier_time: t.brier, logloss_time: t.logloss };
}
