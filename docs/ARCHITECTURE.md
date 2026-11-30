# Architecture — Token Launch Radar v3

## Data flow

```
sealed snapshot (input/snapshot.json, 758 protocols, 40 watchlist)
        │
        ▼
main.ts  ── parseSnapshot() ──► Snapshot
        │
        ▼
lib/radar.ts  buildRadar(snap)
        │
        ├─► compPoints()        live-token comps, cleaned (90)
        ├─► ols()               global log-log curve fit
        ├─► evalModel() × 12    every candidate, 5-fold + LOO + time-split
        ├─► gating              ship only what wins BOTH held-out tests
        ├─► odds tests          Brier + log-loss, 5-fold + time-split
        ├─► board               198 rows, ranked by implied value
        ├─► lanes               all 758 protocols, 4 named lanes
        └─► farm economics      11-step plan, net, net/hour, break-even, risk
        │
        ▼
main.ts writes /output
        ├─► board.json          { rows: [...] }
        ├─► data.js             window.RADAR = { meta, validation, rows, live, lanes, lane_rows }
        ├─► dashboard/          index.html + app.css + app.js (+ data.js copy)
        ├─► screenshots/        3 PNGs, copied from the repo
        └─► dossier.json        buildDossier() from vendor/makefun-board.ts
```

## Files

| Path | What it is |
|------|-----------|
| `main.ts` | Entrypoint, Node 22 stdlib only. Reads the snapshot, refuses a bad board, writes `/output`. |
| `lib/radar.ts` | The whole model: comps, curve, term tests, odds tests, lanes, farm plans, risk. |
| `vendor/makefun-board.ts` | The kit's dossier library. **Do not edit.** |
| `dashboard/index.html` | Thin shell: loads `../data.js` then `app.js`. |
| `dashboard/app.css` | Pro-terminal dark theme. |
| `dashboard/app.js` | Renders board, lanes, live tokens, model tests, detail view, compare, CSV export — all offline. |
| `dashboard/data.js` | Not a source file: written by `main.ts` beside the page at run time. |
| `board.json` | The board `main.ts` wrote for the sealed snapshot. |
| `screenshots/` | 3 PNGs of the dashboard (board, detail, filtered+compare). |
| `docs/` | `ARCHITECTURE.md` (this file), `MODEL.md`, `VALIDATION.md`, `DATA.md`. |
| `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `LICENSE` | Repo front door, history, reproduction guide, MIT. |

## Determinism

- No `Math.random`, no `Date.now()`, no network anywhere in `main.ts`
  or `lib/radar.ts`. The noise control derives its multiplier from an
  FNV-1a hash of the slug; the label-permutation placebo rotates labels
  by a fixed 37 places.
- Every sort has a slug tie-break, so equal values order identically.
- Two runs of `main.ts` on the same snapshot write byte-identical
  `board.json`, `data.js` and `dossier.json`. (Screenshots are copied
  inputs, not generated, so they are identical too.)

## Runtime limits

The grader runs `node main.ts` twice in a sandbox with no network, 1 CPU,
1024 MB, 120 seconds per run. This program runs in about 2 seconds: the
held-out evaluation refits a 90-point OLS a few hundred times, which is
trivial. It reads only the snapshot path given with `--input`
(default `/input/snapshot.json`) and writes only to the output directory
(`--output` or `MAKEFUN_OUTPUT_DIR`, default `/output`).
