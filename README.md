# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/pufferfish3007/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/pufferfish3007/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token launch radar for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC. Version 4: every value term is kept only if it passes two held-out tests — and v4 tested eight more hypotheses, dropped all of them honestly, and ships the v3 value model and odds unchanged. What v4 adds is the tool around the model: entity intel pages, a relation graph, TVL flows, derived labels, outlier signals, saved views and keyboard shortcuts — plus a module split, 24 tests, CI, and a dossier 22% smaller. All 758 protocols are accounted for in four named lanes, and farm verdicts are priced per hour of active work with break-even figures a farmer can size on.

## What it does

It reads a sealed DefiLlama snapshot (758 protocols, 40 on the watchlist), prices every protocol that records no token from the tokens that already trade, and hands you a dashboard: a ranked board, an intel page for each protocol (hash-routed, with "why this rank", labels, a farm timeline and graph neighbours), a relation graph, TVL flows, outlier signals, chain and category pages, a compare mode for up to three protocols, CSV export, the steps to farm each one, and the tests behind every number.

The model, fitted at run time on live-token comps:

```
log10(FDV) = intercept + slope x log10(TVL)
implied    = curve(TVL) x growth x seasoning
expected   = implied x launch_odds
```

Growth comes from the protocol's own 7-day TVL change, seasoning from how long it has run with no token, and launch odds from the age band's token rate with 75% band weight toward the global rate. No launch date is guessed — the snapshot carries none. Validation (5-fold, leave-one-out blind, time-split, two placebos) is reported honestly on the dashboard itself, term by term, including the terms that lost.

## Results on the sealed snapshot (v4 — model unchanged from v3)

- Dossier: **488,058 bytes** (v3: 629,930) — three JPEG screenshots at quality 78 instead of PNGs; dashboard source 58,572 bytes, under the 65,536-byte text cap
- Engineering: `lib/radar.ts` split into 11 modules (no logic file over 400 lines), 24 tests (`node:test`, stdlib only), GitHub Actions CI, `package.json` scripts (`test`, `build`, `check`, `shot`); two runs are byte-identical, verified by `node scripts/check.mjs`
- Dashboard: hash routing (`#/board`, `#/protocol/<slug>`, `#/chain/<name>`, `#/category/<name>`, `#/graph`, `#/flows`, `#/signals`, `#/lanes`, `#/live`, `#/model`); relation graph (198 nodes, 699 edges); TVL flows (4 lanes, 8 chains, 32 links); 9 derived labels on 195 of 198 rows; 20 outlier signals; saved views and persistent compare in `localStorage`; keyboard shortcuts (`/`, `f`, `c`, `1–4`, `Esc`); fuzzy search, ARIA roles, mobile layout
- v4 candidates tested and dropped (all numbers in `docs/VALIDATION.md`): quadratic and piecewise curves, chain-count terms, growth exponents 1–3, category × chain pooling k=5/10/20, a three-model ensemble, five comps ablations, and two chain effects on the odds — none won both held-out tests, so the v3 model ships unchanged
- Gas sensitivity (§5.8): the FARM count is 32 whether gas is halved or raised by half — gas decides the thin rows, not the farm rows

## Results on the sealed snapshot (v3)

- Board: 198 rows — every eligible pre-token protocol, 40/40 watchlist covered, ranked by implied value
- All 758 protocols accounted for in four lanes: 198 on the board, 348 token-adjacent (priced $0: a version, bridge, exchange or staking product of a token that already trades), 54 exchange products (not launch candidates), 158 already have a token
- Verdicts at a $500 position and a 0.05% farmer share: 32 FARM, 57 THIN, 109 SKIP — FARM needs net above $0 and at least $100 per active hour of the 11-step plan. Every row also shows its break-even farmer share, break-even implied value, and a snapshot-only risk score (LOW/MEDIUM/HIGH)
- Comps fit: `log10(FDV) = 3.194 + 0.498 x log10(TVL)` on 90 cleaned live-token comps
- Validation, refit per fold: 5-fold median miss x2.92 (52.2% within 3x), leave-one-out blind x2.96, time-split x2.23 — identical to v2, because v3's six value-model candidates (pooled category offsets k=5/10/20, ensemble, winsorized growth, hazard-shaped seasoning) all failed to beat the v2 model on both held-out tests, so the v2 value model ships unchanged. The losses are recorded in `docs/VALIDATION.md`.
- Launch odds (the one v3 win): age-band at 75% band weight beats 50% on all four numbers — Brier 5-fold 0.155 vs 0.157, time-split 0.131 vs 0.137; log-loss 0.483 vs 0.489 and 0.438 vs 0.454. Category odds and category x age lose and are dropped.
- Placebos: a deterministic noise control makes 5-fold worse (x3.35), and a label-permutation control collapses the model (x3.52) — both fail as placebos must.
- The cohort token rate rises with age (8.6% under a year, 13.4% at 1–2 years, 18.7% at 2–3 years, 33.3% over three) — the dashboard shows the curve as measured, with the survivorship caveat.
- Top implied: Sentora Curator, $70.5M; Steakhouse Financial, $69.3M

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Then open `out/dashboard/index.html` in a browser. The program writes `out/board.json`, `out/data.js`, `out/dashboard/` and `out/dossier.json`. Two runs on the same snapshot write byte-identical output.

```sh
npm test            # 24 tests, node:test, no dependencies
node scripts/check.mjs   # dashboard byte budget, no-network check, tests, determinism
node scripts/shot.mjs    # 3 JPEG screenshots (1280x800) from a fresh build
```

## Docs

- `docs/ARCHITECTURE.md` — data flow, file map, determinism, runtime limits
- `docs/MODEL.md` — model card: every term, its formula, and its keep/drop decision
- `docs/VALIDATION.md` — the v3 and v4 hypotheses, the gating rule, every candidate's numbers, gas sensitivity, the mock-judge, and what the radar does not claim
- `docs/DATA.md` — dictionary of the snapshot's ten fields and every derived field
- `docs/LIMITATIONS.md` — the v4 audit (C1–C10, U1–U12): fixed, or recorded with the reason
- `docs/ENTITIES.md` — entity intel pages, labels, chain and category pages
- `docs/GRAPH.md` — relation graph, TVL flows, outlier signals, aggregates
- `CHANGELOG.md` — v1 → v2 → v3 → v4
- `CONTRIBUTING.md` — how to reproduce, check, and submit

---

<sub>Entered on [make.fun](https://make.fun/?ref=6253qvna&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
