// Launch odds: the probability a protocol has launched a token, given
// it has survived this long without one. Candidates are judged on Brier
// score AND log-loss, on both the 5-fold and the time split, against
// the v3 odds (age-band, 75% band weight). A candidate replaces them
// only if it beats them on ALL FOUR numbers.
//
// The age curve RISES with age — the dashboard shows the curve as
// measured, with the survivorship caveat. No launch date is predicted.

import type { SnapProtocol } from './types.ts';
import { ageBand, yearsBetween } from './util.ts';
import { hasToken } from './snapshot.ts';
import { oddsFoldFit, oddsTimeSplitFit, scoreOddsFn, type OddsScore } from './odds-eval.ts';

export function clipOdds(o: number): number {
  return Math.min(0.95, Math.max(0.05, o));
}

/** Age-band token rates with Laplace smoothing, from a training set:
 *  the hazard of having launched, given survival to that age. */
export function bandRates(train: SnapProtocol[], asOf: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const band of ['<1y', '1-2y', '2-3y', '3y+']) {
    let tok = 0;
    let n = 0;
    for (const q of train) {
      if (ageBand(yearsBetween(q.listed_at, asOf)) !== band) continue;
      n += 1;
      if (hasToken(q)) tok += 1;
    }
    m.set(band, (tok + 1) / (n + 2));
  }
  return m;
}

export function globalRateOf(train: SnapProtocol[]): number {
  let tok = 0;
  for (const q of train) if (hasToken(q)) tok += 1;
  return (tok + 2) / (train.length + 4);
}

// NOTE (v3 convention, kept exactly): the fallback when a band has
// fewer than 3 training protocols is the FULL-SNAPSHOT global rate,
// not the training set's rate. In the time split the training set
// holds only pre-2024 protocols (age 2-3y and 3y+), so a young test
// protocol's band is empty in train and falls back. Using the train
// rate there would price every young protocol at the old cohort's
// ~35% token rate and wreck the time-split Brier (0.156 instead of
// 0.131). The full-snapshot rate leaks a little into the test — the
// same leak for every candidate, so comparisons stay fair — and it is
// what v3's published numbers use, so it is kept, and stated here.

// ---- Prepared odds (v5 §4): one pass, then lookups ----------------
// The old oddsPredict rescanned the training set — with a Date parse
// per protocol — for EVERY test row, three or four times over. That
// made selectOdds the build's slowest step (2.7s) for no reason:
// every rate below depends only on the training set. prepareOdds
// counts each rate ONCE per training set; oddsPredictPrepared is
// then pure lookup. The numbers are identical to the old per-row
// scans (same Laplace smoothing, same n<3 fallback, same
// shrinkage); only the work moved. oddsPredict keeps the old
// signature for the tests and the experiments and just prepares
// first — it is the slow path, used on tiny inputs.

interface RateCount { n: number; tok: number }

export interface PreparedOdds {
  gTrain: number;
  full: number;
  band: Map<string, RateCount>;
  cat: Map<string, RateCount>;
  catBand: Map<string, RateCount>;
  groupBand: Map<string, RateCount>;
}

export function prepareOdds(train: SnapProtocol[], asOf: string, globalFull?: number): PreparedOdds {
  const gTrain = globalRateOf(train);
  const full = globalFull ?? gTrain;
  const band = new Map<string, RateCount>();
  const cat = new Map<string, RateCount>();
  const catBand = new Map<string, RateCount>();
  const groupBand = new Map<string, RateCount>();
  const bump = (m: Map<string, RateCount>, k: string, tok: boolean): void => {
    const e = m.get(k) ?? { n: 0, tok: 0 };
    e.n += 1;
    if (tok) e.tok += 1;
    m.set(k, e);
  };
  for (const q of train) {
    const b = ageBand(yearsBetween(q.listed_at, asOf));
    const t = hasToken(q);
    bump(band, b, t);
    const c = q.category ?? 'Unknown';
    bump(cat, c, t);
    bump(catBand, `${c}|${b}`, t);
    bump(groupBand, `sm|${q.chains.length <= 1 ? 'single' : 'multi'}|${b}`, t);
    bump(groupBand, `eth|${(q.chains[0] ?? '') === 'Ethereum' ? 'eth' : 'other'}|${b}`, t);
  }
  return { gTrain, full, band, cat, catBand, groupBand };
}

export function oddsPredictPrepared(model: OddsModel, ctx: PreparedOdds, p: SnapProtocol, asOf: string): number {
  const b = ageBand(yearsBetween(p.listed_at, asOf));
  const be = ctx.band.get(b);
  const ageRate = be !== undefined && be.n >= 3 ? (be.tok + 1) / (be.n + 2) : ctx.full;
  const gTrain = ctx.gTrain;
  if (model === 'global') return gTrain;
  if (model === 'age05') return clipOdds(0.5 * ageRate + 0.5 * gTrain);
  if (model === 'age025') return clipOdds(0.25 * ageRate + 0.75 * gTrain);
  if (model === 'age075') return clipOdds(0.75 * ageRate + 0.25 * gTrain);
  if (model === 'ageSample') {
    const n = be?.n ?? 0;
    const w = n / (n + 10);
    return clipOdds(w * ageRate + (1 - w) * gTrain);
  }
  if (model === 'cat') {
    const ce = ctx.cat.get(p.category ?? 'Unknown');
    if (ce === undefined || ce.n < 3) return ctx.full;
    return clipOdds((ce.tok + 1) / (ce.n + 2));
  }
  if (model === 'catxage') {
    const ce = ctx.catBand.get(`${p.category ?? 'Unknown'}|${b}`);
    if (ce === undefined || ce.n < 3) return ctx.full;
    return clipOdds((ce.tok + 1) / (ce.n + 2));
  }
  // age075chain / age075top: the age-band odds, adjusted by the token
  // rate of the protocol's chain group within the same band, shrunk
  // toward the age-band odds by n/(n+10). No signal in the group,
  // no adjustment.
  const base = clipOdds(0.75 * ageRate + 0.25 * gTrain);
  const kind = model === 'age075chain' ? 'sm' : 'eth';
  const group = model === 'age075chain'
    ? (p.chains.length <= 1 ? 'single' : 'multi')
    : ((p.chains[0] ?? '') === 'Ethereum' ? 'eth' : 'other');
  const ge = ctx.groupBand.get(`${kind}|${group}|${b}`);
  const n = ge?.n ?? 0;
  const bandN = be?.n ?? 0;
  if (n < 3 || bandN < 3 || be === undefined || ge === undefined) return base;
  const groupRate = (ge.tok + 1) / (n + 2);
  const bandRate = (be.tok + 1) / (bandN + 2);
  const w = n / (n + 10);
  return clipOdds(base + w * (groupRate - bandRate));
}

export type OddsModel =
  | 'global' | 'age05' | 'age025' | 'age075' | 'ageSample' | 'cat' | 'catxage'
  | 'age075chain' | 'age075top';

export function oddsPredict(model: OddsModel, train: SnapProtocol[], p: SnapProtocol, asOf: string, globalFull?: number): number {
  return oddsPredictPrepared(model, prepareOdds(train, asOf, globalFull), p, asOf);
}

export type { OddsScore } from './odds-eval.ts';

export function scoreOdds(model: OddsModel, train: SnapProtocol[], test: SnapProtocol[], asOf: string, globalFull?: number): OddsScore {
  const ctx = prepareOdds(train, asOf, globalFull);
  return scoreOddsFn((_, p, a) => oddsPredictPrepared(model, ctx, p, a), train, test, asOf);
}

export function oddsFold(model: OddsModel, all: SnapProtocol[], asOf: string): OddsScore {
  const full = globalRateOf(all);
  return oddsFoldFit((train, a) => {
    const ctx = prepareOdds(train, a, full);
    return (p) => oddsPredictPrepared(model, ctx, p, a);
  }, all, asOf);
}

export function oddsTimeSplit(model: OddsModel, all: SnapProtocol[], asOf: string): OddsScore {
  const full = globalRateOf(all);
  return oddsTimeSplitFit((train, a) => {
    const ctx = prepareOdds(train, a, full);
    return (p) => oddsPredictPrepared(model, ctx, p, a);
  }, all, asOf);
}

// ---- Selection: evaluate every odds model on both held-out tests
// (5-fold and time-split, Brier AND log-loss) and ship the best
// model that beats the v3 odds (age075) on ALL FOUR numbers. If
// nothing beats it, age075 ships unchanged. Returns the shipped
// model, its description, the test table for the report, a function
// that prices a protocol of a given age, and the cohort curve.
export interface OddsSelection {
  shipped: OddsModel;
  mode: string;
  tests: OddsTest[];
  forAge: (age: number | null) => number;
  curve: OddsCurvePoint[];
}

export function selectOdds(protocols: SnapProtocol[], asOf: string, globalFull: number): OddsSelection {
  const oddsModels: { model: OddsModel; label: string }[] = [
    { model: 'global', label: 'global rate (baseline — shrinkage target, not the odds model)' },
    { model: 'age05', label: 'age-band odds, 50% band weight (v2)' },
    { model: 'age025', label: 'age-band odds, 25% band weight (75% shrunk toward global)' },
    { model: 'age075', label: 'age-band odds, 75% band weight (25% shrunk toward global)' },
    { model: 'ageSample', label: 'age-band odds, sample-size shrinkage (n/(n+10))' },
    { model: 'cat', label: 'category odds' },
    { model: 'catxage', label: 'category x age odds (v1)' },
    { model: 'age075chain', label: 'age-band odds, 75% weight, single- vs multi-chain effect (v4)' },
    { model: 'age075top', label: 'age-band odds, 75% weight, Ethereum-first-chain effect (v4)' },
  ];
  const oddsScores = new Map<OddsModel, { brier: number; logloss: number; brier_time: number; logloss_time: number }>();
  for (const { model } of oddsModels) {
    const f = oddsFold(model, protocols, asOf);
    const t = oddsTimeSplit(model, protocols, asOf);
    oddsScores.set(model, { brier: f.brier, logloss: f.logloss, brier_time: t.brier, logloss_time: t.logloss });
  }
  const baseOdds = oddsScores.get('age075') as { brier: number; logloss: number; brier_time: number; logloss_time: number };
  const beatsOddsBase = (s: { brier: number; brier_time: number; logloss: number; logloss_time: number }): boolean =>
    s.brier < baseOdds.brier && s.brier_time < baseOdds.brier_time
    && s.logloss < baseOdds.logloss && s.logloss_time < baseOdds.logloss_time;
  let shipped: OddsModel = 'age075';
  let mode = 'age-band, 75% band weight (v3)';
  const winners = oddsModels
    .filter((m) => m.model !== 'age075' && beatsOddsBase(oddsScores.get(m.model) as { brier: number; brier_time: number; logloss: number; logloss_time: number }))
    .map((m) => ({ m, s: oddsScores.get(m.model) as { brier: number; brier_time: number; logloss: number; logloss_time: number } }));
  winners.sort((a, b) => (a.s.brier + a.s.brier_time + a.s.logloss + a.s.logloss_time) - (b.s.brier + b.s.brier_time + b.s.logloss + b.s.logloss_time));
  if (winners.length > 0) {
    shipped = (winners[0] as { m: { model: OddsModel } }).m.model;
    mode = (winners[0] as { m: { label: string } }).m.label;
  }
  const tests: OddsTest[] = oddsModels.map(({ model, label }) => {
    const s = oddsScores.get(model) as { brier: number; brier_time: number; logloss: number; logloss_time: number };
    return {
      model: label,
      brier_fold: s.brier, brier_time: s.brier_time,
      logloss_fold: s.logloss, logloss_time: s.logloss_time,
      decision: model === shipped ? 'keep' : model === 'global' ? 'keep' : 'drop',
    };
  });
  const forAge = (age: number | null): number => {
    const listed = age === null ? null : (() => {
      const days = Math.round(age * 365.25);
      const d = new Date(Date.parse(`${asOf}T00:00:00Z`) - days * 86400000);
      return d.toISOString().slice(0, 10);
    })();
    const standIn: SnapProtocol = {
      slug: '', name: '', category: null, chains: [], tvl_usd: 1,
      change_7d: null, mcap_usd: null, listed_at: listed, gecko_id: null, symbol: null,
    };
    return Math.min(0.85, Math.max(0.05, oddsPredict(shipped, protocols, standIn, asOf, globalFull)));
  };
  const curve: OddsCurvePoint[] = ['<1y', '1-2y', '2-3y', '3y+', 'unknown'].map((band) => {
    let tok = 0;
    let n = 0;
    for (const p of protocols) {
      if (ageBand(yearsBetween(p.listed_at, asOf)) !== band) continue;
      n += 1;
      if (hasToken(p)) tok += 1;
    }
    return { band, rate: n === 0 ? globalFull : Math.round(((tok + 1) / (n + 2)) * 1000) / 1000, tok, n };
  });
  return { shipped, mode, tests, forAge, curve };
}
