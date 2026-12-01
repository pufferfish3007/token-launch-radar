// Token Launch Radar v5 — orchestration only. The model decision
// lives in lib/gating.ts (every candidate on both held-out tests, the
// gate decides what ships), the odds in lib/odds.ts, the board in
// lib/board.ts, the intel in lib/intel.ts and the hunter system in
// lib/hunt.ts. This file wires them together and assembles the
// validation record the dashboard shows. It decides nothing about
// the model — the gate in lib/gating.ts does. See
// docs/VALIDATION.md for every hypothesis and its outcome,
// including the ones that lost.

import type { BoardRow, OddsTest, RadarResult, Snapshot, SnapProtocol, Validation } from './types.ts';
import type { CompPoint } from './comps.ts';
import { parseSnapshot } from './snapshot.ts';
import { compPoints, V3_RULES } from './comps.ts';
import { buildModel, V3_SPEC, type ModelSpec } from './fit.ts';
import { ols } from './regress.ts';
import { globalRateOf, oddsFold, oddsTimeSplit, selectOdds } from './odds.ts';
import { beatsBase, type EvalResult } from './validate.ts';
import { evaluateShippedModel, winsorBounds } from './gating.ts';
import { buildBoard } from './board.ts';
import { FARM_THRESHOLD_PER_HOUR } from './farm.ts';
import { buildTermTests, buildCompsTests, buildV4Candidates } from './report.ts';
import { buildIntel } from './intel.ts';
import { calibrateIntervals } from './intervals.ts';
import { median } from './util.ts';
import { evalLogistic, evalLogisticFallback, type LogisticOpts } from './candidates.ts';

export { parseSnapshot };
export type { BoardRow, RadarResult, Snapshot, SnapProtocol, Validation };

export function buildRadar(snap: Snapshot): RadarResult {
  const protos = new Map<string, SnapProtocol>();
  for (const p of snap.protocols) protos.set(p.slug, p);
  const asOf = snap.as_of;
  const comps = compPoints(snap, V3_RULES);
  if (comps.length < 20) throw new Error(`too few comps: ${comps.length}`);
  const fit = ols(comps);
  const globalFull = globalRateOf(snap.protocols);

  // ---- The shipped model, chosen by the gate in lib/gating.ts.
  const ship = evaluateShippedModel(protos, comps, asOf);
  const evFull = ship.bundle.evFull;
  const wins = (ev: EvalResult): boolean => beatsBase(ev.foldMedian, ev.timeMedian, evFull.foldMedian, evFull.timeMedian);

  // ---- Report tables: the term tests, the comps ablations and the
  // v4 candidate summary. Formatting only — the decisions were made
  // by the gate. See lib/report.ts.
  const termTests = buildTermTests(ship.bundle, ship.flags, wins);
  const specBuild = (spec: ModelSpec) => (train: CompPoint[]) => {
    const m = buildModel(spec, train, protos, asOf);
    return (p: SnapProtocol) => m.predict(p);
  };
  const compsTests = buildCompsTests(snap, protos, evFull, specBuild, V3_SPEC);
  const v4Candidates = buildV4Candidates(ship.bundle, wins, ship.flags.ens3Win);

  // ---- v5 logistic odds (§7.6): five plain variants and the two
  // band-fallback variants, judged on Brier AND log-loss on both
  // held-out tests against the v3 odds. None of them ships unless it
  // wins all four numbers; the table records every one.
  const oddsBaseF = oddsFold('age075', snap.protocols, asOf);
  const oddsBaseT = oddsTimeSplit('age075', snap.protocols, asOf);
  const v5OddsTests: OddsTest[] = ([
    ['logistic bands only (v5 §7.6, sanity)', { tvl: false, growth: false, chains: false }, false],
    ['logistic bands + logTVL (v5 §7.6)', { tvl: true, growth: false, chains: false }, false],
    ['logistic bands + 7-day change (v5 §7.6)', { tvl: false, growth: true, chains: false }, false],
    ['logistic bands + logTVL + 7-day change (v5 §7.6)', { tvl: true, growth: true, chains: false }, false],
    ['logistic bands + logTVL + 7-day change + chain count (v5 §7.6)', { tvl: true, growth: true, chains: true }, false],
    ['logistic bands + logTVL + 7-day change, v3 band fallback (v5 §7.6)', { tvl: true, growth: true, chains: false }, true],
    ['logistic bands + 7-day change, v3 band fallback (v5 §7.6)', { tvl: false, growth: true, chains: false }, true],
  ] as [string, LogisticOpts, boolean][]).map(([label, opts, fallback]) => {
    const s = fallback
      ? evalLogisticFallback(opts, snap.protocols, asOf)
      : evalLogistic(opts, snap.protocols, asOf);
    const win = s.brier < oddsBaseF.brier && s.brier_time < oddsBaseT.brier
      && s.logloss < oddsBaseF.logloss && s.logloss_time < oddsBaseT.logloss;
    return {
      model: label,
      brier_fold: s.brier, brier_time: s.brier_time,
      logloss_fold: s.logloss, logloss_time: s.logloss_time,
      decision: win ? 'keep' : 'drop',
    };
  });

  // ---- Launch odds: evaluated and selected in lib/odds.ts (both
  // held-out tests, Brier AND log-loss, vs the v3 odds).
  const { mode: oddsMode, tests: oddsTests, forAge: oddsFor, curve: oddsCurve } = selectOdds(snap.protocols, asOf, globalFull);

  const [winLo, winHi] = winsorBounds(comps, protos);

  const catComps = new Map<string, number>();
  for (const pt of comps) {
    const cat = protos.get(pt.slug)?.category ?? 'Unknown';
    catComps.set(cat, (catComps.get(cat) ?? 0) + 1);
  }
  // ---- 80% conformal intervals around every implied value. The
  // point estimates and the ranking never move for them; the widths
  // come from the shipped model's own 5-fold residuals per age band
  // (lib/intervals.ts). The fold builder refits the shipped spec, so
  // it must mirror the shipped model — the test suite checks the fold
  // median miss from that loop against the validation record.
  const intervals = calibrateIntervals(comps, protos, asOf, ship.predict, (train) => {
    const m = buildModel(ship.spec, train, protos, asOf);
    return (p: SnapProtocol) => m.predict(p);
  });
  const halfWidths = new Map(intervals.bands.map((b) => [b.band, b.halfWidth]));

  const { board: top, nPreToken, farmSensitivity, gasSensitivity, gasBreakeven } = buildBoard(
    snap, protos, ship.predict, ship.factors, oddsFor, catComps, halfWidths,
  );

  // ---- Lanes, labels, graph, flows, signals, hunter system,
  // aggregates and the live-token table: lib/intel.ts.
  const boardSlugs = new Set(top.map((r) => r.slug));
  const intel = buildIntel(snap, top, boardSlugs, catComps, protos, comps);

  const evShip = ship.evShip;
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
    curve_only_fold: ship.bundle.evCurve.foldMedian,
    curve_only_time: ship.bundle.evCurve.timeMedian,
    shipped_model: ship.desc,
    pooled_k: ship.pooledK,
    ensemble_weight: ship.ensembleWeight,
    growth_mode: ship.growthMode,
    growth_exponent: ship.spec.growthExp,
    curve_shape: ship.spec.curve,
    hhi_mode: ship.spec.hhi,
    seasoning_mode: ship.seasoningMode,
    odds_mode: oddsMode,
    winsorize_lo_pct: Math.round(winLo * 10) / 10,
    winsorize_hi_pct: Math.round(winHi * 10) / 10,
    term_tests: termTests,
    odds_tests: oddsTests,
    pooled_tests: ship.bundle.evPool.map(({ k, ev }) => ({ k, fold_median_miss: ev.foldMedian, time_median_miss: ev.timeMedian })),
    ensemble_fold_median_miss: ship.bundle.evEnsemble.foldMedian,
    ensemble_time_median_miss: ship.bundle.evEnsemble.timeMedian,
    winsorize_fold_median_miss: ship.bundle.evWinsor.foldMedian,
    winsorize_time_median_miss: ship.bundle.evWinsor.timeMedian,
    hazard_season_fold_median_miss: ship.bundle.evHazard.foldMedian,
    hazard_season_time_median_miss: ship.bundle.evHazard.timeMedian,
    combined_fold_median_miss: ship.evCombined?.foldMedian ?? null,
    combined_time_median_miss: ship.evCombined?.timeMedian ?? null,
    noise_fold_median_miss: ship.bundle.evNoise.foldMedian,
    noise_fold_within_3x: ship.bundle.evNoise.foldWithin,
    perm_fold_median_miss: ship.bundle.evPerm.foldMedian,
    perm_fold_within_3x: ship.bundle.evPerm.foldWithin,
    category_test_fold: ship.bundle.evCatFixed.foldMedian,
    category_test_time: ship.bundle.evCatFixed.timeMedian,
    global_odds: Math.round(globalFull * 1000) / 1000,
    odds_curve: oddsCurve,
    farm_sensitivity: farmSensitivity,
    gas_sensitivity: gasSensitivity,
    gas_breakeven: gasBreakeven,
    comps_tests: compsTests,
    v4_candidates: v4Candidates,
    v5_candidates: ship.v5Candidates,
    v5_odds_tests: v5OddsTests,
    quad_fold_median_miss: ship.bundle.evQuad.foldMedian,
    quad_time_median_miss: ship.bundle.evQuad.timeMedian,
    piecewise_fold_median_miss: ship.bundle.evPiece.foldMedian,
    piecewise_time_median_miss: ship.bundle.evPiece.timeMedian,
    interval: {
      level: intervals.level,
      q: Math.round(intervals.q * 1000) / 1000,
      bands: intervals.bands.map((b) => ({
        band: b.band,
        n: b.n,
        half_width: Math.round(b.halfWidth * 1000) / 1000,
        sd: Math.round(b.sd * 1000) / 1000,
        width_ratio: Math.round(b.widthRatio * 10) / 10,
        coverage_fold: Math.round(b.coverageFold * 1000) / 1000,
      })),
      coverage_in_sample: Math.round(intervals.coverageInSample * 1000) / 1000,
      coverage_fold: Math.round(intervals.coverageFold * 1000) / 1000,
      median_width_ratio: Math.round(median(top.map((r) => r.iv_hi_usd / Math.max(1, r.iv_lo_usd))) * 10) / 10,
    },
  };

  return {
    board: top,
    validation,
    hunt: intel.hunt,
    live: intel.live,
    lanes: intel.lanes,
    lane_rows: intel.lane_rows,
    labels: intel.labels,
    graph: intel.graph,
    flows: intel.flows,
    signals: intel.signals,
    chains: intel.chains,
    categories: intel.categories,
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
