# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/pufferfish3007/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/pufferfish3007/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token launch radar for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC. Version 2: every value term is kept only if it passes two held-out tests, launch odds are age-band only at half weight, all 758 protocols are accounted for in three lanes, and farm verdicts are priced per hour of active work.

## What it does

It reads a sealed DefiLlama snapshot (758 protocols, 40 on the watchlist), prices every protocol that records no token from the tokens that already trade, and hands you a dashboard: a ranked board, a detail view for each protocol, the steps to farm it, and the tests behind every number.

The model, fitted at run time on live-token comps:

```
log10(FDV) = intercept + slope x log10(TVL)
implied    = curve(TVL) x growth x seasoning
expected   = implied x launch_odds
```

Growth comes from the protocol's own 7-day TVL change, seasoning from how long it has run with no token, and launch odds from the age band's token rate, shrunk half-way toward the global rate. No launch date is guessed — the snapshot carries none. Validation (5-fold, leave-one-out blind, time-split) is reported honestly on the dashboard itself, term by term.

## Results on the sealed snapshot (v2)

- Board: 198 rows — every eligible pre-token protocol, 40/40 watchlist covered, ranked by implied value
- All 758 protocols accounted for: 198 on the board, 402 set aside (priced $0: a version, bridge, exchange or staking product of a token that already trades), 158 already have a token
- Verdicts at a $500 position and a 0.05% farmer share: 37 FARM, 60 THIN, 101 SKIP — FARM needs net above $0 and at least $100 per active hour of the 11-step plan
- Comps fit: `log10(FDV) = 3.194 + 0.498 x log10(TVL)` on 90 cleaned live-token comps
- Validation, refit per fold (v1 → v2): 5-fold median miss x3.21 → x2.92 (52.2% within 3x), leave-one-out blind x3.25 → x2.96, time-split x2.67 → x2.23
- Term tests: growth and seasoning each beat the curve alone on both held-out tests, so they stay. Per-category intercepts do not improve held-out error, so the global curve ships. A deterministic noise control makes 5-fold worse (x3.35), so the placebo fails as it must.
- Launch odds: age-band odds beat the global rate on both Brier tests (5-fold 0.157 vs 0.166, time-split 0.137 vs 0.154). Category odds lose to age-only on both tests and are dropped; category x age wins only the time split. The cohort token rate rises with age (8.6% under a year, 13.4% at 1–2 years, 18.7% at 2–3 years, 33.3% over three) — the dashboard shows the curve as measured, with the caveat that a still-pre-token 3y+ protocol has already survived years without launching.
- Top implied: Sentora Curator, $70.5M; Steakhouse Financial, $69.3M

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Then open `out/dashboard/index.html` in a browser. The program writes `out/board.json`, `out/data.js`, `out/dashboard/` and `out/dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=6253qvna&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
