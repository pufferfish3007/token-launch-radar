// Token Launch Radar v5 — candidate evaluation and the shipping gate: the one
// place that decides what model ships, and the decision is the tests', not the
// author's. Every candidate (v3, v4, v5) is judged on BOTH held-out tests
// (5-fold and older-to-newer time split) and ships only by winning BOTH beyond
// a x0.01 tie band; one win is a loss, a tie is a loss. Screening skips the
// leave-one-out loop (see lib/validate.ts): LOO is only reported for the
// shipped model, so skipping it changes no reported number. v5 adds nine value
// candidates (§7.1-7.5, §7.7 + follow-ups); the logistic odds (§7.6) are
// evaluated in lib/candidates.ts and reported in lib/radar.ts. Ship priority,
// pre-registered: winning v5 combined spec, best winning v5 standalone
// builder, then the v4 path (combined, ens3, ensemble, pooled, v3). If nothing
// wins, the v3 model ships unchanged — as in v3, v4 and v5.

import type { CandidateTest, SnapProtocol } from './types.ts';
import type { CompPoint } from './comps.ts';
import { buildModel, ensemblePredict, V3_SPEC, type BuiltModel, type ModelSpec } from './fit.ts';
import { ols } from './regress.ts';
import { beatsBase, evalModel, noisePredict, permutedPredict, type EvalResult } from './validate.ts';
import { ratioBuild, ageRegimeBuild, eraRegimeBuild, calibratedBuild } from './candidates.ts';
import { buildV5Candidates, type EvalBundle, type WinFlags } from './report.ts';

export interface ShippedModel {
  predict: (p: SnapProtocol) => number;
  factors: BuiltModel;
  desc: string;
  spec: ModelSpec;
  growthMode: 'clamped' | 'winsorized';
  seasoningMode: 'linear' | 'hazard';
  ensembleWeight: number | null;
  pooledK: number | null;
  evShip: EvalResult;
  evCombined: EvalResult | null;
  bundle: EvalBundle;
  flags: WinFlags;
  v5Candidates: CandidateTest[];
}

/** The winsorization bounds for a training set: its comps' 7-day
 *  changes at the 5th/95th percentiles. Exported for the validation
 *  record in lib/radar.ts. */
export function winsorBounds(train: CompPoint[], protos: Map<string, SnapProtocol>): [number, number] {
  const ch = train.map((pt) => protos.get(pt.slug)?.change_7d ?? null).filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (ch.length < 10) return [-20, 20];
  return [ch[Math.floor(0.05 * (ch.length - 1))] as number, ch[Math.floor(0.95 * (ch.length - 1))] as number];
}

export function evaluateShippedModel(
  protos: Map<string, SnapProtocol>,
  comps: CompPoint[],
  asOf: string,
): ShippedModel {
  // ---- Candidate builders: each takes training points and returns a
  // predictor of log10(FDV). Everything a builder fits comes from the
  // training set only.
  const specBuild = (spec: ModelSpec) => (train: CompPoint[]) => {
    const m = buildModel(spec, train, protos, asOf);
    return (p: SnapProtocol) => m.predict(p);
  };
  const winsorBoundsLocal = (train: CompPoint[]): [number, number] => winsorBounds(train, protos);
  const winsorBuild = (train: CompPoint[]) => {
    const [lo, hi] = winsorBoundsLocal(train);
    const m = buildModel({ ...V3_SPEC, growthLo: lo, growthHi: hi }, train, protos, asOf);
    return (p: SnapProtocol) => m.predict(p);
  };
  const curveOnlyBuild = (train: CompPoint[]) => {
    const f = ols(train);
    return (p: SnapProtocol) => f.intercept + f.slope * Math.log10(Math.max(1, p.tvl_usd));
  };

  // ---- Value-model evaluations (v3 candidates re-run + v4 §5).
  // evFull is the baseline AND the shipped-model evaluation when the
  // v3 model ships, so it is the one screening evaluation that keeps
  // its leave-one-out loop; every other candidate skips LOO.
  const evCurve = evalModel(curveOnlyBuild, comps, protos, true);
  const evFull = evalModel(specBuild(V3_SPEC), comps, protos);
  const evGrowth = evalModel(specBuild({ ...V3_SPEC, season: 'none' }), comps, protos, true);
  const evSeason = evalModel(specBuild({ ...V3_SPEC, growth: false }), comps, protos, true);
  const evNoise = evalModel((train) => noisePredict(ols(train)), comps, protos, true);
  const evPerm = evalModel((train) => permutedPredict(train), comps, protos, true);
  const evCatFixed = evalModel(specBuild({ ...V3_SPEC, poolK: 0, poolScope: 'category', poolMinN: 10 }), comps, protos, true);
  const evPool = [5, 10, 20].map((k) => ({ k, ev: evalModel(specBuild({ ...V3_SPEC, poolK: k, poolScope: 'category' }), comps, protos, true) }));
  const evCatchain = [5, 10, 20].map((k) => ({ k, ev: evalModel(specBuild({ ...V3_SPEC, poolK: k, poolScope: 'catchain' }), comps, protos, true) }));
  const evEnsemble = evalModel((train) => {
    const m1 = buildModel(V3_SPEC, train, protos, asOf);
    const m2 = buildModel({ ...V3_SPEC, poolK: 10, poolScope: 'category' }, train, protos, asOf);
    return ensemblePredict([m1, m2], [0.5, 0.5]);
  }, comps, protos, true);
  const evWinsor = evalModel(winsorBuild, comps, protos, true);
  const evHazard = evalModel(specBuild({ ...V3_SPEC, season: 'hazard' }), comps, protos, true);
  const evQuad = evalModel(specBuild({ ...V3_SPEC, curve: 'quad' }), comps, protos, true);
  const evPiece = evalModel(specBuild({ ...V3_SPEC, curve: 'piecewise' }), comps, protos, true);
  const evHhiLogn = evalModel(specBuild({ ...V3_SPEC, hhi: 'logn' }), comps, protos, true);
  const evHhiInvn = evalModel(specBuild({ ...V3_SPEC, hhi: 'invn' }), comps, protos, true);
  const evExp = [1, 1.5, 2.5, 3].map((exp) => ({ exp, ev: evalModel(specBuild({ ...V3_SPEC, growthExp: exp }), comps, protos, true) }));
  const evEns3 = evalModel((train) => {
    const m1 = buildModel(V3_SPEC, train, protos, asOf);
    const m2 = buildModel({ ...V3_SPEC, poolK: 10, poolScope: 'category' }, train, protos, asOf);
    const m3 = buildModel({ ...V3_SPEC, curve: 'piecewise' }, train, protos, asOf);
    return ensemblePredict([m1, m2, m3], [1 / 3, 1 / 3, 1 / 3]);
  }, comps, protos, true);

  // ---- v5 value candidates (§7.1-7.5, §7.7 + follow-ups). Same
  // gate, same baseline, LOO skipped while screening.
  const evHuber = evalModel(specBuild({ ...V3_SPEC, robust: 'huber' }), comps, protos, true);
  const evInter = evalModel(specBuild({ ...V3_SPEC, inter: true }), comps, protos, true);
  const evEB = evalModel(specBuild({ ...V3_SPEC, poolEB: true }), comps, protos, true);
  const evRatio = evalModel((train) => ratioBuild(train, protos), comps, protos, true);
  const evAgeRegime = evalModel((train) => ageRegimeBuild(train, protos, asOf), comps, protos, true);
  const evCalibrated = evalModel((train) => calibratedBuild(train, protos, asOf), comps, protos, true);
  const evEra = evalModel((train) => eraRegimeBuild(train, protos, asOf), comps, protos, true);
  const evHuberInter = evalModel(specBuild({ ...V3_SPEC, robust: 'huber', inter: true }), comps, protos, true);
  const evHuberAge = evalModel((train) => ageRegimeBuild(train, protos, asOf, { ...V3_SPEC, robust: 'huber' }), comps, protos, true);

  // ---- Gating: win BOTH tests beyond a x0.01 tie band, or drop.
  const wins = (ev: EvalResult): boolean => beatsBase(ev.foldMedian, ev.timeMedian, evFull.foldMedian, evFull.timeMedian);
  const bestOf = <T,>(cs: { ev: EvalResult }[]): T | null => {
    const w = cs.filter((c) => wins(c.ev));
    if (w.length === 0) return null;
    w.sort((a, b) => (a.ev.foldMedian + (a.ev.timeMedian ?? 9)) - (b.ev.foldMedian + (b.ev.timeMedian ?? 9)));
    return w[0] as T;
  };
  const poolWin = bestOf<{ k: number; ev: EvalResult }>(evPool);
  const catchainWin = bestOf<{ k: number; ev: EvalResult }>(evCatchain);
  const expWin = bestOf<{ exp: number; ev: EvalResult }>(evExp);
  const curveWin = wins(evQuad) && evQuad.foldMedian + (evQuad.timeMedian ?? 9) <= evPiece.foldMedian + (evPiece.timeMedian ?? 9) ? 'quad' as const
    : wins(evPiece) ? 'piecewise' as const : null;
  const hhiWin = wins(evHhiLogn) && evHhiLogn.foldMedian + (evHhiLogn.timeMedian ?? 9) <= evHhiInvn.foldMedian + (evHhiInvn.timeMedian ?? 9) ? 'logn' as const
    : wins(evHhiInvn) ? 'invn' as const : null;
  const ensembleWin = wins(evEnsemble);
  const winsorWin = wins(evWinsor);
  const hazardWin = wins(evHazard);
  const ens3Win = wins(evEns3);
  const poolBest = (() => {
    const cs: { k: number; scope: 'category' | 'catchain'; ev: EvalResult }[] = [];
    if (poolWin) cs.push({ k: poolWin.k, scope: 'category', ev: poolWin.ev });
    if (catchainWin) cs.push({ k: catchainWin.k, scope: 'catchain', ev: catchainWin.ev });
    if (cs.length === 0) return null;
    cs.sort((a, b) => (a.ev.foldMedian + (a.ev.timeMedian ?? 9)) - (b.ev.foldMedian + (b.ev.timeMedian ?? 9)));
    return cs[0] as { k: number; scope: 'category' | 'catchain'; ev: EvalResult };
  })();

  // ---- v5 gating: spec-flag winners combine into one spec and are tested as a whole; standalone builders ship on their own.
  const huberWin = wins(evHuber);
  const interWin = wins(evInter);
  const ebWin = wins(evEB);
  const huberInterWin = wins(evHuberInter);
  const v5Standalone: { name: string; desc: string; build: (train: CompPoint[]) => (p: SnapProtocol) => number; ev: EvalResult }[] = [
    { name: 'age regimes (<2y vs 2y+)', desc: 'v5 model: two age regimes, separate full models under and over 2 years', build: (train) => ageRegimeBuild(train, protos, asOf), ev: evAgeRegime },
    { name: 'category median ratio', desc: 'v5 model: category median mcap/TVL ratio, shrunk toward the global ratio', build: (train) => ratioBuild(train, protos), ev: evRatio },
    { name: 'median-bias calibration', desc: 'v5 model: v3 model shifted by the training comps\u2019 median residual', build: (train) => calibratedBuild(train, protos, asOf), ev: evCalibrated },
    { name: 'listing-era regimes (<2022 vs 2022+)', desc: 'v5 model: two listing-era regimes, separate full models before and after 2022', build: (train) => eraRegimeBuild(train, protos, asOf), ev: evEra },
    { name: 'Huber + age regimes', desc: 'v5 model: Huber robust curve inside the two age regimes', build: (train) => ageRegimeBuild(train, protos, asOf, { ...V3_SPEC, robust: 'huber' }), ev: evHuberAge },
  ];
  const v5StandaloneWin = bestOf<{ name: string; desc: string; build: (train: CompPoint[]) => (p: SnapProtocol) => number; ev: EvalResult }>(v5Standalone);
  const v5SpecBuild = (train: CompPoint[]) => {
    let spec: ModelSpec = { ...V3_SPEC };
    if (huberWin) spec = { ...spec, robust: 'huber' };
    if (interWin) spec = { ...spec, inter: true };
    if (ebWin) spec = { ...spec, poolEB: true };
    if (huberInterWin) spec = { ...spec, robust: 'huber', inter: true };
    const m = buildModel(spec, train, protos, asOf);
    return (p: SnapProtocol) => m.predict(p);
  };
  const anyV5SpecWin = huberWin || interWin || ebWin || huberInterWin;
  const evV5Combined = anyV5SpecWin ? evalModel(v5SpecBuild, comps, protos, true) : null;
  const v5CombinedWins = evV5Combined !== null && wins(evV5Combined);

  // ---- v4 combined model: the winning v4 candidates together,
  // tested as a whole against the base.
  const combinedBuild = (train: CompPoint[]) => {
    let spec: ModelSpec = { ...V3_SPEC };
    if (curveWin) spec = { ...spec, curve: curveWin };
    if (poolBest) spec = { ...spec, poolK: poolBest.k, poolScope: poolBest.scope };
    if (hhiWin) spec = { ...spec, hhi: hhiWin };
    if (expWin) spec = { ...spec, growthExp: expWin.exp };
    if (hazardWin) spec = { ...spec, season: 'hazard' };
    if (winsorWin) {
      const [lo, hi] = winsorBoundsLocal(train);
      spec = { ...spec, growthLo: lo, growthHi: hi };
    }
    const m = buildModel(spec, train, protos, asOf);
    return (p: SnapProtocol) => m.predict(p);
  };
  const anyWin = poolBest !== null || winsorWin || hazardWin || curveWin !== null || hhiWin !== null || expWin !== null;
  const evCombined = anyWin ? evalModel(combinedBuild, comps, protos, true) : null;
  const combinedWins = evCombined !== null && wins(evCombined);

  // ---- The shipped predictor, in priority order: v5 combined spec,
  // best v5 standalone builder, v4 combined, v4 ens3, v4 ensemble,
  // v4 pooled, v3. Factors fall back to the global model whenever
  // the shipped predictor is not a single spec (ensembles and
  // standalone builders) — the predictor only changes the price.
  let shippedPredict: (p: SnapProtocol) => number;
  let shippedFactors: BuiltModel;
  let shippedDesc = 'v3 model: global curve + clamped growth + linear seasoning (no v4 or v5 candidate won both held-out tests)';
  let shippedSpec: ModelSpec = { ...V3_SPEC };
  let growthMode: 'clamped' | 'winsorized' = 'clamped';
  let seasoningMode: 'linear' | 'hazard' = 'linear';
  let ensembleWeight: number | null = null;
  let pooledK: number | null = null;
  let v5ShipBuild: ((train: CompPoint[]) => (p: SnapProtocol) => number) | null = null;
  if (v5CombinedWins && evV5Combined !== null) {
    shippedSpec = { ...V3_SPEC };
    if (huberWin) shippedSpec = { ...shippedSpec, robust: 'huber' };
    if (interWin) shippedSpec = { ...shippedSpec, inter: true };
    if (ebWin) shippedSpec = { ...shippedSpec, poolEB: true };
    if (huberInterWin) shippedSpec = { ...shippedSpec, robust: 'huber', inter: true };
    shippedFactors = buildModel(shippedSpec, comps, protos, asOf);
    shippedPredict = (p) => shippedFactors.predict(p);
    shippedDesc = 'v5 model: ' + shippedFactors.describe();
    v5ShipBuild = v5SpecBuild;
  } else if (v5StandaloneWin !== null) {
    shippedFactors = buildModel(V3_SPEC, comps, protos, asOf);
    shippedPredict = v5StandaloneWin.build(comps);
    shippedDesc = v5StandaloneWin.desc;
    v5ShipBuild = v5StandaloneWin.build;
  } else if (combinedWins && evCombined !== null) {
    shippedSpec = { ...V3_SPEC };
    if (curveWin) shippedSpec = { ...shippedSpec, curve: curveWin };
    if (poolBest) { shippedSpec = { ...shippedSpec, poolK: poolBest.k, poolScope: poolBest.scope }; pooledK = poolBest.k; }
    if (hhiWin) shippedSpec = { ...shippedSpec, hhi: hhiWin };
    if (expWin) shippedSpec = { ...shippedSpec, growthExp: expWin.exp };
    if (hazardWin) { shippedSpec = { ...shippedSpec, season: 'hazard' }; seasoningMode = 'hazard'; }
    if (winsorWin) { const [lo, hi] = winsorBoundsLocal(comps); shippedSpec = { ...shippedSpec, growthLo: lo, growthHi: hi }; growthMode = 'winsorized'; }
    shippedFactors = buildModel(shippedSpec, comps, protos, asOf);
    shippedPredict = (p) => shippedFactors.predict(p);
    shippedDesc = 'v4 model: ' + shippedFactors.describe();
  } else if (ens3Win) {
    const m1 = buildModel(V3_SPEC, comps, protos, asOf);
    const m2 = buildModel({ ...V3_SPEC, poolK: 10, poolScope: 'category' }, comps, protos, asOf);
    const m3 = buildModel({ ...V3_SPEC, curve: 'piecewise' }, comps, protos, asOf);
    shippedPredict = ensemblePredict([m1, m2, m3], [1 / 3, 1 / 3, 1 / 3]);
    shippedFactors = m1;
    ensembleWeight = 1 / 3;
    shippedDesc = 'v4 model: ensemble, equal thirds global + pooled k=10 + piecewise';
  } else if (ensembleWin) {
    const m1 = buildModel(V3_SPEC, comps, protos, asOf);
    const m2 = buildModel({ ...V3_SPEC, poolK: 10, poolScope: 'category' }, comps, protos, asOf);
    shippedPredict = ensemblePredict([m1, m2], [0.5, 0.5]);
    shippedFactors = m1;
    ensembleWeight = 0.5;
    shippedDesc = 'v4 model: ensemble, half global curve + half pooled-category (k=10) model';
  } else if (poolBest) {
    shippedSpec = { ...V3_SPEC, poolK: poolBest.k, poolScope: poolBest.scope };
    pooledK = poolBest.k;
    shippedFactors = buildModel(shippedSpec, comps, protos, asOf);
    shippedPredict = (p) => shippedFactors.predict(p);
    shippedDesc = `v4 model: global curve + pooled ${poolBest.scope} offsets (k=${poolBest.k})`;
  } else {
    shippedFactors = buildModel(V3_SPEC, comps, protos, asOf);
    shippedPredict = (p) => shippedFactors.predict(p);
  }
  // The shipped predictor's own evaluation, with its leave-one-out
  // loop: the v3 model reuses evFull; anything else is rebuilt on
  // each training fold, exactly as the candidates were.
  const shippedIsV3 = shippedDesc.startsWith('v3 model');
  const evShip = shippedIsV3 ? evFull : evalModel((train) => {
    if (v5ShipBuild !== null) return v5ShipBuild(train);
    if (combinedWins) return combinedBuild(train);
    if (ens3Win) {
      const m1 = buildModel(V3_SPEC, train, protos, asOf);
      const m2 = buildModel({ ...V3_SPEC, poolK: 10, poolScope: 'category' }, train, protos, asOf);
      const m3 = buildModel({ ...V3_SPEC, curve: 'piecewise' }, train, protos, asOf);
      return ensemblePredict([m1, m2, m3], [1 / 3, 1 / 3, 1 / 3]);
    }
    if (ensembleWin) {
      const m1 = buildModel(V3_SPEC, train, protos, asOf);
      const m2 = buildModel({ ...V3_SPEC, poolK: 10, poolScope: 'category' }, train, protos, asOf);
      return ensemblePredict([m1, m2], [0.5, 0.5]);
    }
    const m = buildModel(shippedSpec, train, protos, asOf);
    return (p: SnapProtocol) => m.predict(p);
  }, comps, protos);

  // ---- v5 candidate table for the dashboard and the docs.
  const v5Candidates: CandidateTest[] = buildV5Candidates(
    { huber: evHuber, inter: evInter, eb: evEB, ratio: evRatio, ageRegime: evAgeRegime, calibrated: evCalibrated, era: evEra, huberInter: evHuberInter, huberAge: evHuberAge },
    wins,
  );

  return {
    predict: shippedPredict,
    factors: shippedFactors,
    desc: shippedDesc,
    spec: shippedSpec,
    growthMode,
    seasoningMode,
    ensembleWeight,
    pooledK,
    evShip,
    evCombined,
    bundle: {
      evCurve, evGrowth, evSeason, evFull, evPool, evEnsemble, evWinsor,
      evHazard, evCatFixed, evNoise, evPerm, evQuad, evPiece, evHhiLogn,
      evHhiInvn, evExp, evCatchain, evEns3,
    },
    flags: { ensembleWin, winsorWin, hazardWin, ens3Win },
    v5Candidates,
  };
}
