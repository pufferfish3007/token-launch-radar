# Entities — Token Launch Radar v4

An "entity" here is a board protocol with its own intel page
(`#/protocol/<slug>`). Everything on the page is derived from the
snapshot's ten fields; nothing is fetched, and no protocol is priced by
name.

## What an entity page shows

1. **Identity** — name, rank, slug, category (linked), chains (linked),
   TVL, 7-day change, age, watchlist star.
2. **Labels** — every label the row carries, each with its rule written
   out (see below).
3. **Why this rank** — the decomposition `curve × growth × seasoning ≈
   implied`, `implied × odds = expected`, in words and numbers, plus the
   implied values of the rows immediately above and below. The rank is
   the implied value and nothing else; the farm verdict never moves it.
4. **Farm economics at your settings** — curve, growth, seasoning,
   implied, odds, expected, active hours, gas actions, break-even share
   and implied value, risk. The paragraph below them prices the position
   at the reader's capital and farmer share (defaults $500 / 0.05%).
5. **Farm timeline** — the 11-step plan placed on the hold calendar:
   day 0 funding and main actions, day 1–2 second and third actions,
   weekly actions every 7 days (the last one clamped to the hold day —
   see `lib/farm.ts`), hold complete and the claim + exit test on the
   hold day. Then the 11 steps in full.
6. **Signals on this protocol** — if the snapshot flags it as an
   outlier (see `docs/GRAPH.md`).
7. **Nearest neighbours in the graph** — up to 8 board protocols linked
   to it by shared chains or category, with the shared-chain count.

## Labels (derived, never assigned)

A label is a rule on snapshot fields, applied the same way to every
row. The table is also rendered on the Model & tests tab, with counts.

| Label | Rule | Rows |
|-------|------|------|
| `watchlist` | On the snapshot watchlist (TVL ≥ $50M, no token recorded, not a wrapped/staked/bridged product) | 40 |
| `single-chain` | Runs on exactly 1 chain — concentrated, not diversified | 113 |
| `multi-chain` | Runs on 3 or more chains | 63 |
| `fast-grower` | TVL up 10% or more in 7 days | 14 |
| `falling` | TVL down 10% or more in 7 days | 44 |
| `new-listing` | Tracked for under a year | 81 |
| `seasoned` | Tracked for 3 years or more without a token | 11 |
| `whale-tvl` | TVL at or above the 95th percentile of all 758 protocols | 2 |
| `thin-evidence` | Its category has fewer than 3 live-token comps behind the curve | 102 |

195 of 198 board rows carry at least one label. A label never changes
a rank, an implied value or a verdict — it is a sorting aid for a
reader, and the rule behind each one is printed next to it so the
reader can argue with it.

## Chain and category pages

`#/chain/<name>` (top 20 chains by board presence) and
`#/category/<name>` (all 53 categories) show the group's protocol count,
board count, TVL, median launch odds on the board, live-token comp
count (categories only), top FARM rows, and the board rows in that
group. A group with no board rows says so plainly and points at the
lanes tab for where its protocols went — it does not pretend to be
empty by accident.

## What an entity page does not show

- No launch date, no probability of launching on a date, no "days to
  TGE". The snapshot carries no launch dates.
- No holder count, no wallet, no transaction history, no points
  balance. The snapshot carries none of these.
- No recommendation. FARM / THIN / SKIP is a verdict at stated
  settings ($500, 0.05% share, $100/h bar), not advice; the break-even
  figures are printed beside it so the reader can re-price the row at
  their own settings.
