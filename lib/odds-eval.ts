// Held-out evaluation for launch-odds models. The two splits —
// 5-fold (slug order, i%5) and older-to-newer time split
// (2024-01-01) — live here and nowhere else, so the fold scheme can
// never drift between models. Two predictor forms:
//
//   OddsPredictFn — a predictor that takes a training set per test
//   row (for the closed-form band models, which fit nothing).
//   OddsFitFn — a fitter: fitted ONCE per training set, then applied
//   to every test row (for fitted models like the v5 logistic odds,
//   where refitting per row would be 150x the work).
//
// Both forms are scored identically: Brier and log-loss, lower is
// better, on both splits.

import type { SnapProtocol } from './types.ts';
import { hasToken } from './snapshot.ts';

export interface OddsScore {
  brier: number;
  logloss: number;
}

export type OddsPredictFn = (train: SnapProtocol[], p: SnapProtocol, asOf: string) => number;

export type OddsFitFn = (train: SnapProtocol[], asOf: string) => (p: SnapProtocol) => number;

function foldSplits(all: SnapProtocol[]): { train: SnapProtocol[]; test: SnapProtocol[] }[] {
  const sorted = [...all].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const out: { train: SnapProtocol[]; test: SnapProtocol[] }[] = [];
  for (let f = 0; f < 5; f += 1) {
    out.push({ test: sorted.filter((_, i) => i % 5 === f), train: sorted.filter((_, i) => i % 5 !== f) });
  }
  return out;
}

function timeSplits(all: SnapProtocol[]): { train: SnapProtocol[]; test: SnapProtocol[] } {
  return {
    train: all.filter((p) => p.listed_at !== null && p.listed_at < '2024-01-01'),
    test: all.filter((p) => p.listed_at !== null && p.listed_at >= '2024-01-01'),
  };
}

export function scoreOddsFn(predict: OddsPredictFn, train: SnapProtocol[], test: SnapProtocol[], asOf: string): OddsScore {
  let b = 0;
  let l = 0;
  for (const p of test) {
    const y = hasToken(p) ? 1 : 0;
    const o = Math.min(0.99, Math.max(0.01, predict(train, p, asOf)));
    b += (y - o) ** 2;
    l += y === 1 ? -Math.log(o) : -Math.log(1 - o);
  }
  return { brier: b / Math.max(1, test.length), logloss: l / Math.max(1, test.length) };
}

export function oddsFoldFit(fit: OddsFitFn, all: SnapProtocol[], asOf: string): OddsScore {
  let b = 0;
  let l = 0;
  let n = 0;
  for (const { train, test } of foldSplits(all)) {
    const predict = fit(train, asOf);
    const s = scoreOddsFn((_, p) => predict(p), train, test, asOf);
    b += s.brier * test.length;
    l += s.logloss * test.length;
    n += test.length;
  }
  return { brier: b / Math.max(1, n), logloss: l / Math.max(1, n) };
}

export function oddsTimeSplitFit(fit: OddsFitFn, all: SnapProtocol[], asOf: string): OddsScore {
  const { train, test } = timeSplits(all);
  const predict = fit(train, asOf);
  return scoreOddsFn((_, p) => predict(p), train, test, asOf);
}
