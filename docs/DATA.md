# Data dictionary — Token Launch Radar v5

## The snapshot

`input/snapshot.json`, sealed 2026-11-14, fetched once from DefiLlama's
public API. `as_of` is the fetch date, `source` names the endpoint and
fetch time, `floor_usd` is the watchlist floor ($50,000,000).
`protocols` holds every protocol at or above $5,000,000 TVL, one object
each, sorted by `slug`. `watchlist` names the 40 protocols the house's
rule kept.

## Snapshot fields (exactly ten per protocol)

| Field | Type | Meaning | How the radar uses it |
|-------|------|---------|----------------------|
| `slug` | string | DefiLlama slug, unique | Identity, sorting tie-break, noise-control hash |
| `name` | string | Display name | Display; versioned-name and exchange-name rules |
| `category` | string \| null | DefiLlama category (null when none) | Set-aside rule, pooled-offset candidates, risk score, display filter |
| `chains` | string[] | Chains the protocol runs on | Gas per action (first chain), risk score (count), graph edges, TVL flows, display |
| `tvl_usd` | number | Total value locked, whole dollars | The curve's input; board and lane sorting; graph node size; flow weights |
| `change_7d` | number \| null | TVL change over 7 days, in percent (null when unreported) | Growth term; risk score; growth-outlier signals |
| `mcap_usd` | number \| null | Token market cap (null when no token recorded) | Comp fitting (y); live-token tab; lane split |
| `listed_at` | string \| null | UTC day DefiLlama began tracking it (null when unknown) | Age, seasoning, time-split tests, odds bands |
| `gecko_id` | string \| null | CoinGecko id (null when no token recorded) | Token detection; comp cleaning |
| `symbol` | string \| null | Token symbol (null when no token recorded) | Token detection; set-aside rule |

"A protocol records no token" means both `gecko_id` and `symbol` are
null. It is never stated as "has no token": a protocol may hold a token
its DefiLlama record does not carry.

## Derived fields (computed at run time, never in the snapshot)

| Field | Meaning |
|-------|---------|
| `age_years` | Years from `listed_at` to `as_of`; null when unlisted |
| `curve_value_usd` | `10^(intercept + slope × log10(TVL))` |
| `growth_factor` | From `change_7d`, clamped (see `docs/MODEL.md`) |
| `seasoning` | From age (see `docs/MODEL.md`) |
| `implied_value_usd` | curve × growth × seasoning, rounded, ≥ $1 |
| `launch_odds` | Age-band rate, shrunk (see `docs/MODEL.md`) |
| `expected_value_usd` | implied × odds, rounded, ≥ $1 |
| `net_usd`, `net_per_hour_usd` | Farm economics at $500 / 0.05% share |
| `break_even_share` | Share that makes net exactly $0 |
| `break_even_implied_usd` | Implied value that breaks even at the standard share |
| `risk_score`, `risk_label` | Heuristic 0–9 (see `docs/MODEL.md`) |
| `verdict` | FARM / THIN / SKIP from net and net/hour |
| `farm_steps` | 11 concrete steps with minutes and gas per step |
| `labels` | Derived labels per board row (see `docs/ENTITIES.md`) |
| `gas_actions`, `hold_days`, `hours_total` | Farm plan shape: actions, hold days, active hours |
| `capital_usd`, `gas_usd` | Position capital ($500) and gas per action for the row's first chain |

## Derived aggregates (computed at run time, in `data.js`)

| Field | Meaning |
|-------|---------|
| `labels` | The 9 label definitions with rules and row counts |
| `graph` | 198 nodes (x, y, radius, verdict, category) and 699 edges (top-4 neighbours) |
| `flows` | 4 lanes, top-8 chains, 32 lane → chain links (TVL split equally across chains) |
| `hunt` | The hunter system (v5): Hunt Scores with components, top 5, top risks, the `changed` sentence, watchlist intel (reason, signals, trigger per row), launch candidates with distances and nearest comps, the separation check, THIN triggers, and the ranking check |
| `signals` | 45 signals in ten kinds (see `docs/SIGNALS.md`) with kind, detail and strength |
| `chains` | Top 20 chains: protocol/board counts, TVL, median odds, top FARM slugs |
| `categories` | All 53 categories: protocol/board counts, TVL, median odds, comp count, top FARM slugs |
| `gas_sensitivity` | FARM/THIN/SKIP at gas ×0.5, ×0.75, ×1, ×1.25, ×1.5 (see `docs/VALIDATION.md` §5.8) |
| `gas_breakeven` | Per-FARM-row gas break-even: min/median/max multiplier and how many of 32 survive doubled gas (v5 §7.8) |
| `v4_candidates`, `comps_tests` | Every v4 candidate and comps ablation with its two held-out numbers and decision |
| `v5_candidates`, `v5_odds_tests` | Every v5 value candidate and logistic odds variant with its held-out numbers and decision |

## What the snapshot does not contain

No ranking, no implied value, no farm plan, no airdrop flag, no launch
date, no token supply, no points program, no on-chain activity counts.
Anything the radar says about those is derived from the ten fields
above — or it is not said at all.
