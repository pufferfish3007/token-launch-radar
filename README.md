# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/pufferfish3007/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/pufferfish3007/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token launch radar for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC.

## What it does

It reads a sealed DefiLlama snapshot (758 protocols, 40 on the watchlist), prices every protocol that records no token from the tokens that already trade, and hands you a dashboard: a ranked board, a detail view for each protocol, and the steps to farm it.

The model, fitted at run time on live-token comps:

```
log10(FDV) = intercept + slope x log10(TVL)
implied    = curve(TVL) x growth x seasoning
expected   = implied x launch_odds
```

Growth comes from the protocol's own 7-day TVL change, seasoning from how long it has run with no token, and launch odds from how often its category x age cohort already has a token. No launch date is guessed — the snapshot carries none. Validation (5-fold, leave-one-out blind, time-split) is reported honestly on the dashboard itself.

## Results on the sealed snapshot

- Board: 198 rows, 40/40 watchlist covered, ranked by implied value
- Verdicts at a $500 position and a 0.05% farmer share: 18 FARM, 95 THIN, 85 SKIP
- Comps fit: `log10(FDV) = 3.194 + 0.498 x log10(TVL)` on 90 cleaned live-token comps
- Validation: 5-fold median miss x3.21 (47% within 3x), leave-one-out blind x3.25 (47% within 3x), time-split x2.67 (62% within 3x)
- Top implied: Sentora Curator, $70.5M; Steakhouse Financial, $69.3M

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
```

Then open `out/dashboard/index.html` in a browser. The program writes `out/board.json`, `out/data.js`, `out/dashboard/` and `out/dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=6253qvna&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
