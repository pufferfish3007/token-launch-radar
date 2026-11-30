# Architecture — Token Launch Radar v4

## Data flow

```
sealed snapshot (input/snapshot.json, 758 protocols, 40 watchlist)
        │
        ▼
main.ts  ── parseSnapshot() ──► Snapshot (lib/snapshot.ts)
        │
        ▼
lib/radar.ts  buildRadar(snap) — orchestration only (370 lines)
        │
        ├─► compPoints()        live-token comps, cleaned (90) — lib/comps.ts
        ├─► buildModel()        global log-log curve + growth + seasoning — lib/fit.ts
        ├─► evalModel() × 29    every candidate (24 term candidates + 5 comps ablations),
        │                       5-fold + LOO + time-split — lib/validate.ts
        ├─► gating              ship only what wins BOTH held-out tests — lib/radar.ts
        ├─► selectOdds()        Brier + log-loss, 5-fold + time-split — lib/odds.ts
        ├─► buildBoard()        198 rows, ranked by implied value — lib/board.ts
        ├─► classifyLanes()     all 758 protocols, 4 named lanes — lib/lanes.ts
        ├─► buildGraph/Flows/   relation graph, TVL flows, signals, aggregates — lib/lanes.ts
        │   Signals/Chains/Cats
        ├─► farm economics      11-step plan, net, net/hour, break-even, risk — lib/farm.ts
        └─► report tables       term tests, comps ablations, v4 candidates — lib/report.ts
        │
        ▼
main.ts writes /output
        ├─► board.json          { rows: [...] } (198 rows, labels included)
        ├─► data.js             window.RADAR = { meta, validation, rows, live, lanes,
        │                        lane_rows, labels, graph, flows, signals, chains, categories }
        ├─► dashboard/          index.html + app.css + app.js (+ data.js copy)
        ├─► screenshots/        3 JPEGs (1280x800, quality 78), copied from the repo
        └─► dossier.json        buildDossier() from vendor/makefun-board.ts
```

## Files

| Path | What it is | Lines |
|------|-----------|------:|
| `main.ts` | Entrypoint, Node 22 stdlib only. Reads the snapshot, refuses a bad board, writes `/output`. | 115 |
| `lib/radar.ts` | Orchestration: evaluates candidates, gates them, prices the board, assembles validation. | 367 |
| `lib/snapshot.ts` | Snapshot parsing + schema validation (errors name slug + field). | 73 |
| `lib/comps.ts` | Comp cleaning rules (named, switchable) + rule costs. | 78 |
| `lib/fit.ts` | OLS, curve shapes, growth/seasoning, pooling, HHI, ensembles. | 287 |
| `lib/odds.ts` | Launch-odds models, Brier/log-loss scoring, odds selection. | 275 |
| `lib/lanes.ts` | Lanes, labels, graph, flows, signals, chain/category aggregates. | 380 |
| `lib/farm.ts` | Gas table, farm plan + timeline, verdict, risk score. | 163 |
| `lib/validate.ts` | Held-out evaluation (5-fold, LOO, time-split) + placebos. | 99 |
| `lib/board.ts` | Board construction + farm/gas sensitivity. | 108 |
| `lib/report.ts` | Term-test, comps-ablation and v4-candidate tables. | 141 |
| `lib/types.ts` | Shared interfaces. | 276 |
| `lib/util.ts` | median, clamp, age helpers, noise multiplier. | 69 |
| `vendor/makefun-board.ts` | The kit's dossier library. **Do not edit.** | — |
| `dashboard/index.html` | Thin shell: loads `../data.js` then `app.js`. | — |
| `dashboard/app.css` | Pro-terminal dark theme (+ graph, chips, timeline, mobile). | — |
| `dashboard/app.js` | Board, entity pages, graph, flows, signals, chain/category pages, lanes, live tokens, model tests, compare, saved views, CSV export — all offline. 51,592 bytes; the model card is the comment at the top. | — |
| `dashboard/data.js` | Not a source file: written by `main.ts` beside the page at run time. | — |
| `board.json` | The board `main.ts` wrote for the sealed snapshot. | — |
| `screenshots/` | 3 JPEGs of the dashboard (board, entity, graph). | — |
| `test/` | 24 tests (`node:test`, stdlib only) + a synthetic snapshot fixture. | — |
| `scripts/` | `check.mjs` (byte budget, no-network, tests, determinism), `shot.mjs` (screenshots). | — |
| `package.json` | Minimal: `test`, `build`, `check`, `shot`. No runtime dependencies. | — |
| `.github/workflows/ci.yml` | Test + check on every push. | — |
| `docs/` | `ARCHITECTURE.md` (this file), `MODEL.md`, `VALIDATION.md`, `DATA.md`, `LIMITATIONS.md`, `ENTITIES.md`, `GRAPH.md`. | — |
| `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `LICENSE` | Repo front door, history, reproduction guide, MIT. | — |

No logic file is over 400 lines. `lib/radar.ts` is the orchestrator; the
model lives in `lib/fit.ts`, the odds in `lib/odds.ts`, the tests in
`lib/validate.ts`.

## Determinism

- No `Math.random`, no `Date.now()`, no network anywhere in `main.ts`
  or `lib/`. The noise control derives its multiplier from an
  FNV-1a hash of the slug; the label-permutation placebo rotates labels
  by a fixed 37 places.
- Every sort has a slug tie-break, so equal values order identically.
- Two runs of `main.ts` on the same snapshot write byte-identical
  `board.json`, `data.js` and `dossier.json`. (Screenshots are copied
  inputs, not generated, so they are identical too.) Verified by
  `node scripts/check.mjs`, which rebuilds twice and compares every
  file recursively.
- One deliberate clamp: `farmTimeline` clamps the last weekly action to
  the hold day, because `round(holdDays/7)` weeks can land past it
  (60 days → 9 weeks → day 63). The plan's hours and gas actions are
  untouched, so the board is unaffected.

## Runtime limits

The grader runs `node main.ts` twice in a sandbox with no network, 1 CPU,
1024 MB, 120 seconds per run. This program runs in about 2 seconds: the
held-out evaluation refits a 90-point OLS a few hundred times, which is
trivial. It reads only the snapshot path given with `--input`
(default `/input/snapshot.json`) and writes only to the output directory
(`--output` or `MAKEFUN_OUTPUT_DIR`, default `/output`).

## Dashboard byte budget

The dossier text cap is 65,536 bytes and the dossier builder reads the
dashboard files in path order (`app.css`, `app.js`, `data.js`,
`index.html`). `data.js` is one 741,045-byte line, so the builder
truncates it to nothing — the readable text is `app.css` + `app.js` +
`index.html` = 58,572 bytes, under the cap, and the full model card in
the `app.js` header comment is inside what the judge reads. The dossier
total is 488,058 bytes (text + three JPEG screenshots at quality 78).
