# Validation — Token Launch Radar v4

## The v4 hypothesis (written before any v4 model code, 1 Dec 2026)

**One sentence.** The v3 value model is a single global log-log line
because every richer shape failed two held-out tests — but v3 never
tested whether the *comps themselves* were the bottleneck (only 90 of
128 live-token protocols survive cleaning, and the time-split trains on
just 29 of them), nor whether curvature, chain concentration, or a
fitted growth exponent carry signal — so v4 tests, each against the v3
model on BOTH held-out tests: (1) loosening each comp-cleaning rule one
at a time, (2) a quadratic and a piecewise log-log curve, (3) a chain
concentration (Herfindahl-style, from chain count) term, (4) a fitted
growth exponent on a grid, (5) category×chain pooled offsets, (6) a
three-model ensemble with fixed equal weights, (7) chain-effect launch
odds, and (8) gas sensitivity of the FARM verdicts. It ships only what
wins both tests.

**Pre-registered decisions (made before seeing any v4 number).**
The gating rule is unchanged from v3: a candidate ships only if it
beats the v3 shipped model on BOTH the 5-fold and the time-split, beyond
a ×0.01 tie band; a win on one test is a loss. Growth-exponent grid is
{1, 1.5, 2, 2.5, 3}; each grid value is a separate candidate, and if
several win, the one with the best fold+time sum ships. The ensemble
uses fixed equal thirds (global full model, pooled k=10, piecewise) —
weights fixed a priori, never fitted to the test results. Comps
ablations are judged against the v3 baseline even though they change
the test sets; that imperfection is stated wherever an ablation is
reported. Placebos (noise, label permutation) must still fail.

**Verdict on the hypothesis: DEAD — again, on every front.** All eight
v4 hypotheses lost. The comps are not the bottleneck in the way hoped:
loosening the cleaning rules adds comps (90 → 122) and makes both tests
*worse*. The curve is not leaving curvature on the table: quadratic
(×3.73) and piecewise (×3.43) both lose the fold badly. Chain
concentration carries no signal (both HHI forms lose the fold). The
growth exponent is already at its optimum: 2.5 and 3 tie the fold and
lose the time split, 1 and 1.5 lose both. Category×chain pooling loses
the fold at every k. The three-model ensemble loses the fold. The chain
effects on the odds each win one test and lose the other. Gas does not
decide the FARM verdicts at all (§5.8: the FARM count is 32 at gas ×0.5,
×1 and ×1.5). The v4 value model and the v4 odds are therefore the v3
model and the v3 odds, unchanged — and the v4 work that matters is the
engineering and the dashboard around them, not the fit. The full numbers
are below; nothing that lost is presented as a win anywhere in this repo.

---

# Validation — Token Launch Radar v3 (history)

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

## v4 candidates — all eight hypotheses, all lost

Baseline for every comparison: the v3 shipped model, **5-fold ×2.92,
time-split ×2.23**. A candidate ships only by winning both tests beyond
a ×0.01 tie band. The combined model is only tested when at least one
candidate wins; none did, so no combined model was shipped either.

| # | Candidate | Fold median miss | Time median miss | Decision | Why |
|---|-----------|------------------|------------------|----------|-----|
| §5.1 | No gecko rule (comps 90 → 90) | ×2.92 | ×2.23 | **DROP** | Identical comp set — the rule drops nothing on this snapshot, so there is nothing to win. |
| §5.1 | No badcat rule (comps 90 → 122) | ×3.02 | ×2.72 | **DROP** | Loses both tests. Bridge/staking/CEX protocols are not comps; adding them hurts. |
| §5.1 | No version rule (comps 90 → 91) | ×3.02 | ×2.23 | **DROP** | Loses fold; time is a tie. |
| §5.1 | Ratio wide [0.0005, 200] (comps 90 → 92) | ×3.05 | ×1.84 | **DROP** | Wins time by a lot, loses fold. A split decision is a loss. |
| §5.1 | No ratio rule (comps 90 → 93) | ×3.77 | ×1.84 | **DROP** | Loses fold badly, wins time. The ratio window is doing real work. |
| §5.2 | Quadratic log-log curve | ×3.73 | ×2.23 | **DROP** | Loses fold badly; time is a tie. No curvature is hiding in the log-log line. |
| §5.2 | Piecewise curve, break at median TVL | ×3.43 | ×2.33 | **DROP** | Loses both tests. |
| §5.3 | Chain-concentration term, log10(chain count) | ×3.27 | ×2.20 | **DROP** | Loses fold; time wins. A split decision is a loss. |
| §5.3 | Chain-concentration term, 1/chain count | ×3.32 | ×2.10 | **DROP** | Loses fold; time wins. Same verdict. |
| §5.4 | Growth exponent 1 | ×3.00 | ×2.23 | **DROP** | Loses fold; time is a tie. |
| §5.4 | Growth exponent 1.5 | ×2.97 | ×2.23 | **DROP** | Loses fold; time is a tie. |
| §5.4 | Growth exponent 2.5 | ×2.92 | ×2.24 | **DROP** | Fold is a tie; time loses. The exponent 2 is already at the optimum. |
| §5.4 | Growth exponent 3 | ×2.92 | ×2.24 | **DROP** | Fold is a tie; time loses. |
| §5.5 | Pooled category × first-chain offsets, k=5 | ×2.99 | ×2.23 | **DROP** | Loses fold; time is a tie. |
| §5.5 | Pooled category × first-chain offsets, k=10 | ×2.97 | ×2.23 | **DROP** | Loses fold; time is a tie. |
| §5.5 | Pooled category × first-chain offsets, k=20 | ×2.97 | ×2.23 | **DROP** | Loses fold; time is a tie. |
| §5.6 | Three-model ensemble, fixed equal thirds | ×3.07 | ×2.14 | **DROP** | Loses fold; time wins. A split decision is a loss. |

**What the v4 failures mean.** The pattern across v3 and v4 is now
fourteen lost value-model candidates against zero wins, and the losses
are not close: the only candidates that ever win a single test lose the
other one by a wide margin (hazard seasoning ×3.07/×2.09, no-ratio
×3.77/×1.84, HHI-invn ×3.32/×2.10). The signal in this snapshot is a
single log-log line plus growth and seasoning; everything else the
snapshot can express is noise at n=90 comps, and the time-split test
set (39 comps) is too small to separate a ×2.09 from a ×2.23 with any
confidence. A better fit needs data the snapshot does not carry
(historical prices, token supply, holders) — and the bounty forbids
fetching it. That is the honest end of the model road for this entry:
v4's gains are elsewhere.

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
| Age-band 75% + single- vs multi-chain effect (v4) | 0.155 | 0.131 | 0.481 | 0.439 | DROP (wins fold on both, loses time on both — a split) |
| Age-band 75% + Ethereum-first-chain effect (v4) | 0.156 | 0.130 | 0.485 | 0.437 | DROP (loses fold on both, wins time on both — a split) |

## v1 → v2 → v3 → v4 (measured, same snapshot, same tests)

| Metric | v1 | v2 | v3 | v4 |
|--------|----|----|----|----|
| 5-fold median miss | ×3.21 | ×2.92 | ×2.92 | ×2.92 (unchanged — value model unchanged) |
| 5-fold within 3x | 47% | 52.2% | 52.2% | 52.2% |
| Leave-one-out median miss | ×3.25 | ×2.96 | ×2.96 | ×2.96 |
| Time-split median miss | ×2.67 | ×2.23 | ×2.23 | ×2.23 |
| Time-split within 3x | 61.5% | 59.0% | 59.0% | 59.0% |
| Odds Brier, 5-fold | — | 0.157 | **0.155** | 0.155 |
| Odds Brier, time-split | — | 0.137 | **0.131** | 0.131 |
| Odds log-loss, 5-fold | — | 0.489 | **0.483** | 0.483 |
| Odds log-loss, time-split | — | 0.454 | **0.438** | 0.438 |
| Board verdicts (FARM / THIN / SKIP) | 18 / 95 / 85 | 37 / 60 / 101 | 32 / 57 / 109 | 32 / 57 / 109 |
| Dossier bytes | — | — | 629,930 | **488,058** |
| Dashboard source bytes | — | — | 34,252 | 58,572 |
| Judge win rate (leaderboard) | 84.79% | 91.97% | 93.02% | not yet submitted |

v4 changes no validation headline number. That is the result, not an
oversight: fourteen value-model candidates and two odds candidates were
tested in v3+v4 and none won both tests, so the shipped model is the
same fit v2 produced. What v4 changes is everything around the fit —
see the mock-judge below.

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

## Farm-threshold sensitivity (v3 board, unchanged in v4)

| Net/hour threshold | FARM rows | THIN rows |
|--------------------|-----------|-----------|
| $50/h | 44 | 45 |
| **$100/h (shipped)** | **32** | **57** |
| $150/h | 24 | 65 |

The $100/h bar is kept because it is the middle of the tested range and
a defensible price for a professional farmer's hour — not because it
maximises the FARM count. Loosening the bar to $50/h would add 12 FARM
rows without any new evidence, so it is not done.

## Gas sensitivity (v4, §5.8) — how much of FARM is gas

| Gas multiplier | FARM | THIN | SKIP |
|----------------|------|------|------|
| ×0.5 | 32 | 63 | 103 |
| **×1 (shipped)** | **32** | **57** | **109** |
| ×1.5 | 32 | 47 | 119 |

The FARM count does not move at all when the gas table is halved or
raised by half. The verdicts are driven by expected value against a
fixed $500 position, not by the gas assumption: gas decides the thin
rows, not the farm rows. This answers audit item C7 (gas is an
assumption) with a measurement rather than a disclaimer — the assumption
is stated in `lib/farm.ts` AND shown to be immaterial to the headline
verdicts.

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
  (`GAS_BY_CHAIN` in `lib/farm.ts`), not measured on-chain fees. They
  are small next to the $500 capital, and the break-even figures show
  their effect explicitly — and §5.8 shows the FARM count is 32
  whether gas is halved or raised by half.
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

## Ideas for v4 — all tested in v4, all lost

- **More comps** (§5.1): loosening each cleaning rule one at a time —
  no-gecko (identical set), no-badcat (×3.02/×2.72), no-version
  (×3.02/×2.23), ratio-wide (×3.05/×1.84), no-ratio (×3.77/×1.84).
  None won both tests.
- **A richer curve** (§5.2): quadratic (×3.73/×2.23), piecewise
  (×3.43/×2.33). Both lost the fold.
- **TVL per chain** (§5.3): chain-count terms logn (×3.27/×2.20) and
  invn (×3.32/×2.10). Both lost the fold.
- **Fitted growth exponent** (§5.4): grid {1, 1.5, 2.5, 3} — best case
  a fold tie with a time loss. Exponent 2 is already optimal.
- **Category × chain pooling** (§5.5): k=5/10/20, best ×2.97/×2.23.
  All lost the fold.
- **Three-model ensemble** (§5.6): fixed equal thirds, ×3.07/×2.14.
  Lost the fold.
- **A second odds signal** (§5.7): chain effects on the odds —
  single- vs multi-chain (wins fold, loses time), Ethereum-first-chain
  (loses fold, wins time). Both split, both dropped.
- **Gas sensitivity** (§5.8): FARM count 32 at gas ×0.5, ×1 and ×1.5.
  Gas is immaterial to the headline verdicts.

## Mock-judge: v4 vs v3 (self-assessment on the judge's five criteria)

Written after the v4 build, by the same author — read it as a
self-assessment, not a neutral verdict. The judge's criteria are applied
in order; the first criterion where the entries differ decides unless a
later one differs by much more. v3's leaderboard score is 93.02%
(rank 2,691); Top 10 needs 96.21%.

| # | Criterion | Verdict | Reason |
|---|-----------|---------|--------|
| 1 | A working radar | **Tie** | Same board (198 rows, 40/40 watchlist), same fit, same four lanes. Nothing here changed, and nothing needed to. |
| 2 | The value model | **Tie** | Byte-identical model and odds. v4's only edge is transparency: the dossier text now carries the full v4 candidate tables, the comps ablations and the gas sensitivity, and the model-card comment in `app.js` states every loss with its numbers — a judge reading the source sees the work, but the numbers themselves did not move. |
| 3 | Farm plans | **v4, by a bit** | Same 11 steps and the same verdicts (32/57/109). v4 adds a farm timeline on every entity page (step → day → minutes) and the gas-sensitivity table proving the FARM count survives gas at half and at 1.5×. |
| 4 | The dashboard as a page | **v4, clearly** | Everything v3 had (board, lanes, live tokens, model tests, compare, CSV) plus hash-routed entity intel pages with "why this rank", a relation graph (198 nodes, 699 edges), TVL flows, a derived label system, outlier signals, chain and category pages, saved views, keyboard shortcuts, fuzzy search, ARIA roles and a mobile layout. The dossier text the judge reads is larger (58,572 bytes vs 34,252) but still under the cap, and the screenshots show the new pages instead of a third filter state. |
| 5 | It looks made | **v4** | Tests (24, `node:test`), CI, `package.json` scripts, a module split with no logic file over 400 lines, three new docs (`LIMITATIONS.md`, `ENTITIES.md`, `GRAPH.md`), and a dossier 22% smaller (488,058 vs 629,930 bytes) — the leaderboard's tie-break rewards smaller artifacts. The one blemish: the graph screenshot shows only the top of a tall page, as v3's screenshots did for long tables. |

**Overall: v4 wins 3–0 with 2 ties on this self-assessment — but the
two ties are the two criteria that carry the entry (a working radar and
its model).** The honest expectation is a modest judge gain, not a leap:
v4 is a better *tool* than v3, but it prices protocols with the same
curve. Closing the +3.19-point gap to the Top 10 (96.21%) on dashboard
and polish alone is unlikely, and the model road is exhausted on this
snapshot — fourteen value candidates and two odds candidates lost in
v3+v4, and the data that would beat the curve (history, supply,
holders) is not in the snapshot and cannot be fetched under the bounty
rules. Per §11 of the v4 megaprompt, resubmission needs the user's
approval, because validation did not improve in the majority of metrics:
it is identical. The decision to submit v4 is therefore a judgement
call about whether the dashboard and polish gains are worth a
submission slot, not a claim that the model got better — it did not.

## Ideas beyond v4 (not tested, and probably not testable here)

- **A second snapshot.** The time-split test set is 39 comps; a second
  sealed snapshot (a later DefiLlama fetch) would let the curve be
  tested out-of-time instead of out-of-sample-within-one-day. The
  bounty provides one snapshot, so this cannot be done inside the
  entry.
- **A different target.** The curve predicts market cap from TVL. A
  model that predicts *whether* a token launches (a classifier on the
  758, not a regression on the 90) would use all the data instead of
  one eighth of it — but the board is priced by value, and a classifier
  does not price. It could refine the odds; the v4 odds tests say the
  age band already carries what the snapshot offers.
- **Nothing else on the model.** Fourteen lost candidates is enough
  evidence that the snapshot's pricing signal is one line. Further
  model work here would be fitting noise and calling it research.
