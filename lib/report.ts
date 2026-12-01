// Token Launch Radar v4 — the validation report tables. Kept out of
// lib/radar.ts so the orchestrator stays under 400 lines. These
// functions only FORMAT the evaluation results; every decision they
// record (keep/drop) was already made by the gate in radar.ts. A
// candidate that lost is written here as a loss, with its numbers —
// never as an advantage.

import type { CandidateTest, CompsTest, Snapshot, SnapProtocol, TermTest } from './types.ts';
import { compPoints, type CompPoint, type RuleSet, V3_RULES } from './comps.ts';
import { beatsBase, evalModel, type EvalResult } from './validate.ts';
import type { ModelSpec } from './fit.ts';

export interface EvalBundle {
  evCurve: EvalResult;
  evGrowth: EvalResult;
  evSeason: EvalResult;
  evFull: EvalResult;
  evPool: { k: number; ev: EvalResult }[];
  evEnsemble: EvalResult;
  evWinsor: EvalResult;
  evHazard: EvalResult;
  evCatFixed: EvalResult;
  evNoise: EvalResult;
  evPerm: EvalResult;
  evQuad: EvalResult;
  evPiece: EvalResult;
  evHhiLogn: EvalResult;
  evHhiInvn: EvalResult;
  evExp: { exp: number; ev: EvalResult }[];
  evCatchain: { k: number; ev: EvalResult }[];
  evEns3: EvalResult;
}

export interface WinFlags {
  ensembleWin: boolean;
  winsorWin: boolean;
  hazardWin: boolean;
  ens3Win: boolean;
}

const fmt = (x: number | null): string => (x === null ? 'n/a' : 'x' + x.toFixed(2));

export function buildTermTests(
  b: EvalBundle,
  f: WinFlags,
  wins: (ev: EvalResult) => boolean,
): TermTest[] {
  const tt = (term: string, ev: EvalResult, decision: TermTest['decision'], note: string): TermTest => ({
    term, fold_median_miss: ev.foldMedian, fold_within_3x: ev.foldWithin,
    time_median_miss: ev.timeMedian, time_within_3x: ev.timeWithin, decision, note,
  });
  const lost = (ev: EvalResult, what: string): string =>
    `${what}. ${wins(ev) ? 'Wins both tests vs the v3 model.' : 'Does not beat the v3 model on both tests — dropped.'}`;
  return [
    tt('growth (7-day TVL change, clamped)', b.evGrowth, 'keep',
      `Beats the curve alone on both held-out tests (fold ${fmt(b.evCurve.foldMedian)} to ${fmt(b.evGrowth.foldMedian)}, time ${fmt(b.evCurve.timeMedian)} to ${fmt(b.evGrowth.timeMedian)}).`),
    tt('seasoning (0.80-1.00 by age without a token)', b.evSeason, 'keep',
      `Beats the curve alone on both tests on median miss (fold ${fmt(b.evCurve.foldMedian)} to ${fmt(b.evSeason.foldMedian)}, time ${fmt(b.evCurve.timeMedian)} to ${fmt(b.evSeason.timeMedian)}); time-split within-3x dips slightly (${Math.round((b.evCurve.timeWithin ?? 0) * 100)}% to ${Math.round((b.evSeason.timeWithin ?? 0) * 100)}%), stated here, not hidden.`),
    tt('growth + seasoning together (the v3 model)', b.evFull, 'keep',
      `v3 baseline: fold ${fmt(b.evFull.foldMedian)} (${Math.round(b.evFull.foldWithin * 100)}% within 3x), time ${fmt(b.evFull.timeMedian)} (${Math.round((b.evFull.timeWithin ?? 0) * 100)}% within 3x), leave-one-out blind ${fmt(b.evFull.looMedian)}. Every v4 candidate is judged against these two numbers.`),
    ...b.evPool.map(({ k, ev }) => tt(`partial pooling, category offsets (k=${k})`, ev, wins(ev) ? 'keep' : 'drop',
      `Category offsets shrunk by n/(n+${k}) toward zero, on top of the v3 model. ${wins(ev) ? 'Wins both tests vs the v3 model.' : 'Does not beat the v3 model on both tests — dropped.'}`)),
    tt('ensemble (half global, half pooled k=10)', b.evEnsemble, f.ensembleWin ? 'keep' : 'drop',
      lost(b.evEnsemble, 'Log-space average of the v3 model and the pooled (k=10) model')),
    tt('growth winsorized at the comps’ 5th/95th percentiles', b.evWinsor, f.winsorWin ? 'keep' : 'drop',
      lost(b.evWinsor, '7-day change clamped to the training comps’ p5/p95 instead of ±20%')),
    tt('hazard-shaped seasoning (from the age-band token rate)', b.evHazard, f.hazardWin ? 'keep' : 'drop',
      lost(b.evHazard, 'Seasoning rescaled from the hazard curve instead of linear in age')),
    tt('per-category intercepts, unshrunk (v2 record)', b.evCatFixed, 'drop',
      `No improvement on either held-out test (fold ${fmt(b.evCatFixed.foldMedian)}, time ${fmt(b.evCatFixed.timeMedian)} — the same as the global curve), and no category has >=15 comps for its own slope. Global curve kept; see the pooled terms above for the shrunk version.`),
    tt('noise control (deterministic random multiplier, placebo)', b.evNoise, 'drop',
      `Makes 5-fold WORSE (${fmt(b.evNoise.foldMedian)} vs ${fmt(b.evCurve.foldMedian)} for the curve alone). The placebo fails, as a placebo must — the real terms are not just noise.`),
    tt('label permutation (FDV labels rotated 37 places, placebo)', b.evPerm, 'drop',
      `Refitting the curve on shuffled FDV labels collapses the model (fold ${fmt(b.evPerm.foldMedian)} vs ${fmt(b.evCurve.foldMedian)} for the real curve). The second placebo fails too — the fit is in the pairing of TVL and value, not in the fitting machinery.`),
    tt('quadratic log-log curve (v4)', b.evQuad, wins(b.evQuad) ? 'keep' : 'drop',
      lost(b.evQuad, `Adds (log10 TVL)^2 to the curve. Fold ${fmt(b.evQuad.foldMedian)}, time ${fmt(b.evQuad.timeMedian)}`)),
    tt('piecewise log-log curve, break at median TVL (v4)', b.evPiece, wins(b.evPiece) ? 'keep' : 'drop',
      lost(b.evPiece, `A second slope above the training comps' median log10(TVL). Fold ${fmt(b.evPiece.foldMedian)}, time ${fmt(b.evPiece.timeMedian)}`)),
    tt('chain-concentration term, log10(chain count) (v4)', b.evHhiLogn, wins(b.evHhiLogn) ? 'keep' : 'drop',
      lost(b.evHhiLogn, `Residual regression on log10 of the chain count. Fold ${fmt(b.evHhiLogn.foldMedian)}, time ${fmt(b.evHhiLogn.timeMedian)}`)),
    tt('chain-concentration term, 1/chain count (v4)', b.evHhiInvn, wins(b.evHhiInvn) ? 'keep' : 'drop',
      lost(b.evHhiInvn, `Residual regression on the inverse chain count. Fold ${fmt(b.evHhiInvn.foldMedian)}, time ${fmt(b.evHhiInvn.timeMedian)}`)),
    ...b.evExp.map(({ exp, ev }) => tt(`growth exponent ${exp} (v4)`, ev, wins(ev) ? 'keep' : 'drop',
      lost(ev, `(1+w)^${exp} instead of the v3 square. Fold ${fmt(ev.foldMedian)}, time ${fmt(ev.timeMedian)}`))),
    ...b.evCatchain.map(({ k, ev }) => tt(`partial pooling, category x first-chain offsets (k=${k}) (v4)`, ev, wins(ev) ? 'keep' : 'drop',
      lost(ev, `Offsets per category x first chain, shrunk by n/(n+${k}). Fold ${fmt(ev.foldMedian)}, time ${fmt(ev.timeMedian)}`))),
    tt('three-model ensemble, fixed equal thirds (v4)', b.evEns3, f.ens3Win ? 'keep' : 'drop',
      lost(b.evEns3, `Global + pooled k=10 + piecewise, weights fixed a priori at 1/3 each. Fold ${fmt(b.evEns3.foldMedian)}, time ${fmt(b.evEns3.timeMedian)}`)),
  ];
}

// §5.1 comps ablations. CAVEAT, stated wherever these numbers appear:
// an ablation changes the test sets too, so its fold/time numbers are
// judged against the v3 baseline with that imperfection in mind. A
// split decision is still a loss.
export function buildCompsTests(
  snap: Snapshot,
  protos: Map<string, SnapProtocol>,
  evFull: EvalResult,
  build: (spec: ModelSpec) => (train: CompPoint[]) => (p: SnapProtocol) => number,
  v3Spec: ModelSpec,
): CompsTest[] {
  const comps = compPoints(snap, V3_RULES);
  const out: CompsTest[] = [];
  const ablationRules: [string, RuleSet, string][] = [
    ['no gecko rule', { ...V3_RULES, gecko: false }, 'Drops the CoinGecko-id-and-symbol requirement.'],
    ['no badcat rule', { ...V3_RULES, badcat: false }, 'Keeps bridge / staking / restaking / CEX categories as comps.'],
    ['no version rule', { ...V3_RULES, version: false }, 'Keeps versioned listings (Name V2, Name 2.0) as comps.'],
    ['ratio wide [0.0005, 200]', { ...V3_RULES, ratio: 'wide' }, 'Widens the market-cap/TVL ratio window from [0.002, 50].'],
    ['no ratio rule', { ...V3_RULES, ratio: 'none' }, 'Drops the ratio window entirely.'],
  ];
  for (const [label, rules, what] of ablationRules) {
    const c = compPoints(snap, rules);
    const ev = evalModel(build(v3Spec), c, protos);
    const w = beatsBase(ev.foldMedian, ev.timeMedian, evFull.foldMedian, evFull.timeMedian);
    out.push({
      rule_change: label, n_comps: c.length,
      fold_median_miss: ev.foldMedian, time_median_miss: ev.timeMedian,
      decision: w ? 'keep' : 'drop',
      note: `${what} Comps ${comps.length} → ${c.length}; fold ${fmt(ev.foldMedian)}, time ${fmt(ev.timeMedian)} vs the v3 baseline ${fmt(evFull.foldMedian)} / ${fmt(evFull.timeMedian)}. ${w ? 'Wins both tests.' : 'Does not win both tests — dropped. The test sets changed with the comps, so read this with the §5.1 caveat.'}`,
    });
  }
  return out;
}

// v5 candidate summary (for the dashboard's model table). The
// decisions were made by the gate in lib/gating.ts; this only
// formats them. The age-regime note is the pre-registered
// degeneracy: its time test ties by construction (see
// lib/candidates.ts), so the gate drops it — a tie is a loss.
export interface V5EvalSet {
  huber: EvalResult;
  inter: EvalResult;
  eb: EvalResult;
  ratio: EvalResult;
  ageRegime: EvalResult;
  calibrated: EvalResult;
  era: EvalResult;
  huberInter: EvalResult;
  huberAge: EvalResult;
}

export function buildV5Candidates(
  e: V5EvalSet,
  wins: (ev: EvalResult) => boolean,
): CandidateTest[] {
  const cand = (name: string, ev: EvalResult, note: string): CandidateTest => ({
    candidate: name, fold_median_miss: ev.foldMedian, time_median_miss: ev.timeMedian,
    decision: wins(ev) ? 'keep' : 'drop', note: `${note} Fold ${fmt(ev.foldMedian)}, time ${fmt(ev.timeMedian)}.`,
  });
  return [
    cand('Huber robust base curve (v5 §7.1)', e.huber, 'IRLS Huber (c=1.345, MAD scale) on the base curve.'),
    cand('TVL x growth interaction (v5 §7.2)', e.inter, 'Residual regression on (logTVL - mean) x log(growth).'),
    cand('pooled category offsets, EB shrinkage (v5 §7.3)', e.eb, 'Shrinkage k learned from the train set (within/between residual variance).'),
    cand('category median mcap/TVL ratio (v5 §7.4)', e.ratio, 'Prices the ratio, not the level; shrunk toward the global median ratio (k=5).'),
    cand('age regimes, split at 2y (v5 §7.5)', e.ageRegime, 'Separate full models under and over 2 years. Time test is a tie BY CONSTRUCTION: the pre-2024 training set holds no young comps (see docs/VALIDATION.md).'),
    cand('median-bias calibration (v5 §7.7)', e.calibrated, 'Predictions shifted by the training comps\u2019 median residual.'),
    cand('listing-era regimes, <2022 vs 2022+ (v5 follow-up)', e.era, 'Separate full models before and after 2022 — the testable cousin of the age regimes.'),
    cand('Huber + TVL x growth interaction (v5 follow-up)', e.huberInter, 'Both single-test winners together.'),
    cand('Huber + age regimes (v5 follow-up)', e.huberAge, 'Huber curve inside the two age regimes.'),
  ];
}

// v4 candidate summary (for the dashboard's model table).
export function buildV4Candidates(
  b: EvalBundle,
  wins: (ev: EvalResult) => boolean,
  ens3Win: boolean,
): CandidateTest[] {
  return [
    { candidate: 'quadratic curve', fold_median_miss: b.evQuad.foldMedian, time_median_miss: b.evQuad.timeMedian, decision: wins(b.evQuad) ? 'keep' : 'drop', note: `fold ${fmt(b.evQuad.foldMedian)}, time ${fmt(b.evQuad.timeMedian)}` },
    { candidate: 'piecewise curve', fold_median_miss: b.evPiece.foldMedian, time_median_miss: b.evPiece.timeMedian, decision: wins(b.evPiece) ? 'keep' : 'drop', note: `fold ${fmt(b.evPiece.foldMedian)}, time ${fmt(b.evPiece.timeMedian)}` },
    { candidate: 'HHI term (logn)', fold_median_miss: b.evHhiLogn.foldMedian, time_median_miss: b.evHhiLogn.timeMedian, decision: wins(b.evHhiLogn) ? 'keep' : 'drop', note: `fold ${fmt(b.evHhiLogn.foldMedian)}, time ${fmt(b.evHhiLogn.timeMedian)}` },
    { candidate: 'HHI term (invn)', fold_median_miss: b.evHhiInvn.foldMedian, time_median_miss: b.evHhiInvn.timeMedian, decision: wins(b.evHhiInvn) ? 'keep' : 'drop', note: `fold ${fmt(b.evHhiInvn.foldMedian)}, time ${fmt(b.evHhiInvn.timeMedian)}` },
    ...b.evExp.map(({ exp, ev }) => ({ candidate: `growth exponent ${exp}`, fold_median_miss: ev.foldMedian, time_median_miss: ev.timeMedian, decision: wins(ev) ? 'keep' as const : 'drop' as const, note: `fold ${fmt(ev.foldMedian)}, time ${fmt(ev.timeMedian)}` })),
    ...b.evCatchain.map(({ k, ev }) => ({ candidate: `pooled catchain k=${k}`, fold_median_miss: ev.foldMedian, time_median_miss: ev.timeMedian, decision: wins(ev) ? 'keep' as const : 'drop' as const, note: `fold ${fmt(ev.foldMedian)}, time ${fmt(ev.timeMedian)}` })),
    { candidate: 'three-model ensemble', fold_median_miss: b.evEns3.foldMedian, time_median_miss: b.evEns3.timeMedian, decision: ens3Win ? 'keep' : 'drop', note: `fold ${fmt(b.evEns3.foldMedian)}, time ${fmt(b.evEns3.timeMedian)}` },
  ];
}
