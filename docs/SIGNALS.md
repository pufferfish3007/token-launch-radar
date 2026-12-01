# Signals — the ten-kind taxonomy (v5 §6.1)

A signal is a flag to look, never a recommendation. Every signal is
a rule on the snapshot's ten fields, computed the same way for every
protocol, in `lib/signals.ts` (`SIGNAL_RULES` holds the rule text the
dashboard shows). Strength is comparable only **within** a kind,
never across kinds: a growth z-score of 4 and a TVL ratio of 4 are
different units. The dashboard sorts by strength within the table,
and the kind column always names the rule.

Per-kind caps sum to 82, but the output is capped at **60** signals
total, strongest first across kinds (ties broken by slug). On the
sealed snapshot 45 signals fire, in 7 kinds.

## The ten kinds

| Kind | Rule | Strength | Cap | Fires on this snapshot |
|------|------|----------|----:|------------------------|
| `growth-outlier` (v4, kept exactly) | 7-day TVL change more than 2 standard deviations from its category mean (categories with <5 protocols with a change are skipped) | \|z\| | 12 | **12** |
| `tvl-outlier` (v4, kept exactly) | TVL at or above its category 95th percentile (categories with <5 protocols are skipped) | TVL / p95 | 8 | **8** |
| `single-chain-whale` (v4, kept exactly) | TVL $1B+ on exactly one chain | TVL / $1B | 10 | **0** — no board row has $1B+ on one chain |
| `seasoned-giant` (v5) | TVL at or above the 95th percentile of all 758 protocols ($2.22B) AND tracked 3y+ without a token | TVL/p95 + age/3 | 8 | **0** — no board row is both that big and that old |
| `momentum-surge` (v5) | 7-day TVL change +20% or more | change/10 | 8 | **8** |
| `momentum-crash` (v5) | 7-day TVL change −20% or worse | \|change\|/10 | 8 | **5** |
| `category-hot` (v5) | Its category's median 7-day change is +10% or more (categories with <5 protocols with a change are skipped) | median change/10 | 8 | **0** — the only category with a median ≥10% ("Uncollateralized Lending", +26.3%) has a single protocol, so the ≥5 rule skips it |
| `thin-evidence-whale` (v5) | TVL $1B+ but its category has fewer than 3 live-token comps behind the curve | TVL/$1B | 5 | **4** |
| `multi-chain-giant` (v5) | Runs on 4+ chains with TVL at or above the 90th percentile of all protocols | chains + TVL/p90 | 5 | **4** |
| `watchlist-seasoned` (v5) | On the watchlist and tracked 2y+ without a token | age in years | 8 | **4** |

## The three kinds that fire zero times

They are kept, not deleted, because the rules are real and a future
snapshot could fire them — and because deleting a rule that fires
zero times would hide the fact that the snapshot has no seasoned
giant, no single-chain whale and no hot category with enough
protocols to judge. Each zero is a data fact, checked by hand:

- **seasoned-giant:** the 95th percentile of all 758 TVLs is $2.22B;
  no board row clears it while also being 3y+ old. The biggest old
  protocols already have tokens.
- **single-chain-whale:** no board row combines one chain with $1B+
  TVL. Big single-chain protocols on this snapshot are either
  already tokenised or below $1B.
- **category-hot:** "Uncollateralized Lending" has a median 7-day
  change of +26.3% — but it holds a single protocol (3jane-lending),
  and the rule requires ≥5 protocols with a change, so that a
  one-protocol "category" cannot be hot. No other category's median
  reaches +10%.

## What a signal does not do

- It does not change a rank, a verdict, an implied value or an odds
  figure. Signals live beside the board, not in it.
- It does not say a protocol will launch. The fastest growers in
  the sample are often the ones that fall hardest next week — the
  momentum-surge flag is as much a warning as an invitation.
- It is not a second model. The three v4 kinds are kept byte-for-byte
  so the v5 taxonomy is a superset of v4's 20 flags, not a rewrite:
  v4 had growth-outlier (12), tvl-outlier (8) and single-chain-whale
  (0 on this snapshot too). v5 adds 25 more flags across the seven
  new kinds.

## How to read the Signals tab

One row per signal, strongest first. A protocol can carry several
kinds at once (Sentora Curator, for example, is a multi-chain giant
and a thin-evidence whale). The entity page lists the signals on
that protocol with the same detail strings. The watchlist page shows
each watchlist row's signal kinds as chips.
