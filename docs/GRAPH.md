# Graph, flows and signals — Token Launch Radar v4

How the relation graph, the TVL flows and the outlier signals are built
from the snapshot's ten fields. Every rule is code in `lib/lanes.ts`;
this document is the same rules in words, so a reader can check them.

## Relation graph (`#/graph`)

- **Nodes:** the 198 board protocols. Node size is TVL (radius 8–10,
  log-scaled); node colour is the farm verdict at the reader's settings
  (green FARM, amber THIN, grey SKIP). The colour is the verdict, not
  the rank.
- **Edges:** two protocols are linked when they share a chain or a
  category. Each protocol keeps its **top 4 neighbours**, ranked by
  shared chains (more first), then by TVL (larger first). That gives
  699 edges — dense enough to see structure, sparse enough to read.
- **Layout:** radial by category. Categories are ordered by their
  largest board row's rank; each category takes an angular span
  proportional to its board rows, and within it protocols sit by rank,
  radius growing with rank. The layout is deterministic: the same
  snapshot always draws the same graph (positions are computed in
  `buildGraph`, not laid out by a physics simulation).
- **What an edge means:** "these two protocols run on a chain in
  common, or sit in the same category". It is not a flow of funds, not
  a shared team, not a shared investor — the snapshot cannot say any of
  those, so the graph does not claim them. Same-chain neighbours are
  the ones a farmer or an airdrop hunter would compare a protocol with,
  and the entity page lists them for exactly that reason.

## TVL flows (`#/flows`)

- **Lanes:** the four lanes from `classifyLanes`, with protocol counts
  and total TVL. The lanes sum to all 758 protocols.
- **Chains:** the top 8 chains by TVL, with protocol counts and total
  TVL.
- **Links:** lane → chain flows, 32 of them, with TVL bars scaled to
  the largest flow.
- **The one assumption, stated on the page:** a protocol's TVL is split
  **equally across its chains**. The snapshot reports one TVL per
  protocol, not per chain, so any per-chain split is an allocation, and
  equal split is the least presumptuous one. A protocol on 4 chains
  contributes a quarter of its TVL to each. If the real split is
  concentrated on one chain, the flows understate that chain and
  overstate the others — the reader is told this before the numbers.

## Outlier signals (`#/signals`)

Two kinds, both computed from the snapshot alone. A signal is a flag to
look, not a recommendation.

| Kind | Rule | Count |
|------|------|-------|
| `growth-outlier` | 7-day TVL change more than 2 standard deviations from its category's mean change (z-score > 2, per category) | 12 |
| `tvl-outlier` | TVL at or above its category's 95th percentile | 8 |

Strength is the z-score (growth) or the TVL-to-p95 ratio (TVL). The
fastest growers in the sample are often the ones that fall hardest the
next week; the signal marks the movement, it does not endorse it. No
signal is ever called "smart money": the snapshot has no wallet or
transaction data, and no signal here is built from any.

## Aggregates

- **Chains** (`D.chains`, top 20): protocol count, board count, TVL,
  median launch odds on the board, top-3 FARM slugs.
- **Categories** (`D.categories`, all 53): protocol count, board count,
  TVL, median launch odds, live-token comp count, top-3 FARM slugs.
- Median odds is null for a group with no board rows. The groups are
  computed at run time from the snapshot; they are not a fixed list.
