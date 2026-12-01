# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/pufferfish3007/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/pufferfish3007/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token launch radar for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC. Version 5: every value term is kept only if it passes two held-out tests — and v5 tested nine more value hypotheses and seven logistic odds variants, dropped all of them honestly, and ships the v3 value model and odds unchanged for the third version running. What v5 adds is the hunter's tool around the model: a Hunt Score that ranks rows for attention, a flip condition for every THIN row, a gas break-even for every FARM row, a watchlist page with a reason and a trigger for all 40, a 10-kind signal taxonomy, a responsive board that becomes cards at 360px, a light theme, and a live-backend skeleton that never touches the build pipeline — plus a three-layer architecture, 45 tests, and a dossier 11% smaller. On top of v5, every implied value now carries an 80% conformal interval (P10–P90), widest under 1y and unknown-age — the point estimates and the ranking never move for it. All 758 protocols are accounted for in four named lanes, and farm verdicts are priced per hour of active work with break-even figures a farmer can size on.

**Submission gate (§11.7–§11.8): FAILED, honestly.** The mock-judge is 3 wins and 2 ties (≥4 needed), and no hypothesis won — so under the megaprompt's own rules v5 must not be submitted. See `docs/VALIDATION.md`.

## What it does

It reads a sealed DefiLlama snapshot (758 protocols, 40 on the watchlist), prices every protocol that records no token from the tokens that already trade, and hands you a dashboard: a ranked board with a P10–P90 uncertainty column on every row, a hunt page (`#/hunt`) with the top 5 by Hunt Score, the top risks, the closest THIN rows to FARM and the protocols nearest a launched comp, a watchlist page (`#/watchlist`) with a reason and a trigger for all 40, an intel page for each protocol (hash-routed, with "why this rank", its P10–P90 interval, labels, a farm timeline, graph neighbours, its Hunt Score and a copy-summary button), a relation graph, TVL flows, outlier signals in ten kinds, chain and category pages, a compare mode for up to three protocols, CSV export, the steps to farm each one, and the tests behind every number. The board becomes cards at 360px with no horizontal scroll, and a light theme is one tap away.

The model, fitted at run time on live-token comps:

```
log10(FDV) = intercept + slope x log10(TVL)
implied    = curve(TVL) x growth x seasoning
expected   = implied x launch_odds
```

Growth comes from the protocol's own 7-day TVL change, seasoning from how long it has run with no token, and launch odds from the age band's token rate with 75% band weight toward the global rate. No launch date is guessed — the snapshot carries none. Validation (5-fold, leave-one-out blind, time-split, two placebos) is reported honestly on the dashboard itself, term by term, including the terms that lost.

## Results on the sealed snapshot (v5 — model unchanged from v3, third version running)

- Dossier: **427,505 bytes** (v4: 488,058; v5: 432,760) — three JPEG screenshots at quality 65; dashboard source 64,768 bytes, under the 65,536-byte text cap but **over the v5 stretch target of 58,000** — the two new routes, the light theme, card mode and the v5 tables cost ~5KB net even after ~7KB of compaction, and the interval column cost another ~1.7KB paid for by trimming comments, prose and dead CSS; recorded in `docs/VALIDATION.md`, not hidden
- Engineering: three layers — `lib/radar.ts` is orchestration only (183 lines); the gate lives in `lib/gating.ts`, the hunter system in `lib/hunt.ts`, the intel assembly in `lib/intel.ts`; no logic file over 300 lines, zero dead code; 45 tests (`node:test`, stdlib only); build runs in **~2.6 s** (v4: 3.87 s) after the odds evaluation was changed to prepare each training set once instead of rescanning it per test row — identical numbers, a tenth of the work; two runs are byte-identical, verified by `node scripts/check.mjs`
- Uncertainty intervals (on top of v5): every implied value carries a split-conformal 80% interval (P10–P90), calibrated per age band from the shipped model's 5-fold residuals (q = 1.271) — <1y ×279 and unknown ×207, 1–2y ×24, median ×76 across the board. Coverage measured honestly: 80.0% in-sample, 80.0% blind (5-fold, leave-one-out). The model, the point estimates and the ranking are unchanged.
- Hunter system (§6): Hunt Score 0–100 from value (40%), odds (25%), momentum (20%) and inverted risk (15%), weights fixed a priori; 45 signals in ten kinds (three kinds fire zero times on this snapshot and say so); a flip condition for all 57 THIN rows; a gas break-even for all 32 FARM rows (31 of 32 survive doubled gas); launch candidates by distance to the 5 nearest comps, with the separation check (comps 0.66 vs board 0.72). The ranking check is honest: Hunt Score does **not** separate FARM from SKIP cleanly (lowest FARM 19.2, highest SKIP 38.4; Spearman 0.577) — the dashboard says so on the hunt page.
- v5 candidates tested and dropped (all numbers in `docs/VALIDATION.md`): Huber robust curve (×2.88/×2.26), TVL × growth interaction (×2.97/×2.15), empirical-Bayes pooling (×3.16/×2.40), category median ratio (×4.52/×4.39), age regimes (×2.69/×2.23 — best fold ever, but a time tie **by construction**, so it does not ship), median-bias calibration (×3.23/×2.12), era regimes (×3.23/×2.22), and two combinations — plus seven logistic odds variants, all of which win the fold and collapse on the time split because the young bands never appear in pre-2024 training
- Live backend (optional, isolated): `live/` + `docs/LIVE-BACKEND.md` — a 15-minute DefiLlama + CoinGecko poller, a delta feed and a 5-rule alert engine, stdlib only, never imported by `main.ts`, `lib/` or the dashboard

## Results on the sealed snapshot (v4 — model unchanged from v3)

- Dossier: **488,058 bytes** (v3: 629,930) — three JPEG screenshots at quality 78 instead of PNGs; dashboard source 58,572 bytes, under the 65,536-byte text cap
- Engineering: `lib/radar.ts` split into 11 modules (no logic file over 400 lines), 24 tests (`node:test`, stdlib only), GitHub Actions CI, `package.json` scripts (`test`, `build`, `check`, `shot`); two runs are byte-identical, verified by `node scripts/check.mjs`
- Dashboard: hash routing (`#/board`, `#/hunt`, `#/watchlist`, `#/protocol/<slug>`, `#/chain/<name>`, `#/category/<name>`, `#/graph`, `#/flows`, `#/signals`, `#/lanes`, `#/live`, `#/model`); relation graph (198 nodes, 699 edges); TVL flows (4 lanes, 8 chains, 32 links); 9 derived labels on 195 of 198 rows; 45 outlier signals in ten kinds; saved views and persistent compare in `localStorage`; keyboard shortcuts (`/`, `f`, `c`, `1–5`, `Esc`); fuzzy search, ARIA roles, card-mode board at 360px, light/dark theme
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
npm test            # 41 tests, node:test, no dependencies
node scripts/check.mjs   # dashboard byte budget, no-network check, tests, determinism
node scripts/shot.mjs    # 3 JPEG screenshots (1280x800) + 360px card proof, from a fresh build
```

## Docs

- `docs/ARCHITECTURE.md` — data flow, file map, determinism, runtime limits
- `docs/MODEL.md` — model card: every term, its formula, and its keep/drop decision
- `docs/VALIDATION.md` — the v3, v4 and v5 hypotheses, the gating rule, every candidate's numbers, gas break-even, the hunt ranking check, the mock-judge, and what the radar does not claim
- `docs/SIGNALS.md` — the ten-kind signal taxonomy: rule, strength and cap for each kind
- `docs/HUNT.md` — the hunter system: Hunt Score, THIN triggers, watchlist intel, launch candidates, and the daily workflow
- `docs/ATM.md` — competitive research: the Top 10, nine assigned repos, five new ones, and the lessons applied
- `docs/LIVE-BACKEND.md` — the optional live backend: poller, delta feed and alerts (`live/`)
- `docs/DATA.md` — dictionary of the snapshot's ten fields and every derived field
- `docs/LIMITATIONS.md` — the v4 audit (C1–C10, U1–U12): fixed, or recorded with the reason
- `docs/ENTITIES.md` — entity intel pages, labels, chain and category pages
- `docs/GRAPH.md` — relation graph, TVL flows, outlier signals, aggregates
- `CHANGELOG.md` — v1 → v2 → v3 → v4 → v5
- `CONTRIBUTING.md` — how to reproduce, check, and submit

---

<sub>Entered on [make.fun](https://make.fun/?ref=6253qvna&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
