// Token Launch Radar v4 — board construction. Given the shipped
// predictor and the shipped odds, this prices every pre-token
// protocol, ranks the board, applies the farm verdict, and measures
// how sensitive the verdicts are to the farm threshold and to the
// gas table. It decides nothing about the model — that is radar.ts.

import type { BoardRow, GasBreakeven, GasSensitivity, Snapshot, SnapProtocol } from './types.ts';
import type { BuiltModel } from './fit.ts';
import { ageBand, median, percentile, yearsBetween } from './util.ts';
import { intervalUsd } from './intervals.ts';
import { isSetAside, labelsFor } from './lanes.ts';
import { capitalFor, farmPlan, farmVerdict, gasFor, riskScore, FARM_THRESHOLD_PER_HOUR } from './farm.ts';

export interface BoardBuild {
  board: BoardRow[];
  nPreToken: number;
  farmSensitivity: { threshold_usd_per_hour: number; farm: number; thin: number }[];
  gasSensitivity: GasSensitivity[];
  gasBreakeven: GasBreakeven;
}

/** The board's own gate, checked by main.ts before anything is
 *  written: 100+ rows, the whole watchlist present, ranks 1..N,
 *  implied non-increasing, farm steps 3-12 of 20-600 chars each. */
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

export function buildBoard(
  snap: Snapshot,
  protos: Map<string, SnapProtocol>,
  shippedPredict: (p: SnapProtocol) => number,
  shippedFactors: BuiltModel,
  oddsFor: (age: number | null) => number,
  catComps: Map<string, number>,
  halfWidths: Map<string, number>,
): BoardBuild {
  const asOf = snap.as_of;
  const watch = new Set(snap.watchlist);
  const pre = snap.protocols.filter((p) => p.gecko_id === null && p.symbol === null && !isSetAside(p));
  const tvls = snap.protocols.map((p) => p.tvl_usd).sort((a, b) => a - b);
  const tvlP95 = percentile(tvls, 0.95);
  const rows: BoardRow[] = pre.map((p) => {
    const age = yearsBetween(p.listed_at, asOf);
    const curve = shippedFactors.curveValue(p.tvl_usd);
    const predLog = shippedPredict(p);
    const implied = Math.max(1, Math.round(10 ** predLog));
    // 80% conformal interval around the point estimate, half-width by
    // the row's age band. The interval never moves the point estimate
    // or the rank — it only says how wide the honest range is.
    const iv = intervalUsd(predLog, halfWidths.get(ageBand(age)) ?? 0);
    const odds = oddsFor(age);
    const expected = Math.max(1, Math.round(implied * odds));
    const capital = capitalFor(p.tvl_usd);
    const gas = gasFor(p.chains);
    const plan = farmPlan(p, age, capital, gas);
    const verdict = farmVerdict(p, age, expected, odds);
    const risk = riskScore(p, age, catComps.get(p.category ?? 'Unknown') ?? 0);
    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: implied,
      iv_lo_usd: iv.lo,
      iv_hi_usd: iv.hi,
      expected_value_usd: expected,
      curve_value_usd: Math.max(1, Math.round(curve)),
      tvl_usd: p.tvl_usd,
      category: p.category ?? 'Unknown',
      chains: p.chains,
      change_7d: p.change_7d,
      age_years: age === null ? null : Math.round(age * 10) / 10,
      launch_odds: Math.round(odds * 1000) / 1000,
      growth_factor: Math.round(shippedFactors.growthFactor(p) * 1000) / 1000,
      seasoning: Math.round(shippedFactors.seasoning(p) * 1000) / 1000,
      watchlist: watch.has(p.slug),
      capital_usd: capital,
      gas_usd: gas,
      gas_actions: plan.gasActions,
      hold_days: plan.holdDays,
      hours_total: plan.hours,
      net_usd: verdict.net,
      net_per_hour_usd: verdict.netPerHour,
      verdict: verdict.verdict,
      farm_steps: plan.steps,
      break_even_share: verdict.breakEvenShare,
      break_even_implied_usd: verdict.breakEvenImplied,
      risk_score: risk.score,
      risk_label: risk.label,
      labels: labelsFor(p, { age, catComps: catComps.get(p.category ?? 'Unknown') ?? 0, watchlist: watch.has(p.slug), tvlP95 }),
    };
  });
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1));
  const top = rows.slice(0, 200);
  const topSlugs = new Set(top.map((r) => r.slug));
  for (const r of rows) {
    if (r.watchlist && !topSlugs.has(r.slug)) top.push(r);
  }
  top.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1));
  top.forEach((r, i) => { r.rank = i + 1; });

  // Farm-threshold sensitivity and gas sensitivity (§5.8, richer in
  // v5 §7.8): five gas multipliers now, plus the per-FARM gas
  // breakeven — the multiplier at which each FARM row stops being
  // FARM (binary search, monotone in gas). The breakeven answers how
  // wrong the gas table can be before a FARM verdict dies.
  const farmSensitivity = [50, 100, 150].map((t) => ({
    threshold_usd_per_hour: t,
    farm: top.filter((r) => r.net_usd > 0 && r.net_per_hour_usd >= t).length,
    thin: top.filter((r) => r.net_usd > 0 && r.net_per_hour_usd < t).length,
  }));
  const gasSensitivity: GasSensitivity[] = [0.5, 0.75, 1, 1.25, 1.5].map((mult) => {
    let farm = 0;
    let thin = 0;
    let skip = 0;
    for (const r of top) {
      const p = protos.get(r.slug) as SnapProtocol;
      const v = farmVerdict(p, r.age_years, r.expected_value_usd, r.launch_odds, mult);
      if (v.verdict === 'FARM') farm += 1;
      else if (v.verdict === 'THIN') thin += 1;
      else skip += 1;
    }
    return { gas_multiplier: mult, farm, thin, skip };
  });
  const breakevens = top
    .filter((r) => r.verdict === 'FARM')
    .map((r) => {
      const p = protos.get(r.slug) as SnapProtocol;
      // Search bound 20x: a FARM row that survives 20x gas reports
      // 20, so a median of 20 means "at least half survive 20x" —
      // the bound is stated wherever the number is shown.
      let lo = 1;
      let hi = 20;
      for (let i = 0; i < 30; i += 1) {
        const mid = (lo + hi) / 2;
        const v = farmVerdict(p, r.age_years, r.expected_value_usd, r.launch_odds, mid);
        if (v.verdict === 'FARM') lo = mid;
        else hi = mid;
      }
      return Math.round(lo * 100) / 100;
    })
    .sort((a, b) => a - b);
  const gasBreakeven: GasBreakeven = {
    min: breakevens.length === 0 ? 0 : (breakevens[0] as number),
    median: breakevens.length === 0 ? 0 : Math.round((median(breakevens) ?? 0) * 100) / 100,
    max: breakevens.length === 0 ? 0 : (breakevens[breakevens.length - 1] as number),
    survive_2x: breakevens.filter((b) => b >= 2).length,
    n_farm: breakevens.length,
  };

  return { board: top, nPreToken: pre.length, farmSensitivity, gasSensitivity, gasBreakeven };
}
