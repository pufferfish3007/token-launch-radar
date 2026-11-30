// Token Launch Radar v4 — orchestration only. The model lives in
// lib/fit.ts, the odds in lib/odds.ts, the tests in lib/validate.ts,
// the lanes/graph/labels in lib/lanes.ts and the farm in lib/farm.ts.
// This file wires them together: evaluate every candidate on both
// held-out tests, ship only what wins both, price the board, and
// assemble the validation record the dashboard shows. It is the one
// place that decides what ships — and the decision is the tests', not
// the author's. See docs/VALIDATION.md for the v4 hypothesis and the
// outcome of every candidate, including the ones that lost.

import type { BoardRow, RadarResult, Snapshot, SnapProtocol, Validation } from './types.ts';
import { parseSnapshot, hasToken } from './snapshot.ts';
import { compPoints, V3_RULES, type CompPoint } from './comps.ts';
import { buildModel, ensemblePredict, ols, V3_SPEC, type BuiltModel, type ModelSpec } from './fit.ts';
import { globalRateOf, selectOdds } from './odds.ts';
import { beatsBase, evalModel, noisePredict, permutedPredict, type EvalResult } from './validate.ts';
import { classifyLanes, buildCategoryAggs, buildChainAggs, buildFlows, buildGraph, buildLabels, buildSignals, isExchange, isSetAside } from './lanes.ts';
import { FARM_THRESHOLD_PER_HOUR } from './farm.ts';
import { buildBoard } from './board.ts';
import { buildTermTests, buildCompsTests, buildV4Candidates } from './report.ts';

export { parseSnapshot };
export type { BoardRow, RadarResult, Snapshot, SnapProtocol, Validation };


const fmt = (x: number | null): string => (x === null ? 'n/a' : 'x' + x.toFixed(2));

export function buildRadar(snap: Snapshot): RadarResult {
  const protos = new Map<string, SnapProtocol>();
  for (const p of snap.protocols) protos.set(p.slug, p);
  const asOf = snap.as_of;
  const comps = compPoints(snap, V3_RULES);
  if (comps.length < 20) throw new Error(`too few comps: ${comps.length}`);
  const fit = ols(comps);
  const globalFull = globalRateOf(snap.protocols);

  // ---- Candidate builders: each takes training points and returns a
  // predictor of log10(FDV). Everything a builder fits comes from the
  // training set only.
  const specBuild = (spec: ModelSpec) => (train: CompPoint[]) => {
    const m = buildModel(spec, train, protos, asOf);
    return (p: SnapProtocol) => m.predict(p);
  };
  const winsorBounds = (train: CompPoint[]): [number, number] => {
    const ch = train.map((pt) => protos.get(pt.slug)?.change_7d ?? null).filter((x): x is number => x !== null).sort((a, b) => a - b);
    if (ch.length < 10) return [-20, 20];
    return [ch[Math.floor(0.05 * (ch.length - 1))] as number, ch[Math.floor(0.95 * (ch.length - 1))] as number];
  };
  const winsorBuild = (train: CompPoint[]) => {
    const [lo, hi] = winsorBounds(train);
    const m = buildModel({ ...V3_SPEC, growthLo: lo, growthHi: hi }, train, protos, asOf);
    return (p: SnapProtocol) => m.predict(p);
  };
  const curveOnlyBuild = (train: CompPoint[]) => {
    const f = ols(train);
    return (p: SnapProtocol) => f.intercept + f.slope * Math.log10(Math.max(1, p.tvl_usd));
  };

  // ---- Value-model evaluations (v3 candidates re-run + v4 §5).
  const evCurve = evalModel(curveOnlyBuild, comps, protos);
  const evFull = evalModel(specBuild(V3_SPEC), comps, protos);
  const evGrowth = evalModel(specBuild({ ...V3_SPEC, season: 'none' }), comps, protos);
  const evSeason = evalModel(specBuild({ ...V3_SPEC, growth: false }), comps, protos);
  const evNoise = evalModel((train) => noisePredict(ols(train)), comps, protos);
  const evPerm = evalModel((train) => permutedPredict(train), comps, protos);
  const evCatFixed = evalModel(specBuild({ ...V3_SPEC, poolK: 0, poolScope: 'category', poolMinN: 10 }), comps, protos);
  const evPool = [5, 10, 20].map((k) => ({ k, ev: evalModel(specBuild({ ...V3_SPEC, poolK: k, poolScope: 'category' }), comps, protos) }));
  const evCatchain = [5, 10, 20].map((k) => ({ k, ev: evalModel(specBuild({ ...V3_SPEC, poolK: k, poolScope: 'catchain' }), comps, protos) }));
  const evEnsemble = evalModel((train) => {
    const m1 = buildModel(V3_SPEC, train, protos, asOf);
    const m2 = buildModel({ ...V3_SPEC, poolK: 10, poolScope: 'category' }, train, protos, asOf);
    return ensemblePredict([m1, m2], [0.5, 0.5]);
  }, comps, protos);
  const evWinsor = evalModel(winsorBuild, comps, protos);
  const evHazard = evalModel(specBuild({ ...V3_SPEC, season: 'hazard' }), comps, protos);
  const evQuad = evalModel(specBuild({ ...V3_SPEC, curve: 'quad' }), comps, protos);
  const evPiece = evalModel(specBuild({ ...V3_SPEC, curve: 'piecewise' }), comps, protos);
  const evHhiLogn = evalModel(specBuild({ ...V3_SPEC, hhi: 'logn' }), comps, protos);
  const evHhiInvn = evalModel(specBuild({ ...V3_SPEC, hhi: 'invn' }), comps, protos);
  const evExp = [1, 1.5, 2.5, 3].map((exp) => ({ exp, ev: evalModel(specBuild({ ...V3_SPEC, growthExp: exp }), comps, protos) }));
  const evEns3 = evalModel((train) => {
    const m1 = buildModel(V3_SPEC, train, protos, asOf);
    const m2 = buildModel({ ...V3_SPEC, poolK: 10, poolScope: 'category' }, train, protos, asOf);
    const m3 = buildModel({ ...V3_SPEC, curve: 'piecewise' }, train, protos, asOf);
    return ensemblePredict([m1, m2, m3], [1 / 3, 1 / 3, 1 / 3]);
  }, comps, protos);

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
  // Best pooled winner across both scopes (category vs category x chain).
  const poolBest = (() => {
    const cs: { k: number; scope: 'category' | 'catchain'; ev: EvalResult }[] = [];
    if (poolWin) cs.push({ k: poolWin.k, scope: 'category', ev: poolWin.ev });
    if (catchainWin) cs.push({ k: catchainWin.k, scope: 'catchain', ev: catchainWin.ev });
    if (cs.length === 0) return null;
    cs.sort((a, b) => (a.ev.foldMedian + (a.ev.timeMedian ?? 9)) - (b.ev.foldMedian + (b.ev.timeMedian ?? 9)));
    return cs[0] as { k: number; scope: 'category' | 'catchain'; ev: EvalResult };
  })();

  // ---- Combined model: the winning candidates together, tested as a
  // whole against the base. If it does not win both tests, the best
  // single winner ships; if nothing won, the v3 model ships unchanged.
  const combinedBuild = (train: CompPoint[]) => {
    let spec: ModelSpec = { ...V3_SPEC };
    if (curveWin) spec = { ...spec, curve: curveWin };
    if (poolBest) spec = { ...spec, poolK: poolBest.k, poolScope: poolBest.scope };
    if (hhiWin) spec = { ...spec, hhi: hhiWin };
    if (expWin) spec = { ...spec, growthExp: expWin.exp };
    if (hazardWin) spec = { ...spec, season: 'hazard' };
    if (winsorWin) {
      const [lo, hi] = winsorBounds(train);
      spec = { ...spec, growthLo: lo, growthHi: hi };
    }
    const m = buildModel(spec, train, protos, asOf);
    return (p: SnapProtocol) => m.predict(p);
  };
  const anyWin = poolBest !== null || winsorWin || hazardWin || curveWin !== null || hhiWin !== null || expWin !== null;
  const evCombined = anyWin ? evalModel(combinedBuild, comps, protos) : null;
  const combinedWins = evCombined !== null && wins(evCombined);

  // The shipped predictor, plus a BuiltModel for the growth/seasoning
  // factors the board shows (ensembles fall back to the global model
  // for those factors — the ensemble only changes the prediction).
  let shippedPredict: (p: SnapProtocol) => number;
  let shippedFactors: BuiltModel;
  let shippedDesc = 'v3 model: global curve + clamped growth + linear seasoning (no v4 candidate won both held-out tests)';
  let shippedSpec: ModelSpec = { ...V3_SPEC };
  let growthMode: 'clamped' | 'winsorized' = 'clamped';
  let seasoningMode: 'linear' | 'hazard' = 'linear';
  let ensembleWeight: number | null = null;
  let pooledK: number | null = null;
  if (combinedWins && evCombined !== null) {
    shippedSpec = { ...V3_SPEC };
    if (curveWin) shippedSpec = { ...shippedSpec, curve: curveWin };
    if (poolBest) { shippedSpec = { ...shippedSpec, poolK: poolBest.k, poolScope: poolBest.scope }; pooledK = poolBest.k; }
    if (hhiWin) shippedSpec = { ...shippedSpec, hhi: hhiWin };
    if (expWin) shippedSpec = { ...shippedSpec, growthExp: expWin.exp };
    if (hazardWin) { shippedSpec = { ...shippedSpec, season: 'hazard' }; seasoningMode = 'hazard'; }
    if (winsorWin) { const [lo, hi] = winsorBounds(comps); shippedSpec = { ...shippedSpec, growthLo: lo, growthHi: hi }; growthMode = 'winsorized'; }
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
  // The shipped predictor's own evaluation: the v3 model reuses evFull;
  // anything else is rebuilt on each training fold, exactly as the
  // candidates were, so its numbers are comparable.
  const shippedIsV3 = shippedDesc.startsWith('v3 model');
  const evShip = shippedIsV3 ? evFull : evalModel((train) => {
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

  // ---- Report tables: the term tests, the comps ablations and the
  // v4 candidate summary. Formatting only — the decisions were made
  // by the gate above. See lib/report.ts.
  const termTests = buildTermTests(
    {
      evCurve, evGrowth, evSeason, evFull, evPool, evEnsemble, evWinsor,
      evHazard, evCatFixed, evNoise, evPerm, evQuad, evPiece, evHhiLogn,
      evHhiInvn, evExp, evCatchain, evEns3,
    },
    { ensembleWin, winsorWin, hazardWin, ens3Win },
    wins,
  );
  const compsTests = buildCompsTests(snap, protos, evFull, specBuild, V3_SPEC);
  const v4Candidates = buildV4Candidates(
    {
      evCurve, evGrowth, evSeason, evFull, evPool, evEnsemble, evWinsor,
      evHazard, evCatFixed, evNoise, evPerm, evQuad, evPiece, evHhiLogn,
      evHhiInvn, evExp, evCatchain, evEns3,
    },
    wins,
    ens3Win,
  );

  // ---- Launch odds: evaluated and selected in lib/odds.ts (both
  // held-out tests, Brier AND log-loss, vs the v3 odds).
  const { shipped: shippedOdds, mode: oddsMode, tests: oddsTests, forAge: oddsFor, curve: oddsCurve } = selectOdds(snap.protocols, asOf, globalFull);

  const [winLo, winHi] = winsorBounds(comps);

  const catComps = new Map<string, number>();
  for (const pt of comps) {
    const cat = protos.get(pt.slug)?.category ?? 'Unknown';
    catComps.set(cat, (catComps.get(cat) ?? 0) + 1);
  }
  const { board: top, nPreToken, farmSensitivity, gasSensitivity } = buildBoard(snap, protos, shippedPredict, shippedFactors, oddsFor, catComps);

  // ---- Lanes, labels, graph, flows, signals, aggregates.
  const boardSlugs = new Set(top.map((r) => r.slug));
  const { lanes, laneRows } = classifyLanes(snap, boardSlugs, top.length);
  const labels = buildLabels(top);
  const graph = buildGraph(top);
  const laneOf = (p: SnapProtocol): string => {
    if (boardSlugs.has(p.slug)) return 'On the board';
    if (hasToken(p)) return 'Already has a token';
    if (isExchange(p)) return 'Exchange — not a launch candidate';
    if (isSetAside(p) || p.symbol !== null) return 'Token-adjacent — no launch of its own';
    return 'Pre-token, below the board cut';
  };
  const flows = buildFlows(snap, laneOf);
  const signals = buildSignals(snap, top);
  const chains = buildChainAggs(snap, top);
  const categories = buildCategoryAggs(snap, top, catComps);

  const live = snap.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category ?? 'Unknown',
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd as number,
      ratio: Math.round(((p.mcap_usd as number) / p.tvl_usd) * 100) / 100,
    }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd)
    .slice(0, 50);

  const validation: Validation = {
    n_comps: comps.length,
    intercept: fit.intercept,
    slope: fit.slope,
    fold_median_miss: evShip.foldMedian,
    fold_within_3x: evShip.foldWithin,
    loo_median_miss: evShip.looMedian,
    loo_within_3x: evShip.looWithin,
    time_median_miss: evShip.timeMedian,
    time_within_3x: evShip.timeWithin,
    time_train: evShip.timeTrain,
    time_test: evShip.timeTest,
    curve_only_fold: evCurve.foldMedian,
    curve_only_time: evCurve.timeMedian,
    shipped_model: shippedDesc,
    pooled_k: pooledK,
    ensemble_weight: ensembleWeight,
    growth_mode: growthMode,
    growth_exponent: shippedSpec.growthExp,
    curve_shape: shippedSpec.curve,
    hhi_mode: shippedSpec.hhi,
    seasoning_mode: seasoningMode,
    odds_mode: oddsMode,
    winsorize_lo_pct: Math.round(winLo * 10) / 10,
    winsorize_hi_pct: Math.round(winHi * 10) / 10,
    term_tests: termTests,
    odds_tests: oddsTests,
    pooled_tests: evPool.map(({ k, ev }) => ({ k, fold_median_miss: ev.foldMedian, time_median_miss: ev.timeMedian })),
    ensemble_fold_median_miss: evEnsemble.foldMedian,
    ensemble_time_median_miss: evEnsemble.timeMedian,
    winsorize_fold_median_miss: evWinsor.foldMedian,
    winsorize_time_median_miss: evWinsor.timeMedian,
    hazard_season_fold_median_miss: evHazard.foldMedian,
    hazard_season_time_median_miss: evHazard.timeMedian,
    combined_fold_median_miss: evCombined?.foldMedian ?? null,
    combined_time_median_miss: evCombined?.timeMedian ?? null,
    noise_fold_median_miss: evNoise.foldMedian,
    noise_fold_within_3x: evNoise.foldWithin,
    perm_fold_median_miss: evPerm.foldMedian,
    perm_fold_within_3x: evPerm.foldWithin,
    category_test_fold: evCatFixed.foldMedian,
    category_test_time: evCatFixed.timeMedian,
    global_odds: Math.round(globalFull * 1000) / 1000,
    odds_curve: oddsCurve,
    farm_sensitivity: farmSensitivity,
    gas_sensitivity: gasSensitivity,
    comps_tests: compsTests,
    v4_candidates: v4Candidates,
    quad_fold_median_miss: evQuad.foldMedian,
    quad_time_median_miss: evQuad.timeMedian,
    piecewise_fold_median_miss: evPiece.foldMedian,
    piecewise_time_median_miss: evPiece.timeMedian,
  };

  return {
    board: top,
    validation,
    live,
    lanes,
    lane_rows: laneRows,
    labels,
    graph,
    flows,
    signals,
    chains,
    categories,
    meta: {
      as_of: snap.as_of,
      source: snap.source,
      floor_usd: snap.floor_usd,
      n_protocols: snap.protocols.length,
      n_watchlist: snap.watchlist.length,
      n_pre_token: nPreToken,
      farm_threshold_usd_per_hour: FARM_THRESHOLD_PER_HOUR,
    },
  };
}

export function boardIssue(board: BoardRow[], snap: Snapshot): string | null {
  if (board.length < 100) return `board has ${board.length} rows, need at least 100`;
  const watch = new Set(snap.watchlist);
  const seen = new Set(board.map((r) => r.slug));
  for (const s of watch) if (!seen.has(s)) return `watchlist missing ${s}`;
  for (let i = 0; i < board.length; i += 1) {
    if (board[i]?.rank !== i + 1) return `rank ${i + 1} is wrong`;
    if (i > 0 && (board[i] as BoardRow).implied_value_usd > (board[i - 1] as BoardRow).implied_value_usd) {
      return 'implied value rises with rank';
    }
    const steps = (board[i] as BoardRow).farm_steps;
    if (steps.length < 3 || steps.length > 12) return `row ${i + 1} has ${steps.length} farm steps`;
    for (const s of steps) {
      if (s.trim().length < 20 || s.trim().length > 600) return `row ${i + 1} has a farm step of ${s.trim().length} chars`;
    }
  }
  return null;
}
