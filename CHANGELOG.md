# Changelog — Token Launch Radar

## Uncertainty intervals (1 Dec 2026) — conformal 80% P10–P90 on every implied value

Display, not a model change: the shipped model, the point estimates
and the ranking are untouched (fresh build vs the pre-interval board:
0 non-interval field changes across 198 rows). Every row now carries
its honest range, computed in the pipeline (`lib/intervals.ts`,
normalised split-conformal per age band from the shipped model's
5-fold residuals, q = 1.271) and only displayed by the dashboard: a
P10–P90 board column as multiples of implied with a high/med/low
label, the full interval in dollars on each intel page, and the method
+ band table on the Model page. Coverage, measured honestly:
**80.0% in-sample, 80.0% blind (5-fold, leave-one-out)** — per band
75–90%. Widths follow the diagnosis: <1y ×279 and unknown ×207, 1–2y
×24; median width across the board ×76.4. A plain per-band quantile
was tried first and rejected (2–3y came out wider than <1y despite a
smaller SD — noisy order statistics at n=10–29). Byte budget held:
dashboard source 64,684 → **64,768 bytes** (cap 65,536), paid for by
trimming comments, prose and five dead CSS rules; no v5 feature
removed. Screenshots replaced (1-board, 2-entity, 3-model). Tests
45/45 (4 new). Nothing was pushed or submitted.

## Young-comps diagnostic (1 Dec 2026) — why young comps are hard to value

Research, not a release: no model change, no dashboard change, no
submission. The v6 finding — test sets get harder as they get younger —
was traced to its sources with `scripts/young-comps-diagnosis.ts` (full
report in `docs/YOUNG-COMPS.md`, summary in `docs/VALIDATION.md`).

**Findings.** The "young comps are hard" framing was imprecise: the hard
groups are <1y comps (n=10, fold median ×7.05, residual SD 0.944) and
unknown-age comps (n=22, fold median ×5.11 — the worst group), while 1–2y
comps are among the easiest to fit (×2.29, SD 0.534). TVL instability is
dead as an explanation (young TVL is calmer: |change_7d| median 6.1% vs
10.5%). The real effects: a systematic young hype premium (+0.339 log,
×2.18, t=2.52 — but small vs noise and unshippable, every correction has
already lost); unknown-age comps as a distinct worst population whose
lumping into "old" erases the young-vs-old gap; and outliers — the top 3
young comps hold 55% of young residual sum-of-squares, and dropping just
bitway-earn (r=+2.215, ×164 miss) closes the fold mean gap entirely. No
available field explains the residual: the only screen is a mechanical
artifact (log mcap vs its own residual) plus chain×young, whose two forms
both lose the gate decisively. **Scoreboard: 28 value candidates lost vs
0 won.** Recommendation recorded: stop digging the model; the data that
could fix <1y/unknown pricing is not in the 10 snapshot fields. v4
remains the counting entry; nothing was pushed or submitted.

## v6 investigation (1 Dec 2026) — the age regimes, tested fairly and dropped

v6 is an investigation, not a release: no model change, no dashboard
change, no submission. The v5 lead — two age regimes (<2y vs ≥2y),
best fold ever (×2.69) but a time-split tie by construction — was
re-tested with a fair time split. The diagnosis proved the v5 tie
was an artifact (0 young comps in the pre-2024 train set). A cutoff
scan found exactly one testable cutoff in this snapshot,
**2025-10-01** (train 58: young 17, old 41; test 10, all young),
chosen from counts before any error number was seen.

**Result: DROP, all cutoffs.** The pre-registered 2y hypothesis
fails its gate (fold ×2.69 WIN, time ×7.13 LOSE vs baseline ×6.80,
LOO ×2.74 OK). The 2.5y/3y variants win the median on the fold and
on two time splits — but only 3–4 of 10–16 test comps improve, the
mean log-error is worse on every time split, within-3x is worse or
tied everywhere, and 3y loses the 2025-04 split outright (×3.50 vs
×2.80). The Chow test finds no significant slope difference
(t=−0.57) and only a borderline level difference (t=1.85). The
genuine finding is about the data: the youngest comps are far
harder to price (median miss ×6.80 for the 10 youngest vs ×2.03–
2.23 for older test sets), and no separate line fixes it. Full
numbers in `docs/VALIDATION.md` ("v6 age-regime investigation");
reproduce with `scripts/age-regime-diagnosis.ts`,
`scripts/age-regimes-v6.ts`, `scripts/age-regimes-v6b.ts`,
`scripts/age-regimes-v6c.ts`. `ageRegimeBuild` gained optional
`(cutYears=2, minN=15)` parameters (defaults preserve v5 behaviour);
fresh build is byte-identical to v5 (dossier 432,760 bytes),
`npm test` 41/41. **v4 remains the counting entry; nothing was
pushed or submitted.**

## v5 (1 Dec 2026) — the hunter's tool around the same model, and a failed submission gate

The v5 hypothesis was that the fitting machinery itself — robust
fitting, an interaction, learned shrinkage, a ratio target, separate
young/old regimes, a median-bias calibration, a fitted launch-odds
model — would beat the v3 model. **None did.** All nine value
hypotheses and all seven logistic odds variants lost on the two
held-out tests, so v5 ships the v3 value model and the v3 odds
unchanged for the third version running — and records every loss in
`docs/VALIDATION.md`, including the age-regime lead that is a time
tie by construction and the reason the logistic odds collapse on the
time split. What v5 changes is the hunter system, the responsive
dashboard and the engineering around the fit.

**Submission gate (§11.7–§11.8): FAILED.** The mock-judge is 3 wins
and 2 ties (≥4 needed), and no hypothesis won — so under the
megaprompt's own rules v5 must not be submitted. That is the rule
working as designed: it exists to stop a polish-only version from
spending a submission slot.

### Changed

- **Model: unchanged.** `log10(FDV) = 3.194 + 0.498 × log10(TVL)` on 90
  comps; 5-fold ×2.92, LOO ×2.96, time-split ×2.23; odds age-band 75%
  band weight (Brier 0.155/0.131, log-loss 0.483/0.438). Board 198
  rows, 32 FARM / 57 THIN / 109 SKIP, watchlist 40/40.
- **Hunter system (§6):** Hunt Score 0–100 (value 40%, odds 25%,
  momentum 20%, risk 15%, weights fixed a priori) with the ranking
  check stated honestly — it does **not** separate FARM from SKIP
  cleanly (lowest FARM 19.2, highest SKIP 38.4; Spearman 0.577);
  a flip condition for all 57 THIN rows; a gas break-even for all 32
  FARM rows (31 of 32 survive doubled gas); launch candidates by
  distance to the 5 nearest comps with the separation check (comps
  0.66 vs board 0.72); a 10-kind signal taxonomy (45 signals; three
  kinds fire zero times and say so); a hunt page (`#/hunt`) and a
  watchlist page (`#/watchlist`).
- **Architecture:** three layers — `lib/radar.ts` is orchestration
  only (183 lines); the gate in `lib/gating.ts`, the v5 builders in
  `lib/candidates.ts`, all regression in `lib/regress.ts`, the odds
  splits in `lib/odds-eval.ts`, the graph in `lib/graph.ts`, the
  signals in `lib/signals.ts`, the hunter system in `lib/hunt.ts`,
  the intel assembly in `lib/intel.ts`; 19 modules, no logic file
  over 300 lines, zero dead code.
- **Efficiency:** build 2.37 s (v4: 3.87 s) — screening skips LOO
  (only the shipped model reports it) and the odds evaluation
  prepares each training set once instead of rescanning it per test
  row (identical numbers, verified by a byte-identical `board.json`
  against the v4 baseline). Dossier 432,760 bytes (v4: 488,058) —
  three JPEG screenshots at quality 70. Dashboard 64,684 bytes:
  under the 65,536-byte kit cap, **over the ≤58,000 stretch target**
  (recorded in `docs/VALIDATION.md`).
- **Dashboard:** hunt + watchlist routes; the board becomes cards at
  360px with no horizontal scroll (proof: `docs/responsive-360.jpg`);
  a light theme (persisted); a one-tap FARM-only filter; a
  copy-summary button on every intel page; v5 candidate and logistic
  odds tables on the model page; gas break-even per FARM row; one
  shared `tbl()` table builder. All v4 features kept.
- **Tests:** 41 tests (v4: 24) — new `test/candidates.test.ts` and
  `test/hunt.test.ts`; the v5 combined spec wins both tests on the
  synthetic fixture (and ships there), while on the real snapshot it
  loses, which is exactly what the gate is for.
- **Docs:** new `docs/SIGNALS.md`, `docs/HUNT.md`, `docs/ATM.md`
  (competitive research: nine assigned repos + five new ones),
  `docs/LIVE-BACKEND.md` + `live/` (optional 15-minute poller, delta
  feed, 5-rule alerts — stdlib only, never imported by the pipeline).
- **Screenshots:** 1-board, 2-hunt, 3-graph at quality 70
  (274,696 bytes raw); the 360px card proof lives in `docs/` because
  the kit requires a short side ≥800. The old 2-entity shot is gone.

## v4 (1 Dec 2026) — the Arkham-level tool around the same model

The v4 hypothesis was that the comps, the curve shape, chain
concentration, the growth exponent, category × chain pooling, an
ensemble, chain effects on the odds, or gas sensitivity would beat the
v3 model. **None did.** All eight hypotheses lost on the two held-out
tests, so v4 ships the v3 value model and the v3 odds unchanged — and
records every loss in `docs/VALIDATION.md`. What v4 changes is the
engineering and the dashboard around the fit, and the size of the
artifact.

### Changed

- **Model: unchanged.** `log10(FDV) = 3.194 + 0.498 × log10(TVL)` on 90
  comps; 5-fold ×2.92, LOO ×2.96, time-split ×2.23; odds age-band 75%
  band weight (Brier 0.155/0.131, log-loss 0.483/0.438). Board 198
  rows, 32 FARM / 57 THIN / 109 SKIP, watchlist 40/40.
- **Modules:** `lib/radar.ts` (1,154 lines) split into 11 modules
  (`snapshot`, `comps`, `fit`, `odds`, `lanes`, `farm`, `validate`,
  `board`, `report`, `radar`, `types`, `util`); no logic file over 400
  lines.
- **Tests + CI:** 24 tests in `test/` (`node:test`, stdlib only) with a
  synthetic snapshot fixture; `package.json` scripts (`test`, `build`,
  `check`, `shot`); `.github/workflows/ci.yml` runs test + check on
  every push. `scripts/check.mjs` enforces the dashboard byte budget,
  the no-network rule, the tests and byte-identical double runs.
- **Dashboard:** hash routing (`#/board`, `#/protocol/<slug>`,
  `#/chain/<name>`, `#/category/<name>`, `#/graph`, `#/flows`,
  `#/signals`, `#/lanes`, `#/live`, `#/model`); entity intel pages
  with "why this rank", labels, farm timeline and graph neighbours;
  relation graph (198 nodes, 699 edges); TVL flows; 9 derived labels;
  20 outlier signals; chain and category pages; saved views and
  persistent compare in `localStorage`; keyboard shortcuts (`/`, `f`,
  `c`, `1–4`, `Esc`); fuzzy search, ARIA roles, mobile layout.
- **Dossier:** 629,930 → **488,058 bytes** (−22%), under the 550,000
  target — three JPEG screenshots at quality 78 (320,640 bytes raw)
  instead of PNGs. Dashboard source 58,572 bytes, under the 65,536
  cap; the model-card comment at the top of `app.js` is inside what
  the judge reads, and its numbers were verified against the run.
- **Gas sensitivity (§5.8):** FARM count is 32 at gas ×0.5, ×1 and
  ×1.5 — gas decides the thin rows, not the farm rows.
- **Docs:** `docs/LIMITATIONS.md` (the §3 audit, C1–C10/U1–U12),
  `docs/ENTITIES.md`, `docs/GRAPH.md`; `VALIDATION.md` gains the v4
  verdict, all v4 candidate tables, the gas table and the v4 mock-judge.
- **One real bug fixed by the tests:** `farmTimeline` could place the
  last weekly action past the hold day (60 days → day 63); it is now
  clamped to the hold day. The plan's hours and gas actions are
  untouched, so the board is unaffected.

### Tested and dropped (with numbers in `docs/VALIDATION.md`)

- Quadratic curve (×3.73/×2.23), piecewise curve (×3.43/×2.33).
- Chain-concentration terms logn (×3.27/×2.20) and invn (×3.32/×2.10).
- Growth exponents 1 (×3.00/×2.23), 1.5 (×2.97/×2.23), 2.5 and 3
  (fold tie, time ×2.24).
- Pooled category × first-chain offsets k=5/10/20 (best ×2.97/×2.23).
- Three-model ensemble, fixed equal thirds (×3.07/×2.14).
- Comps ablations: no-gecko (identical set), no-badcat (×3.02/×2.72),
  no-version (×3.02/×2.23), ratio-wide (×3.05/×1.84), no-ratio
  (×3.77/×1.84).
- Odds chain effects: single- vs multi-chain (wins fold, loses time),
  Ethereum-first-chain (loses fold, wins time).

### Unchanged

- Value model, odds, validation headline numbers, $100/h FARM bar,
  11-step farm plans, board size (198 rows), watchlist coverage
  (40/40), verdicts (32/57/109).

### Not submitted yet

v4 is built and verified but **not submitted**: per §11 of the v4
megaprompt, resubmission needs the user's approval because validation
did not improve in the majority of metrics — it is identical. The
mock-judge in `docs/VALIDATION.md` says v4 wins 3–0 with 2 ties on the
judge's five criteria, and that the +3.19-point gap to the Top 10 is
unlikely to close on dashboard and polish alone.

## v3 (30 Nov 2026) — the honest iteration

The v3 hypothesis was that partial pooling, an ensemble, winsorized
growth and hazard-shaped seasoning would beat the v2 model. **They did
not.** Every value-model candidate lost or tied at least one held-out
test, so v3 ships the v2 value model unchanged — and records the losses
instead of hiding them. That is the whole point of the gating rule.

### Changed

- **Launch odds:** age-band weight 50% → **75%** (25% shrunk toward the
  global rate). The only v3 candidate that won on all four numbers:
  Brier 5-fold 0.157 → 0.155, time-split 0.137 → 0.131; log-loss 0.489 →
  0.483 and 0.454 → 0.438. Verdicts move 37/60/101 → 32/57/109
  (FARM/THIN/SKIP) because young protocols' odds fall and old ones' rise.
- **Four lanes instead of three:** the 402 set-aside protocols split into
  348 token-adjacent and 54 exchange products. Total still 758.
- **Farm economics:** every row now shows a break-even farmer share and
  a break-even implied value, plus a snapshot-only risk score (LOW/MEDIUM/
  HIGH, 19/126/53 rows). Gas per action is stated per chain (Ethereum $9,
  Solana $1, most L2s $2).
- **Dashboard:** dark pro-terminal theme; compare mode (up to 3
  protocols side by side); CSV export of the filtered board; sort by
  break-even share and by risk; verdict filter; SVG odds/hazard chart;
  odds tests now show log-loss beside Brier.
- **Second placebo:** label permutation (FDV labels rotated 37 places)
  collapses the model to ×3.52, joining the noise control (×3.35) as a
  placebo that fails as it must.
- **Docs:** `docs/` added — `ARCHITECTURE.md`, `MODEL.md`,
  `VALIDATION.md`, `DATA.md` — plus this changelog and
  `CONTRIBUTING.md`.

### Tested and dropped (with numbers in `docs/VALIDATION.md`)

- Pooled category offsets k=5 (×3.04/×2.33), k=10 (×2.92/×2.21 — fold
  is a tie, not a win), k=20 (×3.05/×2.22).
- Ensemble, half global + half pooled k=10 (×3.05/×2.22).
- Winsorized growth at comps p5/p95 (fold an exact tie with the base).
- Hazard-shaped seasoning (wins time ×2.09, loses fold ×3.07).
- Category odds, category × age odds, sample-size shrinkage odds,
  25% band-weight odds.

### Unchanged

- Value model, validation headline numbers (5-fold ×2.92, LOO ×2.96,
  time-split ×2.23), $100/h FARM bar, 11-step farm plans, board size
  (198 rows), watchlist coverage (40/40).

## v2 (30 Nov 2026) — the +7.18 point iteration

- Every value term kept only if it passes two held-out tests (5-fold
  and older-to-newer time-split); noise control added.
- Launch odds age-band only, half-shrunk toward the global rate;
  category odds dropped.
- All 758 protocols accounted for in three lanes.
- Farm verdicts priced per hour of active work (11-step plans, $100/h
  bar); 37 FARM / 60 THIN / 101 SKIP.
- Integrity strip on the dashboard; tab for all 758 protocols, live
  tokens, and model tests.
- Validation: 5-fold ×3.21 → ×2.92, LOO ×3.25 → ×2.96, time-split
  ×2.67 → ×2.23.
- Leaderboard: rank 12,325 (84.79%) → **3,424 (91.97%)**.

## v1 (29 Nov 2026) — the first entry

- Global log-log curve, growth and seasoning terms, 7-step farm plans.
- Board 198 rows, 40/40 watchlist; 18 FARM / 95 THIN / 85 SKIP.
- Leaderboard: rank 12,325 of 23,360, judge win rate 84.79%.
