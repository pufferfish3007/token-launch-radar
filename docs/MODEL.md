# Model card — Token Launch Radar v4

> v4 ships the v3 model unchanged. Every v4 candidate lost both
> held-out tests; the numbers below are therefore the v3 numbers, and
> the v4 rows in the term table are all DROP. See `docs/VALIDATION.md`
> for the full v4 candidate tables and the mock-judge.

## What the model is

A log-log valuation curve fitted on live-token protocols, adjusted by the
protocol's own growth and seasoning, multiplied by launch odds. Every
term is gated by two held-out tests (see `docs/VALIDATION.md`).

```
log10(FDV) = 3.194 + 0.498 × log10(TVL)      fitted on 90 comps
implied    = curve(TVL) × growth × seasoning
expected   = implied × launch_odds
```

## Terms

| Term | Formula | Status in v3 |
|------|---------|--------------|
| Curve | OLS on `log10(market cap)` vs `log10(TVL)` over 90 cleaned comps | Ships (the base) |
| Growth | 7-day TVL change, clamped to ±20%, squared, then `^slope`, clamped to [0.70, 1.30] | Ships (passes both tests vs curve alone) |
| Seasoning | 0.80 + 0.20 × min(age, 3)/3; 0.90 when age is unknown | Ships (passes both tests vs curve alone) |
| Launch odds | Age-band token rate, 75% band weight + 25% global rate (global rate 0.21), clipped to [0.05, 0.85] | Ships (beats v2 odds on Brier and log-loss, both tests) |
| Pooled category offsets (k=5, 10, 20) | Mean residual per category, shrunk by n/(n+k) | **Dropped** — best case (k=10) ties fold and wins time; a tie is not a win |
| Ensemble (half global, half pooled k=10) | Log-space average | **Dropped** — loses fold (×3.05 vs ×2.92) |
| Winsorized growth (comps p5/p95: −17.9% / +0.5%) | Same growth, change clamped to the comps' percentiles | **Dropped** — fold is an exact tie with the base |
| Hazard-shaped seasoning | Seasoning rescaled from the age-band token rate | **Dropped** — wins time (×2.09) but loses fold (×3.07) |
| Raw category intercepts | Unshrunk mean residual, categories with ≥10 comps | **Dropped** — no held-out gain (v2 record) |
| Noise control (placebo) | Deterministic random multiplier per slug | Fails (×3.35 vs ×3.21 curve-only), as a placebo must |
| Label permutation (placebo) | FDV labels rotated 37 places, curve refit | Fails (×3.52), as a placebo must |
| Quadratic curve (v4) | Adds (log10 TVL)² to the curve | **Dropped** — ×3.73/×2.23, loses fold badly |
| Piecewise curve (v4) | Second slope above median TVL | **Dropped** — ×3.43/×2.33, loses both |
| Chain-concentration terms (v4) | log10(chain count) / 1/chain count | **Dropped** — ×3.27/×2.20 and ×3.32/×2.10, lose fold |
| Growth exponents 1 / 1.5 / 2.5 / 3 (v4) | (1+w)^exp instead of the square | **Dropped** — best case a fold tie with a time loss; exponent 2 is optimal |
| Pooled category × first-chain offsets, k=5/10/20 (v4) | Offsets per category × first chain, shrunk by n/(n+k) | **Dropped** — best ×2.97/×2.23, loses fold |
| Three-model ensemble (v4) | Global + pooled k=10 + piecewise, fixed equal thirds | **Dropped** — ×3.07/×2.14, loses fold |
| Comps ablations (v4) | Loosen each cleaning rule one at a time | **Dropped** — no-badcat ×3.02/×2.72, no-ratio ×3.77/×1.84; the ratio window is doing real work |
| Odds: chain effects (v4) | Single- vs multi-chain / Ethereum-first-chain on age-band odds | **Dropped** — each wins one test and loses the other (split) |

## Comps (the 90)

Live-token protocols with market cap and TVL above zero, a Gecko id and
a symbol, excluding bridge / canonical bridge / liquid staking /
liquid restaking / restaked BTC / CEX categories, versioned listings
(`Name V2`, `Name 2.0`), and market-cap/TVL ratios outside [0.002, 50].
Comps by category: Lending 14, Dexs 11, RWA 9, Yield 8, Basis Trading 7,
the rest ≤4. That thin spread is exactly why pooled offsets cannot earn
their keep: 24 of 28 categories have ≤4 comps.

## Launch odds

Odds are the age band's token rate — the share of protocols in that band
that already have a token — shrunk toward the global rate. The band
rates rise with age: 8.6% (<1y), 13.4% (1–2y), 18.7% (2–3y), 33.3%
(3y+), 37.4% (unknown age). The dashboard shows the curve as measured,
with the survivorship caveat: protocols that survive three years without
a token are the ones that were always going to launch one. No launch
date is predicted.

## Farm economics

- **Position:** fixed $500 capital, 0.05% farmer share (the dashboard
  lets the reader change both; the board is computed at the defaults).
- **Gas:** per on-chain action, by the protocol's first chain — Ethereum
  $9, Solana $1, Base/Arbitrum/Optimism/Polygon/BSC/Avalanche/Bittensor/
  Ink/Monad/Hyperliquid L1/Berachain/Plasma/Unichain/Robinhood Chain $1–2,
  Tron $2, Bitcoin $3, anything else $2. These are **stated assumptions**,
  not measured fees.
- **Plan:** 11 steps, 5.2–7.2 active hours over 30–60 hold days
  (30 days under a year old, 45 days at 1–2 years, 60 days older).
- **Net:** farmer share × expected value − capital − gas × actions.
- **Net/hour:** net ÷ active hours. **FARM** needs net > $0 and
  net/hour ≥ $100.
- **Break-even share:** (capital + gas × actions) ÷ expected value — the
  share that makes net exactly $0.
- **Break-even implied value:** (capital + gas × actions) ÷ (0.05% ×
  launch odds) — the implied value that breaks even at the standard
  share and odds.
- **Risk score (0–9, heuristic, snapshot fields only):** +3 TVL falling
  faster than 10% in 7 days (+1 falling at all or unreported); +1
  single-chain; +2 TVL under $100m (+1 under $1bn); +2 age unknown
  (+1 under a year); +1 category with fewer than 3 comps. 0–2 LOW,
  3–5 MEDIUM, 6+ HIGH.

## Lanes

Every one of the 758 protocols sits in exactly one lane, by rules in
code (`isExchange`, `isSetAside`, `hasToken` in `lib/lanes.ts` and
`lib/snapshot.ts`):

| Lane | Count | Rule |
|------|-------|------|
| On the board | 198 | Pre-token, not set aside |
| Token-adjacent — no launch of its own | 348 | Version, bridge, staking or wrapped product of a traded token, or a listing of such a symbol |
| Exchange — not a launch candidate | 54 | CEX category or an exchange name |
| Already has a token | 158 | Token already trades |

## Labels, graph, flows, signals (v4 — derived, not modelled)

- **Labels:** nine rules on snapshot fields (see `docs/ENTITIES.md`);
  they never change a rank or a verdict.
- **Graph:** 198 nodes, 699 edges to top-4 neighbours by shared chains
  then TVL; radial by category, deterministic (see `docs/GRAPH.md`).
- **Flows:** lane → chain TVL links, with the equal-split-across-chains
  assumption stated on the page.
- **Signals:** 20 outliers (12 growth, 8 TVL) by per-category z-score
  and p95 rules. No signal is called "smart money".

## What the model does not do

- It does not predict whether or when a token launches.
- It does not use any data beyond the sealed snapshot.
- It does not price any protocol by name: there is no name→value list
  anywhere in the code.
