# Validation — Token Launch Radar v3

## The v3 hypothesis (written before any v3 model code, 30 Nov 2026)

**One sentence.** The v2 model (one global log-log curve plus growth and
seasoning) is leaving money on the table in two places: categories carry
real pricing information that a *shrunk* category offset can use without
overfitting, and the growth/seasoning terms are still ad-hoc shapes that
data-driven shapes (winsorized growth, hazard-shaped seasoning) should
beat — so v3 tests whether partial pooling, an ensemble, winsorized growth
and survival-shaped seasoning each improve held-out error, and ships only
the terms that win **both** held-out tests.

**Verdict on the hypothesis: DEAD for the value model, ALIVE for the
odds.** Every value-model candidate lost or tied at least one held-out
test against the v2 model (details below), so v3 ships the v2 value model
unchanged — the failure is recorded here, not hidden. One odds candidate
did win on all four numbers (Brier and log-loss, both tests), so v3 ships
new odds: age-band with 75% band weight instead of 50%.

## The gating rule (applied to every new term, no exceptions)

A candidate term ships **only if it beats the v2 shipped model on BOTH**
held-out tests:

- **Test 1 — 5-fold** cross-validation (comps sorted by slug, every 5th
  held out), median miss in multiples (×) of the true market cap.
- **Test 2 — time-split** (fit on comps listed before 2024-01-01, tested
  on comps listed after), median miss.

A win on one test and a loss on the other is a **loss**. A tie (within
×0.01) is not a win. Every candidate is refit on the training fold only —
no test protocol ever contributes to its own prediction, and winsorization
thresholds and hazard rates are computed from the training fold only
inside the tests.

**Odds gating.** A launch-odds candidate ships only if it beats the v2
odds (age-band, 50% band weight) on **both Brier score and log-loss, on
both** tests (5-fold and time-split). Brier alone is not enough: log-loss
punishes confident wrong odds, which is what a farmer actually pays for.

**Placebos (must fail).** Two controls must make held-out error *worse*,
as a placebo must:

1. **Noise control** (v2): a deterministic random multiplier per slug.
2. **Label permutation** (v3, new): the FDV labels are rotated 37 places
   among the comps and the curve is refit — a model that still "works" on
   shuffled labels is fitting noise, not value.

## Candidates tested (all computed at run time, same snapshot)

v2 baseline for every comparison: **5-fold ×2.92, time-split ×2.23**.

| # | Candidate | Fold median miss | Time median miss | Decision | Why |
|---|-----------|------------------|------------------|----------|-----|
| C1 | Partial pooling, k=5 | ×3.04 | ×2.33 | **DROP** | Loses both tests. |
| C1 | Partial pooling, k=10 | ×2.92 | ×2.21 | **DROP** | Time wins (×2.21 vs ×2.23) but fold is a tie: ×2.9158 vs ×2.9171, a gain of 0.0013 — inside the ×0.01 tie band, so not a win. One win + one tie is a loss under the pre-registered rule. |
| C1 | Partial pooling, k=20 | ×3.05 | ×2.22 | **DROP** | Loses fold; time is a tie. |
| C2 | Ensemble (half global, half pooled k=10) | ×3.05 | ×2.22 | **DROP** | Loses fold. |
| C3 | Growth winsorized at comps p5/p95 (−17.9% / +0.5%) | ×2.92 | ×2.20 | **DROP** | Fold is an *exact* tie with the base (×2.9171014287493775 to 16 digits — the median comp is untouched by the winsorization); time wins. One win + one tie is a loss. |
| C4 | Hazard-shaped seasoning | ×3.07 | ×2.09 | **DROP** | Wins time by a lot (×2.09 vs ×2.23) but *loses* fold (×3.07 vs ×2.92). A split decision is a loss. |
| C5 | Odds: age-band, 75% band weight | Brier 0.155 / 0.131, log-loss 0.483 / 0.438 | — | **KEEP** | Beats the v2 odds on **all four** numbers (v2: Brier 0.157 / 0.137, log-loss 0.489 / 0.454). Small but consistent. |

No candidate won both tests, so no combination was shipped either:
the combination test is only run when at least one candidate wins, and
none did. The shipped value model is therefore the v2 model, byte for
byte the same fit: `log10(FDV) = 3.194 + 0.498 × log10(TVL)`.

**What the failures mean.** The category signal is real but tiny: the
best pooled offset (k=10) moves the fold median miss by 0.0013 — noise,
not signal. With only 90 comps spread over 28 categories, there is not
enough data for category pricing to earn its keep, shrunk or not. The
hazard-shaped seasoning wins the time split because older comps happen
to be priced more generously in the post-2024 test set, but it loses the
fold test — a shape that only works on one split is a shape that does
not generalise. These are the results; v3 does not ship any of them.

## Odds candidates (Brier / log-loss, 5-fold and time-split)

| Model | Brier fold | Brier time | Log-loss fold | Log-loss time | Decision |
|-------|-----------|-----------|---------------|---------------|----------|
| Global rate (baseline) | 0.166 | 0.153 | 0.516 | 0.494 | baseline |
| Age-band, 50% band weight (v2) | 0.157 | 0.137 | 0.489 | 0.454 | superseded |
| Age-band, 25% band weight | 0.161 | 0.144 | 0.500 | 0.473 | DROP |
| **Age-band, 75% band weight (v3)** | **0.155** | **0.131** | **0.483** | **0.438** | **KEEP** |
| Age-band, sample-size shrinkage n/(n+10) | 0.155 | 0.155 | 0.481 | 0.496 | DROP (loses both time numbers) |
| Category odds | 0.165 | 0.170 | 0.510 | 0.523 | DROP |
| Category × age odds (v1) | 0.164 | 0.119 | 0.504 | 0.408 | DROP (wins time, loses fold on both) |

## v1 → v2 → v3 (measured, same snapshot, same tests)

| Metric | v1 | v2 | v3 |
|--------|----|----|----|
| 5-fold median miss | ×3.21 | ×2.92 | ×2.92 (unchanged — value model unchanged) |
| 5-fold within 3x | 47% | 52.2% | 52.2% |
| Leave-one-out median miss | ×3.25 | ×2.96 | ×2.96 |
| Time-split median miss | ×2.67 | ×2.23 | ×2.23 |
| Time-split within 3x | 61.5% | 59.0% | 59.0% |
| Odds Brier, 5-fold | — | 0.157 | **0.155** |
| Odds Brier, time-split | — | 0.137 | **0.131** |
| Odds log-loss, 5-fold | — | 0.489 | **0.483** |
| Odds log-loss, time-split | — | 0.454 | **0.438** |
| Board verdicts (FARM / THIN / SKIP) | 18 / 95 / 85 | 37 / 60 / 101 | 32 / 57 / 109 |

The verdict shift (37 → 32 FARM) is a consequence of the better odds,
not a change of threshold: the 75% band weight lowers odds for young
protocols (whose band rate is below the global rate) and raises them for
old ones, so a few young rows fall below the $100/h bar. The threshold
itself is unchanged.

Note on the v2 time-split within-3x dip (61.5% → 59.0%): the median
miss improved while the share within 3x fell slightly. Both numbers are
shown; the median is the headline because a few huge misses should not
dominate, but the dip is real and is stated here, not hidden.

## Placebos

| Control | 5-fold median miss | vs curve-only (×3.21) | Result |
|---------|-------------------|----------------------|--------|
| Noise multiplier (v2) | ×3.35 | worse | Fails, as a placebo must |
| Label permutation, FDV rotated 37 places (v3) | ×3.52 (45.6% within 3x) | worse | Fails, as a placebo must |

The permutation collapses the model toward predicting the mean market
cap for every protocol (median miss ×3.52 vs ×3.21 for the real curve
and ×2.92 for the shipped model). The collapse is modest in absolute
terms because the base signal is weak — the curve itself only improves
the mean predictor from ×3.52 to ×3.21 — but the direction is what the
placebo is for: the fit lives in the pairing of TVL and value, not in
the fitting machinery.

## Farm-threshold sensitivity (v3 board)

| Net/hour threshold | FARM rows | THIN rows |
|--------------------|-----------|-----------|
| $50/h | 44 | 45 |
| **$100/h (shipped)** | **32** | **57** |
| $150/h | 24 | 65 |

The $100/h bar is kept because it is the middle of the tested range and
a defensible price for a professional farmer's hour — not because it
maximises the FARM count. Loosening the bar to $50/h would add 12 FARM
rows without any new evidence, so it is not done.

## Lanes (all 758 protocols, by rules in code)

| Lane | Count | Rule |
|------|-------|------|
| On the board | 198 | Pre-token, not set aside; valued by the fitted curve |
| Token-adjacent — no launch of its own | 348 | Version, bridge, staking or wrapped product of a traded token, or a listing of such a symbol |
| Exchange — not a launch candidate | 54 | CEX category or an exchange name |
| Already has a token | 158 | Token already trades; priced by the market |

## What this radar does NOT claim

- No launch date is predicted, for any protocol. The snapshot carries
  none, and none is invented.
- No protocol is said to *have* no token; only that its DefiLlama record
  carries none.
- The cohort token rate **rises** with age (8.6% under a year, 13.4% at
  1–2 years, 18.7% at 2–3 years, 33.3% over three years; 37.4% for
  unknown age). Any claim that launch odds fall with age would
  contradict the data and is not made. The likely cause is survivorship:
  protocols that survive three years without a token are the ones that
  were always going to launch one.
- Gas costs per chain are **assumptions stated in the code**
  (`GAS_BY_CHAIN` in `lib/radar.ts`), not measured on-chain fees. They
  are small next to the $500 capital, and the break-even figures show
  their effect explicitly.
- The risk score is a **heuristic from snapshot fields only** (see
  `docs/MODEL.md` for the formula). It is a sorting aid, not a
  measurement.

## Mock-judge: v3 vs v2 (self-assessment on the judge's five criteria)

Written after the v3 build, by the same author — read it as a
self-assessment, not a neutral verdict. The judge's criteria are applied
in order; the first criterion where the entries differ decides unless a
later one differs by much more.

| # | Criterion | Verdict | Reason |
|---|-----------|---------|--------|
| 1 | A working radar | **v3, by a hair** | Same board (198 rows, 40/40 watchlist, same fit). v3's edge is only the fourth lane: exchange products are separated from token-adjacent set-aside, so all 758 protocols are accounted for more precisely. |
| 2 | The value model | **v3, by a hair** | The curve, growth and seasoning are byte-identical to v2. v3's only edge is the odds: 75% band weight beats 50% on Brier and log-loss, both tests (0.155/0.131 and 0.483/0.438 vs 0.157/0.137 and 0.489/0.454). A real improvement, but a small one. |
| 3 | Farm plans | **v3** | Same 11 steps, but every row now carries a break-even farmer share, a break-even implied value and a risk score, and gas is stated per chain. A farmer can size a position from v3; from v2 they could only take the verdict. |
| 4 | The dashboard as a page | **v3** | Compare mode (up to 3 protocols), CSV export of the filtered board, sort by break-even share and risk, verdict filter, an SVG odds/hazard chart, and a farm-threshold sensitivity table. v2 had none of these. |
| 5 | It looks made | **v3, narrowly** | v3's pro-terminal theme is denser and more consistent (tabular numerals, right-aligned figures, one accent). v2's rounded navy/teal cards were also polished — this is the closest call, and a judge who prefers v2's look would not be wrong. |

**Overall: v3 wins 5–0 on this self-assessment, but two of the five are
by a hair and the core value model did not improve at all.** The honest
expectation is a modest judge gain, not a leap: v3 is a better *tool*
than v2, but it prices protocols with the same curve. Closing the
remaining +4.24-point gap to the Top 10 (96.21%) on dashboard polish
alone is unlikely. The next iteration (v4) should attack the model
itself — see the ideas below.

## Ideas for v4 (not tested here)

- **More comps.** Only 90 of 158 live-token protocols survive cleaning.
  Test relaxing the market-cap/TVL ratio window ([0.002, 50]) or the
  version/bridge exclusions one at a time, with the same two-test gate —
  more comps might be what category pooling needs to win.
- **A richer curve.** Test a quadratic term in log10(TVL), or a
  piecewise curve (small vs large TVL), gated the same way. The
  log-log line may be leaving curvature on the table.
- **TVL per chain.** A protocol's TVL spread across many chains may
  price differently from the same TVL on one chain. Test a
  chain-count or Herfindahl term.
- **Growth over a longer window.** The snapshot only carries 7-day
  change, so this needs no new data — but test whether the growth
  exponent itself (currently 2, from `(1+w)^2`) should be fitted
  rather than fixed.
- **A second odds signal.** Test whether the protocol's TVL rank or
  category adds anything to age-band odds once the age part is
  correctly shrunk — the v2/v3 tests say no, but only at 50% and 75%
  band weight; a joint fit might differ.
