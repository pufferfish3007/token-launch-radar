# Contributing — Token Launch Radar

## Reproduce a run

```sh
# from the repository root, with the sealed snapshot at hand
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path/to/snapshot.json>
```

Node 22.18 or later, standard library only — nothing to install. The
program writes `out/board.json`, `out/data.js`, `out/dashboard/` and
`out/dossier.json`, then prints the row count. Open
`out/dashboard/index.html` in a browser; it renders entirely offline.

```sh
npm test                  # 24 tests (node:test, stdlib only)
node scripts/check.mjs    # byte budget, no-network, tests, determinism
node scripts/shot.mjs     # 3 JPEG screenshots from a fresh build (needs
                          # playwright-core in /tmp/shot + cached Chromium)
```

Two runs on the same snapshot must write byte-identical output. If they
do not, something non-deterministic crept in — find it before anything
else. There is no `Math.random` and no `Date.now()` anywhere in `main.ts`
or `lib/` for exactly this reason.

## Change the model

1. **Write the hypothesis first** — one paragraph in
   `docs/VALIDATION.md`, before any model code, saying what should
   improve and what would kill the idea.
2. **Gate every new term** on two held-out tests (5-fold and the
   older-to-newer time split) inside `lib/radar.ts` + `lib/validate.ts`,
   refitting on the training fold only. A term that wins one test and
   loses the other is dropped, and the loss is recorded in
   `docs/VALIDATION.md` and in the dashboard's term table. A tie
   (within ×0.01) is not a win.
3. **Odds candidates** must win on Brier *and* log-loss, both tests.
4. **Placebos must fail.** If a new term's noise or permutation control
   stops failing, the term is fitting noise — drop it.
5. **No data beyond the snapshot.** No hardcoded name→value lists, no
   guessed launch dates, no external fetches. The dashboard must render
   with no network and its source must stay under 64 KB of text
   (`node scripts/check.mjs` enforces both).
6. **Keep the modules small:** no logic file over 400 lines without a
   written reason. Add tests in `test/` for any new rule (fit, odds,
   lane, farm, schema).
7. **Keep the gate green:** board 100–4,000 rows, ranks 1..N, implied
   values non-increasing, watchlist 40/40, farm steps 3–12 strings of
   20–600 characters, 3 screenshots ≤512 KB (long side ≤1440, short side
   ≥800) that match the board.

## Check before submitting

```sh
node <kit>/cli/makefun.mjs check --kit <kit> --repo . --worktree --transcripts <bundle>
```

Zero failures. The transcripts check fails locally by design — the
bundle is made by the top-level agent after all subagents finish — but
every other check must pass.

## Screenshots

Take three, 1280×800, as JPEGs (quality 78 — the dossier budget is
under 550,000 bytes total): the board, a protocol's intel page, and the
relation graph. `node scripts/shot.mjs` does this from a fresh build
and fails on any JS error; rebuild afterwards so the dossier picks the
new shots up. They must show the dashboard built from the current
`board.json` — never an older board.
