# Validation — Token Launch Radar v5

## The v5 hypothesis (written before any v5 model code, 1 Dec 2026)

**One sentence.** Fourteen value candidates and two odds candidates
have lost in v3+v4, but every one of them kept the same shape — one
global log-log line fitted by ordinary least squares, with the
seasoning and growth terms bolted on — so v5 tests whether the
*fitting machinery itself* is the bottleneck: robust fitting, an
interaction, learned shrinkage, a ratio target, separate young/old
regimes, a median-bias calibration and a fitted launch-odds model,
each against the v3 model on BOTH held-out tests, and ships only what
wins both.

**Pre-registered decisions (made before seeing any v5 number).**
The gating rule is unchanged from v3: a candidate ships only if it
beats the v3 shipped model on BOTH the 5-fold and the time-split,
beyond a ×0.01 tie band; a win on one test is a loss, a tie is a
loss. Constants fixed a priori, never tuned to the results: Huber
c=1.345 with 50 IRLS iterations and a MAD scale; ratio shrinkage
k=5; the age-regime split at 2 years with a minimum of 15 comps per
regime; the logistic odds fitted by 500 fixed gradient steps
(lr 0.5, L2 λ=1); the era split at 2022. The ship priority is
pre-registered too: a winning v5 combined spec first, then the best
winning v5 standalone builder, then the v4 path, then v3. The
logistic odds ship only by winning all four odds numbers (Brier and
log-loss, both tests) against the v3 odds. Placebos (noise, label
permutation) must still fail. Screening evaluations skip the
leave-one-out loop — LOO is only reported for the shipped model — so
screening changes no reported number; the LOO figures in the table
below come from the experiment script, which computes them for every
candidate.

**Verdict on the hypothesis: DEAD — again, on every front, and the
closest call in the project's history is a tie.** All nine value
candidates lost. All seven logistic odds variants lost. The v5 value
model and the v5 odds are therefore the v3 model and the v3 odds,
unchanged for the third version running — and the v5 work that
matters is the hunter system, the responsive dashboard and the
engineering around them, not the fit. The full numbers are below;
nothing that lost is presented as a win anywhere in this repo.

---

## v5 candidates — all nine hypotheses, all lost

Baseline for every comparison: the v3 shipped model, **5-fold ×2.92,
time-split ×2.23, LOO ×2.96**. A candidate ships only by winning both
held-out tests beyond a ×0.01 tie band. No candidate won, so no
combined model was shipped either — the combined spec (Huber +
interaction, and Huber + age regimes) was tested as a follow-up and
lost too.

| # | Candidate | Fold median miss | Time median miss | LOO | Decision | Why |
|---|-----------|------------------|------------------|-----|----------|-----|
| §7.1 | Huber robust base curve (IRLS, c=1.345, MAD scale) | ×2.88 | ×2.26 | ×3.02 | **DROP** | Wins the fold, loses the time split. A split decision is a loss. |
| §7.2 | TVL × growth interaction (residual regression) | ×2.97 | ×2.15 | ×2.94 | **DROP** | Loses the fold, wins the time split. A split decision is a loss. |
| §7.3 | Pooled category offsets, EB shrinkage (k learned) | ×3.16 | ×2.40 | ×3.63 | **DROP** | Loses both tests. Learned shrinkage does no better than fixed k=10 did in v3 (×2.92/×2.21). |
| §7.4 | Category median mcap/TVL ratio (shrunk k=5) | ×4.52 | ×4.39 | ×4.97 | **DROP** | Loses both tests, badly. Pricing the ratio instead of the level destroys the fit. |
| §7.5 | Age regimes, split at 2y (separate full models) | **×2.69** | ×2.23 | ×2.74 | **DROP** | Wins the fold — the best fold ever recorded — and the LOO too, but the time test is a **tie by construction** (see below). A tie is a loss, so it does not ship. |
| §7.7 | Median-bias calibration (shift by median residual) | ×3.23 | ×2.12 | ×3.33 | **DROP** | Loses the fold, wins the time split. A split decision is a loss. |
| follow-up | Listing-era regimes, <2022 vs 2022+ | ×3.23 | ×2.22 | ×3.37 | **DROP** | Loses the fold; time is a tie. The testable cousin of the age regimes — and it fails, which is informative (see below). |
| follow-up | Huber + TVL × growth interaction | ×3.00 | ×2.19 | ×3.03 | **DROP** | Loses both tests. Combining the two single-test winners does not combine their wins. |
| follow-up | Huber + age regimes | ×2.92 | ×2.26 | ×2.88 | **DROP** | Fold is a tie, time loses. Huber removes exactly the benefit the age regimes had. |

### The age-regime finding — the strongest lead that does not ship

The age regimes are the only v5 candidate that ever led on two of
the three numbers: fold ×2.69 (52% within 3x, the best fold in the
project's history against the ×2.92 baseline) and LOO ×2.74 (against
×2.96). The time split reads ×2.23 — an exact tie with the baseline —
and the tie is **by construction, and was pre-registered as a
degeneracy before the numbers were seen**: the time-split training
set is the 29 comps listed before 2024, and **none of them is young**
(0 of 29 under 2 years), while 27 of the 39 test comps are young.
The young regime therefore never trains, the test falls back to the
global model, and the time test measures the global model against
itself. The fold test does not have this problem — every fold trains
on 20–24 young comps, above the pre-registered minimum of 15 — so
the fold win is informative and the time tie is uninformative, and
under the gate a tie is a loss either way. The candidate does not
ship, and is recorded here as the strongest unconfirmed lead.

Two follow-ups were run to test whether the fold win is really
about **age** and not something correlated with it:

- **Era regimes** (<2022 vs 2022+) split the same comps on listing
  era instead of age — and lose the fold (×3.23). If the age-regime
  win were about *when* a protocol listed, the era split would win
  too. It does not, so the win is about age, not era.
- **Huber + age regimes** (×2.92/×2.26) loses both: robust fitting
  removes exactly the benefit the regimes had, which suggests the
  fold win lives in the young comps' outliers — the young regime's
  slope is pulled by a few high-growth young comps that Huber
  downweights. That makes the lead fragile as well as unconfirmed.

A future version with more young comps — or a second snapshot — could
confirm or kill the age regimes properly. On this snapshot it cannot
be confirmed, so it does not ship.

## v5 logistic odds (§7.6) — all seven variants lost

Baseline: the v3 odds (age-band, 75% band weight), **Brier
0.1553 / 0.1307, log-loss 0.4826 / 0.4378** (fold / time). A variant
ships only by winning all four numbers. Every variant wins the fold
on Brier or log-loss and collapses on the time split.

| Variant | Brier fold | Brier time | Log-loss fold | Log-loss time | Decision | Why |
|---------|-----------|-----------|---------------|---------------|----------|-----|
| Logistic, bands only (sanity) | 0.1547 | 0.2333 | 0.4804 | 0.6592 | **DROP** | Wins the fold, loses the time split badly. |
| Logistic, bands + logTVL | 0.1536 | 0.2408 | 0.4794 | 0.6738 | **DROP** | Best fold Brier of all variants — and the worst time Brier. |
| Logistic, bands + 7-day change | 0.1547 | 0.2093 | 0.4808 | 0.6078 | **DROP** | Wins the fold, loses the time split badly. |
| Logistic, bands + logTVL + 7-day change | 0.1536 | 0.2161 | 0.4793 | 0.6209 | **DROP** | Wins the fold on both, loses the time split on both. |
| Logistic, bands + logTVL + 7-day change + chain count | 0.1640 | 0.3247 | 0.5129 | 0.9135 | **DROP** | Loses everything. The chain count is pure noise here. |
| Logistic, bands + logTVL + 7-day change, v3 band fallback | 0.1536 | 0.1346 | 0.4793 | 0.4450 | **DROP** | Closest call: wins the fold on both, loses the time split on both — by 0.004 Brier and 0.007 log-loss. |
| Logistic, bands + 7-day change, v3 band fallback | 0.1547 | 0.1354 | 0.4808 | 0.4472 | **DROP** | Same shape: fold wins, time loses by a hair. |

**Why the time split kills every logistic variant.** The
time-split training set holds only pre-2024 protocols, so the young
age bands (<1y, 1–2y) never appear in training. Their weights decay
to zero under the L2 penalty, and every young test protocol prices
at the intercept — an odds of 0.50. The v3 band model does not have
this failure mode: its band rates fall back to the full-snapshot
global rate when a band is empty in training (a stated, deliberate
leak, applied identically to every candidate). The fallback variants
repair the failure part-way — time Brier 0.1346/0.1354 against the
v3's 0.1307 — and still lose. The lesson is about the test, not just
the model: a fitted odds model needs young comps in training, and
this snapshot's time split cannot give it any.

## Gas break-even (§7.8) — how much gas each FARM row can take

New in v5: for each of the 32 FARM rows, the gas multiplier at which
it stops being FARM (binary search, cap 20x). Min ×1.6, median ×20
(capped — the median means at least half the FARM rows survive 20x
gas), max ×20. **31 of 32 FARM rows survive doubled gas.** The one
row that does not is the weakest FARM row (break-even ×1.6). The
extended gas sensitivity, with the two new multipliers v5 adds:

| Gas multiplier | FARM | THIN | SKIP |
|----------------|------|------|------|
| ×0.5 | 32 | 63 | 103 |
| ×0.75 | 32 | 60 | 106 |
| **×1 (shipped)** | **32** | **57** | **109** |
| ×1.25 | 32 | 50 | 116 |
| ×1.5 | 32 | 47 | 119 |

The FARM count is 32 at every multiplier from ×0.5 to ×1.5. Gas
decides the thin rows, not the farm rows — and now each FARM row
carries its own break-even, so a farmer can see which row is gas-fragile.

## Hunt Score ranking check (§6.2) — the honest result

Hunt Score is a triage aid with fixed a priori weights (40/25/20/15
over value, odds, momentum, risk). The pipeline checks whether it
even ranks FARM above SKIP, and the answer is **no, not cleanly**:
the lowest FARM score is 19.2 and the highest SKIP score is 38.4, so
some SKIP rows outscore some FARM rows on momentum and risk.
Spearman correlation with implied value is 0.577, and 10 of the top
10 by Hunt Score are FARM — the top of the list is right, the
boundary is not. The dashboard states this on the hunt page, and the
score is never shown as a verdict. Launch-candidate separation:
comps sit at a median distance of 0.66 from each other, board rows
at 0.72 — the board is further from the launched population than the
launched are from each other, so the distance reads as resemblance,
not a launch probability.

## What the v5 failures mean

The pattern across v3, v4 and v5 is now **twenty-three lost
value-model candidates against zero wins**, and the losses are not
close except for the one that is a tie. The signal in this snapshot
is a single log-log line plus growth and seasoning; everything else
the snapshot can express is noise at n=90 comps. v5's contribution
to that evidence is the strongest yet: it attacked the fitting
machinery itself — robustness, interactions, learned shrinkage, a
different target, separate regimes, a fitted classifier — and the
only thing that ever led on two numbers is a regime split whose
confirming test is degenerate by construction. A better fit needs
data the snapshot does not carry (historical prices, token supply,
holders) — and the bounty forbids fetching it. That is the honest
end of the model road for this entry: v5's gains are elsewhere.

---

## v6 age-regime investigation (1 Dec 2026) — DROP, all cutoffs

The v5 lead (§7.5) was re-tested with a fair time split. The
pre-registered 2-year hypothesis **fails the gate**, and the
2.5y/3y variants that look better on the median **do not survive
scrutiny** — every corroborating metric contradicts them. The model
is unchanged for the fourth time. Reproduce everything with
`scripts/age-regime-diagnosis.ts`, `scripts/age-regimes-v6.ts`,
`scripts/age-regimes-v6b.ts`, `scripts/age-regimes-v6c.ts`.

### Why the v5 time test was untestable — proved with counts

Age at the snapshot date is a deterministic function of the listed
date (age = as_of − listed_at), so any time split by listed date
with cutoff C can only train the young regime from comps listed in
(as_of − 2y, C). On the 90 comps: 27 young (<2y), 63 old-or-unknown
(22 with unknown `listed_at`). The v5 split (cutoff 2024-01-01) has
train 29 with **0 young** and test 39 with 27 young — the young
regime never trains and the test falls back to the global model, so
the ×2.23 tie measures the global model against itself. Confirmed,
not assumed.

### The fair test — pre-registered from counts only

A cutoff scan (train = listed < cutoff, test = listed ≥ cutoff)
shows exactly **one** quarterly cutoff where the young regime is
trainable under the pre-registered min-15 rule with ≥10 test comps:
**2025-10-01** — train 58 (young 17, old 41), test 10 (all young).
Earlier cutoffs leave the young regime empty or below 15;
2026-01-01 leaves only 9 test comps. The cutoff was chosen from
these counts **before any error number was seen**.

Two conventions, stated before the numbers: age is always measured
at the snapshot date, for train and test alike — that is how the
shipped model uses age (the linear seasoning does the same), and
with one snapshot there is no other age to measure; the split varies
only which comps are in train vs test, and regime assignment uses
only a comp's own `listed_at` + as_of, so no test information leaks.
The gate: win the 5-fold AND the 2025-10-01 time split beyond the
×0.01 tie band, with LOO not worse than baseline (×2.96 + 0.01).

### Primary gate — the 2y hypothesis FAILS

| Test | Baseline | Age regimes (2y) | Gate |
|---|---|---|---|
| 5-fold median miss | ×2.92 | **×2.69** | WIN |
| Time split 2025-10-01 | ×6.80 | ×7.13 | **LOSE** |
| LOO | ×2.96 | ×2.74 | OK |
| **Decision** | | | **DROP** |

Note both models are terrible on the primary split (only 40%
within 3x): the 10 test comps are the youngest in the snapshot
(listed Oct 2025–Nov 2026, age <1.1y). The test-set median miss
grows monotonically as the test set gets younger, for BOTH models —
×2.23 (2024-01) → ×2.03 (2025-01) → ×2.80 (2025-04) → ×4.65
(2025-07) → ×6.80 (2025-10). The youngest comps are intrinsically
hard to price from TVL; no regime split fixes that.

Rolling origin (2y): every earlier cutoff is a degenerate tie
(young regime untrained — ×2.23, ×2.31, ×2.03, ×2.80, ×4.65), and
the one testable cutoff loses. There is no time split on this
snapshot where the 2y regimes beat the baseline.

### Where the fold win lives — and why it is fragile (2y)

Decomposing the 5-fold by regime: young test comps (n=27) get
**worse** under regimes (×2.32 → ×2.45) while old/unknown comps
(n=63) improve (×3.14 → ×3.00). The fold win is not a young curve
that prices young comps better — it is the old fit decontaminated
from young comps. And it is fragile: 17 young comps improve, 10
worsen, and dropping the single best improver (`xsy`, +0.39 log
error) kills the win (fold base ×2.82 vs regimes ×2.84 without it).

### Cutoff sensitivity — 2.5y/3y win the median, and why they still DROP

| Age cutoff | Fold | Time 2025-10-01 | Young in primary train |
|---|---|---|---|
| 1.5y | ×3.03 | ×6.80 (tie) | 8 — degenerate, falls back |
| 2y | ×2.69 | ×7.13 (lose) | 17 |
| 2.5y | ×2.79 | **×6.17 (win)** | 24 |
| 3y | ×2.66 | **×6.29 (win)** | 29 |

The 1.5y cutoff is untestable under min-15 (reported as such, not
as a loss). The 2.5y/3y median wins look like a rescue — until the
corroborating metrics are read:

- **Per-comp counts on the time splits.** On the primary split
  (n=10), 2.5y improves only **3/10** comps and 3y only **3/10**;
  the median is the single comp `grove-finance` (×6.80 → ×6.17 /
  ×6.29) while 7 of 10 worsen. On 2025-07-01 (n=16), 2.5y and 3y
  each improve only **4/16**. On 2025-04-01 (n=22), 3y improves
  **4/22** and loses outright (×3.50 vs ×2.80).
- **Mean log-error is worse under regimes on every non-degenerate
  time split**: 2025-04 base 0.647 vs 3y 0.793; 2025-07 base 0.668
  vs 2.5y 0.718 / 3y 0.722; 2025-10 base 0.753 vs 2.5y 0.771 / 3y
  0.777. Within-3x is worse or tied on every split (55% vs 41%;
  50% vs 44%; 40% vs 40%).
- **The fold wins are median-only.** Mean log-error barely moves
  (base 0.602 → 0.596–0.598) and within-3x is flat (52% → 51–53%).
  The 2.5y/3y fold wins survive the single-comp influence check
  (without `mansory`: base ×3.09 vs 2.5y ×2.64; without
  `looped-hype`: base ×3.09 vs 3y ×2.78) and their LOO is better
  (2.5y ×2.68, 3y ×2.69 vs base ×2.96) — but a median-only fold
  win plus time-split wins that 70–80% of test comps contradict
  is not a real improvement; it is the median sitting on one comp.
- **3y is inconsistent across splits** (loses 2025-04 badly), and
  both cutoffs were picked from a 4-cutoff grid AFTER the numbers
  were seen — post-hoc selection on top of a 10-comp median. The
  2.5y rolling origin does win both its non-degenerate splits
  (2025-07 ×3.18 vs ×4.65; 2025-10 ×6.17 vs ×6.80), but both wins
  are median-only with worse means and worse within-3x, so they
  corroborate a median artifact, not a model.

Shipping 2.5y or 3y would be metric-gaming: a model that makes
most future comps worse while winning a median. **DROP — all age
cutoffs.** The fold decomposition flips with the cutoff (at 2y the
win lives in old comps; at 2.5y/3y it lives in young comps while
old comps worsen: 2.5y old ×3.19 → ×3.73, 3y old ×3.19 → ×3.54),
which is what a boundary chosen by noise looks like, not what a
real regime difference looks like.

### Controls — era and placebo still behave

- **Era regimes** (<2022 vs 2022+) on the new design: fold ×3.23
  (lose), time 2025-10-01 ×6.67 vs base ×6.80 (win by a hair) —
  does not win both. Age, not era, as in v5.
- **Random-regime placebo** (deterministic FNV hash split):
  fold ×3.45, time ×8.68 — fails both, as a placebo must.

### Per-regime diagnostics — the difference is weak

Fitted on all 90 comps (shipped rule: unknown age → old regime):
young (<2y, n=27) intercept 4.804, slope 0.322, residual SD 0.699;
old-or-unknown (n=63, 22 unknown) intercept 2.872, slope 0.527,
SD 0.752; old known-age only (n=41) intercept 3.426, slope 0.463,
SD 0.672; global intercept 3.194, slope 0.498, SD 0.751. At 2.5y:
young (n=34) 4.158 / 0.385, old (n=56) 2.796 / 0.544. At 3y: young
(n=39) 3.838 / 0.423, old (n=51) 2.802 / 0.544.

Chow-style test on known-age comps only (n=68, centred at mean
logTVL 7.54): level difference young−old **+0.320 (SE 0.173,
t=1.85)** — borderline, below the usual |t|>2 bar — and slope
difference **−0.140 (SE 0.246, t=−0.57)** — not significant. There
is a weak suggestion that young comps price at a higher level, and
no evidence their slope differs. A regime split built on that is a
bet on noise.

### Decision and what changes

- **DROP.** No age-regime variant ships in v6. The v3 value model
  is retained for the fourth time; `board.json` from a fresh v6
  build is byte-identical to v5, dossier 432,760 bytes, `npm test`
  41/41.
- Code change: `ageRegimeBuild` in `lib/candidates.ts` gained
  optional `(cutYears=2, minN=15)` parameters; defaults preserve
  v5 behaviour exactly. Nothing in the shipped pipeline uses the
  new parameters.
- The genuine finding is about the data, not the model: the
  youngest comps are far harder to price (×6.80 median miss for
  the 10 youngest vs ×2.03–2.23 for older test sets), and no
  separate line fixes it. Future model work should ask WHY young
  comps are unpredictable — TVL instability, hype-driven FDV —
  using only the 10 snapshot fields, or accept that the log-log
  line is the plateau. Twenty-six lost value candidates (v3–v6)
  now stand against zero wins.

---

## Young-comps diagnostic (1 Dec 2026) — why young comps are hard to value

Research, not a ship candidate: the shipped model is unchanged. Full
numbers in `docs/YOUNG-COMPS.md`; reproduce with
`scripts/young-comps-diagnosis.ts`.

The v6 framing ("young comps are hard") turns out to be imprecise. The
hard groups are **<1y comps (n=10: fold median ×7.05, residual SD 0.944)**
and **unknown-age comps (n=22: fold median ×5.11, mean |err| 0.754 — the
worst group)**. Comps aged 1–2y are among the EASIEST to fit (fold median
×2.29, SD 0.534). Pooled young (<2y) even beats old-known on the fold
median (×2.32 vs ×2.83); the mean gap (+0.067 log) is entirely outliers.

- **H1 TVL instability — DEAD.** Young TVL is calmer (|change_7d| median
  6.1% vs 10.5% old-known); every residual correlation with change_7d is
  ≈0 (|rho| ≤ 0.12). Post-hoc |change_7d| terms lose the gate.
- **H2 hype premium — SUPPORTED, but unshippable.** Young comps trade
  systematically above TVL-implied value: mean signed residual +0.339 log
  (×2.18, t=2.52); level gap young−old +0.324 log (same as the v6 Chow
  t=1.85). But the band pattern is non-monotone (2–3y: −0.299), the premium
  is small vs noise (0.34 vs SD 0.70), and the shipped linear seasoning
  spans only 0.097 log units — and pushes young predictions DOWN, against
  the evidence. Every correction tried (regimes, seasoning shapes, pooled
  offsets) has already lost out-of-sample.
- **H3 heteroskedasticity — MIXED.** Variance explodes only in <1y
  (SD 0.944) and unknown (0.886); no age gradient in |r| (rho=−0.036).
- **H4 mix — DEAD.** Young RWA is good (median |r| 0.268); category
  reweighting is unstable (37% coverage); chain×young terms lose the gate
  decisively (fold ×3.11/×3.15, time-2024 ×2.48, time-2025-10 ×8.91/×7.81).
- **H5 unknown age — SUPPORTED, and it contaminates.** Unknowns are a
  distinct, worst population (negative bias −0.166, opposite sign to
  young; median 4 chains; lowest log-ratio median −0.99). Lumping them
  into "old" erases the young-vs-old fold gap (+0.067 → −0.013). Age
  comparisons must separate them.
- **H6 outliers — STRONGLY SUPPORTED.** Top-3 young comps hold 55% of
  young residual sum-of-squares; dropping top-1 (bitway-earn, r=+2.215,
  ×164 miss) closes the fold mean gap (0.529 vs old-known 0.527); dropping
  top-3 reverses it (0.459). 7 of the top 8 young residuals are positive
  (FDV 6–164× TVL-implied). No leverage effect (rho=0.011).
- **H7 feature scan — NOTHING.** Only log mcap screens in (rho=0.858 —
  a mechanical artifact, residual vs its own outcome; leakage, excluded)
  and chain count young-only (rho=−0.316, gate-tested above, lost).
  Everything else |rho| < 0.25.

**Scoreboard: 28 value candidates lost vs 0 won** (26 from v3–v6 + 2
chain×young here; 2 post-hoc |change_7d| sensitivity checks also lost,
counted separately). Recommendation: stop digging the model — the data
needed to fix <1y/unknown pricing (listing history, float, holder
concentration, early price action) is not in the 10 snapshot fields.
v4 remains the counting entry.

## Uncertainty intervals (1 Dec 2026) — conformal 80% P10–P90 on every implied value

Display, not a model change. The point estimates and the ranking are
untouched (fresh build vs the pre-interval board: **0 non-interval
field changes** across all 198 rows). What changed: every row now
carries the honest range around its implied value, computed in the
pipeline (`lib/intervals.ts`) and only displayed by the dashboard.

**Method — normalised split-conformal, per age band.** For each
live-token comp, take the residual of the shipped model under 5-fold
cross-fitting (the prediction for a comp comes from a model that never
saw it — the same fold assignment as `lib/validate.ts`). Score each
comp by |residual| / SD of its age band, take the 80% conformal
quantile q of the pooled scores (finite-sample corrected), and give
band g the half-width h_g = q × SD_g. The interval is
[10^(pred − h), 10^(pred + h)], so it always contains the point
estimate, and its width is monotone in the band's residual SD by
construction.

**Why normalised, not a per-band quantile.** A plain per-band 80%
quantile was tried first and rejected: with n=10–29 per band the order
statistics are so noisy that 2–3y (SD 0.719) came out wider (h=1.395)
than <1y (SD 0.944, h=1.183) — wider interval for the *smaller*
variance, which contradicts the measured variances. The normalised
form fixes the ordering while staying conformal: the pooled score
quantile is still an 80% conformal quantile, only the difficulty
function is the band SD.

**Numbers (90 comps, q = 1.271):**

| Age band | n | Resid SD (fold) | Half-width (log) | P10–P90 width | Blind coverage |
|---|---|---|---|---|---|
| <1y | 10 | 0.962 | 1.223 | ×279 | 90% (9/10) |
| 1–2y | 17 | 0.542 | 0.688 | ×24 | 76% (13/17) |
| 2–3y | 12 | 0.741 | 0.941 | ×76 | 75% (9/12) |
| 3y+ | 29 | 0.615 | 0.781 | ×37 | 83% (24/29) |
| unknown | 22 | 0.911 | 1.158 | ×207 | 77% (17/22) |

**Coverage, measured honestly.** In-sample 80.0% (72/90), blind
(5-fold, leave-one-out over the whole calibration — q and the band SDs
both recomputed without the comp) **80.0% (72/90)**. The claim is
"80% interval" only because both numbers land on 80%; per-band blind
coverage runs 75–90%, so no band collapses. Misses by side are honest
too: 2–3y misses are all *below* the interval (its −0.30 log bias),
unknown misses mostly below (its −0.17 bias) — the symmetric interval
does not correct the bands' level biases, it only sizes the range.
Median P10–P90 width across the board is ×76.4: the range is wide
because the blind median miss is ×2.96. Read the interval, not just
the point — a FARM row whose P10 sits below break-even is a thinner
bet than its verdict alone suggests.

**Dashboard.** Board column P10–P90 as multiples of implied
(×0.06–×16.75 etc.) with a label from the width ratio (high ≥100×,
med ≥50×, low otherwise); the full interval in dollars on each intel
page; method + band table on the Model page. Byte budget (hard): the
dashboard source went from 64,684 to **64,768 bytes** against the
65,536 cap — ~1.7 KB of new code paid for by trimming ~1.6 KB of
comments, prose and five dead CSS rules (`tr.sel`,
`button.act:disabled`, `.v.keep`, `.v.downweight`, light `tr.sel`);
no v5 feature was removed. Screenshots replaced: 1-board (P10–P90
column), 2-entity (P10–P90 stat), 3-model (Uncertainty section).
Tests: 45/45 (4 new interval tests, including one on the sealed
snapshot that skips in CI).

---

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

## v1 → v2 → v3 → v4 → v5 (measured, same snapshot, same tests)

| Metric | v1 | v2 | v3 | v4 | v5 |
|--------|----|----|----|----|----|
| 5-fold median miss | ×3.21 | ×2.92 | ×2.92 | ×2.92 | ×2.92 (unchanged — value model unchanged) |
| 5-fold within 3x | 47% | 52.2% | 52.2% | 52.2% | 52.2% |
| Leave-one-out median miss | ×3.25 | ×2.96 | ×2.96 | ×2.96 | ×2.96 |
| Time-split median miss | ×2.67 | ×2.23 | ×2.23 | ×2.23 | ×2.23 |
| Time-split within 3x | 61.5% | 59.0% | 59.0% | 59.0% | 59.0% |
| Odds Brier, 5-fold | — | 0.157 | **0.155** | 0.155 | 0.155 |
| Odds Brier, time-split | — | 0.137 | **0.131** | 0.131 | 0.131 |
| Odds log-loss, 5-fold | — | 0.489 | **0.483** | 0.483 | 0.483 |
| Odds log-loss, time-split | — | 0.454 | **0.438** | 0.438 | 0.438 |
| Board verdicts (FARM / THIN / SKIP) | 18 / 95 / 85 | 37 / 60 / 101 | 32 / 57 / 109 | 32 / 57 / 109 | 32 / 57 / 109 |
| Dossier bytes | — | — | 629,930 | 488,058 | **432,760** |
| Dashboard source bytes | — | — | 34,252 | 58,572 | 64,684 |
| Build time | — | — | — | 3.87 s | **2.37 s** |
| Tests passing | — | — | — | 24 | **41** |
| Judge win rate (leaderboard) | 84.79% | 91.97% | 93.02% | 92.32% | not yet submitted |

v4 and v5 change no validation headline number. That is the result,
not an oversight: twenty-three value-model candidates and nine odds
candidates were tested in v3+v4+v5 and none won both tests, so the
shipped model is the same fit v2 produced. What v5 changes is
everything around the fit — see the mock-judge below. The dashboard
grew (58,572 → 64,684 bytes) because two new routes, a light theme,
card mode and the v5 tables were added; it stays under the kit's
65,536-byte cap, but misses the v5 megaprompt's own ≤58,000-byte
stretch target — the additions cost ~5KB net even after ~7KB of
compaction (one shared table builder, trimmed prose, a deleted dead
CSS rule). That miss is recorded here, not hidden.

v4's leaderboard score, recorded after the v4 section below was
written: **92.32% (rank 2,909/23,552, provisional)** — down 0.70
points from v3's 93.02%, with an interval (89.78–94.86%) that
overlaps v3's. Dashboard polish alone did not move the judge up.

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

## Mock-judge: v5 vs v4 (self-assessment on the judge's five criteria)

Written after the v5 build, by the same author — read it as a
self-assessment, not a neutral verdict. The judge's criteria are
applied in order; the first criterion where the entries differ
decides unless a later one differs by much more. v4's leaderboard
score is 92.32% (rank 2,909/23,552, provisional); Top 10 needs
96.21%.

| # | Criterion | Verdict | Reason |
|---|-----------|---------|--------|
| 1 | A working radar | **Tie** | Same board (198 rows, 40/40 watchlist), same fit, same four lanes, same verdicts (32/57/109). Nothing here changed, and nothing needed to. |
| 2 | The value model | **Tie** | Byte-identical model and odds — the third version running. v5's edge is only the search: nine more value hypotheses and seven logistic odds variants were tested and every one is recorded with its numbers, including the age-regime lead that is a tie by construction and the reason the logistic odds collapse on the time split. A judge reading the source sees more work, but the numbers themselves did not move. |
| 3 | Farm plans | **v5, by a bit** | Same 11 steps and the same verdicts. v5 adds a flip condition for every THIN row (the smallest implied-value or farmer-share rise that makes it FARM), a gas break-even per FARM row (31 of 32 survive doubled gas), and a watchlist page where each of the 40 carries a reason and a trigger. A farmer can now see *what would change the answer*, not just the answer. |
| 4 | The dashboard as a page | **v5, clearly** | Everything v4 had plus a hunt page (top 5 by Hunt Score with components, top risks, the flip list, the nearest-launched-comp list, and the ranking check stated honestly), a watchlist page, a responsive board that becomes cards at 360px with no horizontal scroll, a light theme, a one-tap FARM-only filter, and a copy-summary button on every intel page. The dashboard source grew to 64,684 bytes — under the kit cap, over the v5 stretch target. |
| 5 | It looks made | **v5** | 41 tests (from 24), a three-layer architecture with no logic file over 300 lines, zero dead code (the per-row odds scans were replaced by a prepared form that computes identical numbers in a tenth of the time), a build that runs in 2.37 s (from 3.87 s), a dossier 11% smaller (432,760 vs 488,058 bytes), and nine new docs (SIGNALS, HUNT, ATM, LIVE-BACKEND and the live/ skeleton). The blemish: the dashboard is 6,684 bytes over the v5 stretch target, and the 360px card proof cannot be a kit screenshot (the kit needs a short side ≥800), so it lives in docs/ instead. |

**Overall: v5 wins 3–0 with 2 ties on this self-assessment — the
same shape as v4 vs v3, and the same warning applies: the two ties
are the two criteria that carry the entry (a working radar and its
model).** The honest expectation is a modest judge gain, not a leap:
v5 is a better *tool* than v4, but it prices protocols with the same
curve, and v4's scored result (92.32%, down from v3's 93.02%)
already showed that dashboard polish alone does not move the judge
up. Closing the +3.89-point gap to the Top 10 (96.21%) on the hunter
system and polish alone is unlikely, and the model road is exhausted
on this snapshot — twenty-three value candidates and nine odds
candidates lost in v3+v4+v5, and the data that would beat the curve
(history, supply, holders) is not in the snapshot and cannot be
fetched under the bounty rules.

**Submission gate (§11.7–§11.8): FAILED, honestly.** §11.7 needs
≥4 mock-judge wins (a tie is not a win) — v5 has 3. §11.8 says that
if no hypothesis wins in the majority of metrics AND the mock-judge
is under 4 wins, v5 must not be submitted — both halves hold (no
hypothesis won anything; mock-judge is 3). So under the megaprompt's
own rules, **v5 must not be submitted**. That is the rule working
as designed: it exists to stop a polish-only version from spending
a submission slot. Overruling it is the user's call, not the
agent's — and overruling it would not be a claim that the model got
better, because it did not.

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
  does not price. **v5 tested this as the logistic odds (§7.6)**: it
  wins the fold and collapses on the time split, because the young
  bands never appear in pre-2024 training. The age band already
  carries what the snapshot offers.
- **Nothing else on the model.** Twenty-three lost candidates is
  enough evidence that the snapshot's pricing signal is one line.
  Further model work here would be fitting noise and calling it
  research. The one unconfirmed lead is the age regimes (§7.5) — it
  needs young comps in a time-split training set, which only a second
  snapshot can give. **Update, v6 (1 Dec 2026): the lead is no longer
  unconfirmed — it was tested with a fair time split at cutoff
  2025-10-01 (the only testable cutoff in this snapshot) and it
  failed; the 2.5y/3y variants win the median but contradict every
  corroborating metric. See "v6 age-regime investigation" above.
  The count is now twenty-six lost value candidates, zero wins.**
