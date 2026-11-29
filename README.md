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

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
```

Then open `out/dashboard/index.html` in a browser. The program writes `out/board.json`, `out/data.js`, `out/dashboard/` and `out/dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=6253qvna&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
