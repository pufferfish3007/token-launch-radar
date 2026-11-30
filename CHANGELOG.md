# Changelog — Token Launch Radar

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
