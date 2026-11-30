# Data dictionary — Token Launch Radar v3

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
| `chains` | string[] | Chains the protocol runs on | Gas per action (first chain), risk score (count), display |
| `tvl_usd` | number | Total value locked, whole dollars | The curve's input; board and lane sorting |
| `change_7d` | number \| null | TVL change over 7 days, in percent (null when unreported) | Growth term; risk score |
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

## What the snapshot does not contain

No ranking, no implied value, no farm plan, no airdrop flag, no launch
date, no token supply, no points program, no on-chain activity counts.
Anything the radar says about those is derived from the ten fields
above — or it is not said at all.
