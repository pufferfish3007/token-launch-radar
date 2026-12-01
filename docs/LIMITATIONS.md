# Limitations — Token Launch Radar v4

What this radar cannot do, what v4 fixed, and what it deliberately does
not try. Every item of the v4 audit (§3 of the v4 megaprompt) is answered
here — fixed, or recorded with the reason it cannot be fixed legally
inside this bounty.

## Coding audit (C1–C10)

| # | Finding in v3 | v4 status |
|---|---------------|-----------|
| C1 | Monolith: `lib/radar.ts` 1,154 lines held snapshot, comps, fit, odds, lanes, farm and validation | **Fixed.** Split into `lib/snapshot.ts` (73), `lib/comps.ts` (78), `lib/fit.ts` (287), `lib/odds.ts` (275), `lib/lanes.ts` (380), `lib/farm.ts` (156 + timeline clamp), `lib/validate.ts` (99), `lib/board.ts` (107), `lib/report.ts` (141), `lib/radar.ts` (370, orchestration only), `lib/types.ts` (276), `lib/util.ts` (69). No logic file is over 400 lines. |
| C2 | Zero tests, no `package.json`, no CI | **Fixed.** 24 tests in `test/` (`node:test`, stdlib only) covering fit, odds, lanes, farm and schema; `package.json` with `test`/`build`/`check`/`shot`; `.github/workflows/ci.yml` runs test + check on every push. |
| C3 | No snapshot schema validation — a missing field surfaced as a crash | **Fixed.** `parseSnapshot` in `lib/snapshot.ts` checks all ten fields per protocol and throws naming the slug and the field. It accepts the real snapshot's quirks (null `listed_at`, a `mcap_usd` of −1) instead of rejecting them. |
| C4 | Only 90 of 158 live-token protocols survive comp cleaning | **Tested, not fixable by loosening.** §5.1 loosened each cleaning rule one at a time; every ablation lost or tied at least one held-out test (no-badcat ×3.02/×2.72, no-ratio ×3.77/×1.84). The cleaning stays. See `docs/VALIDATION.md`. |
| C5 | Single global curve, growth exponent fixed at 2 | **Tested.** Quadratic (×3.73/×2.23), piecewise (×3.43/×2.33) and exponents {1, 1.5, 2.5, 3} all lost. Exponent 2 is already optimal. |
| C6 | Chain concentration never tested as a term | **Tested.** Herfindahl-style terms logn (×3.27/×2.20) and invn (×3.32/×2.10) both lost the fold. |
| C7 | Gas per chain is an assumption the farm economics stand on | **Measured, not just stated.** §5.8: the FARM count is 32 whether gas is halved or raised by half (32/63/103 → 32/57/109 → 32/47/119). Gas decides the thin rows, not the farm rows. The table itself stays a stated assumption in `lib/farm.ts`. |
| C8 | Dossier 629,930 bytes; the leaderboard tie-break punishes large artifacts | **Fixed to 488,058 bytes (−22%), under the 550,000 target — but not the way the megaprompt prescribed.** The prompt asked to trim `data.js`; that was not done, because the dossier builder truncates `data.js` to nothing (it is one 741,045-byte line, and `fileHead` returns null for it), so trimming it would not move the dossier by a byte. The saving came from the screenshots: three JPEGs at quality 78 (320,640 bytes raw) instead of three PNGs (445,838). Dashboard text grew 34,252 → 58,572 bytes and is still under the 65,536 cap. |
| C9 | No build script / lint / format | **Partly fixed.** `package.json` has `test`, `build`, `check`, `shot`. No linter or formatter was added: the repo is stdlib-only by design (the grader runs `node main.ts` with no install step), and `node --check` plus the test suite serve as the gate. A formatter would be a dependency for no grading benefit. |
| C10 | Minimal error handling — a bad snapshot crashes without a message | **Fixed.** `parseSnapshot` names the file, slug and field; `boardIssue` names the exact gate that failed (row count, missing watchlist slug, wrong rank, rising implied value, bad farm-step count or length); `main.ts` exits 1 with the message on stderr and 2 when the snapshot is missing. |

## Usage audit (U1–U12)

| # | Finding in v3 | v4 status |
|---|---------------|-----------|
| U1 | No entity page — a protocol is only a table row | **Fixed.** Hash-routed intel pages (`#/protocol/<slug>`): labels with rules, "why this rank", farm timeline + 11-step plan, signals, nearest graph neighbours, chain/category links. |
| U2 | No relation graph | **Fixed.** SVG graph on `#/graph`: 198 nodes sized by TVL and coloured by verdict, 699 edges to the top-4 neighbours by shared chains then TVL, radial by category, deterministic. See `docs/GRAPH.md`. |
| U3 | No flow view — lanes are only lists | **Fixed.** `#/flows`: lane totals, top-8 chain totals, and 32 lane→chain links with TVL bars. The one assumption (TVL split equally across a protocol's chains) is stated on the page and in `docs/GRAPH.md`. |
| U4 | No systematic labels | **Fixed.** Nine derived labels with definitions and counts (`docs/ENTITIES.md`); 195 of 198 board rows carry at least one. No label changes a rank or a verdict. |
| U5 | No smart-money signals — outliers unmarked | **Fixed as far as the snapshot allows.** 45 signals in ten kinds (see `docs/SIGNALS.md`). True smart-money signals (wallets, flows, holders) are **impossible here**: the snapshot carries no wallet, transaction or holder data, and fetching it is forbidden. The signals are labelled outliers, never "smart money". |
| U6 | No saved view / deep link | **Fixed.** Hash routing for every view (`#/board`, `#/hunt`, `#/watchlist`, `#/protocol/<slug>`, `#/chain/<name>`, `#/category/<name>`, `#/graph`, `#/flows`, `#/signals`, `#/lanes`, `#/live`, `#/model`) and named saved views in `localStorage` (search, filters, sort). |
| U7 | No keyboard shortcuts | **Fixed.** `/` search, `f` FARM-only toggle, `c` jump to compare, `1–5` board/lanes/graph/model/hunt, `Esc` back to board (or blur while typing). Listed in the footer. |
| U8 | Farm plan is text only, no sense of time | **Fixed in list form, not as the SVG bar the prompt asked for.** Each entity page shows the plan as a timeline (step → day → minutes). An SVG bar would carry the same information at a large byte cost against the 65,536-byte dashboard budget; the list is the honest trade. |
| U9 | No "why this rank" | **Fixed.** Every entity page decomposes the rank: curve × growth × seasoning ≈ implied, implied × odds = expected, plus the implied values of the rows immediately above and below. |
| U10 | No chain & category pages | **Fixed.** `#/chain/<name>` (top 20 chains) and `#/category/<name>` (53 categories): protocol count, board count, TVL, median odds, comp count, top FARM rows, and the board rows in that group. |
| U11 | No fuzzy search, no accessibility, no mobile layout | **Fixed.** Substring search falls back to subsequence (fuzzy) matching; tabs carry `role="tablist"`/`aria-selected`, inputs carry `aria-label`, the graph SVG carries `role="img"` and an `aria-label`; the board becomes cards at 360px with no horizontal scroll (proof: `docs/responsive-360.jpg`, checked by `scripts/shot.mjs`); a light theme is one tap away and persists in `localStorage`. |
| U12 | Compare is lost on reload | **Fixed.** The compare selection (up to 3) persists in `localStorage`, as do capital and farmer share. |

## What cannot be fixed inside this bounty

- **The model.** Twenty-three value-model candidates and nine odds
  candidates lost across v3+v4+v5. The snapshot's pricing signal is
  one log-log line; a better fit needs historical prices, token supply
  or holder data, none of which the snapshot carries and none of which
  may be fetched. The 99% judge win rate sometimes asked for is not
  achievable — the highest rate ever observed on this leaderboard is
  96.77% — and this repo never promises it. The one unconfirmed lead,
  the age regimes (§7.5), needs young comps in a time-split training
  set, which only a second snapshot could give.
- **The submission gate.** v5 fails its own §11.7–§11.8 gate (mock-judge
  3 wins, need ≥4; no hypothesis won), so under the megaprompt's rules
  it must not be submitted. See `docs/VALIDATION.md`.
- **On-chain truth.** No holder counts, no transactions, no wallet
  labels, no points programs, no launch dates. Every "Arkham-level"
  feature in v4 (entity pages, graph, flows, labels, signals) is derived
  from the snapshot's ten fields by rules written in code; the derivation
  is documented, and the features never claim data they do not have.
- **The time-split test set.** 39 comps. A ×2.09 and a ×2.23 on 39
  points are not cleanly separable, which is why the gate demands a win
  on both tests and treats a split as a loss.
- **Gas.** A stated assumption, measured to be immaterial to FARM
  (§5.8) but still an assumption; no live fee feed is consulted.
