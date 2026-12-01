# Hunt — the hunter system (v5 §6)

The hunt page (`#/hunt`) answers three questions a token hunter
asks every morning: **what should I look at first, what would change
the answer, and what looks like something that already launched?**
Everything on the page is computed by the pipeline from the
snapshot's ten fields and read from `data.js` — the dashboard never
computes a hunt number itself.

## Hunt Score (0–100)

A triage aid, not a value model. It ranks rows for a hunter's
attention from four already-validated components, with weights fixed
a priori — never fitted to the board:

| Component | Weight | Formula (0–100) |
|-----------|-------:|-----------------|
| Value | 40% | Expected value as a share of the board maximum |
| Launch odds | 25% | Launch odds × 100 |
| Momentum | 20% | 7-day change mapped linearly from −20% → 0 to +20% → 100; unknown change scores 50 |
| Risk | 15% | (9 − risk score) / 9 × 100 |

Score = 0.40 × value + 0.25 × odds + 0.20 × momentum + 0.15 ×
risk, rounded to one decimal. Top of the board on this snapshot:
Sentora Curator 68.3 (value 100, odds 15.3, momentum 55.9, risk
88.9). Bottom: Monarq 6.3. FARM rows score 19.2–68.3.

**The ranking check, stated honestly.** Hunt Score does **not**
separate FARM from SKIP cleanly: the lowest FARM score is 19.2 and
the highest SKIP score is 38.4, so some SKIP rows outscore some
FARM rows on momentum and risk. Spearman correlation with implied
value is 0.577, and 10 of the top 10 by Hunt Score are FARM — the
top of the list is right, the boundary is not. The hunt page states
this. Use the score to choose where to look, never as a verdict. It
never changes a rank, a verdict or an implied value.

**What changed vs the implied ranking.** The top 10 by Hunt Score
shares 8 of 10 rows with the top 10 by implied value; the
highest-ranked row that enters only on Hunt Score is Figure Markets
Prime (#14, score 46.4). If that overlap were 10 of 10, the score
would add nothing; if it were 0 of 10, the score would be noise.
Eight is the honest middle: mostly the same rows, with momentum and
risk promoting a few.

## THIN triggers — what would flip it

Every THIN row (57) carries the smallest change that makes it FARM,
holding capital ($500), gas and the $100/h bar fixed, computed by
binary search:

- **The implied-value rise**: the smallest multiplier on the
  expected value that flips the verdict. Closest first: Tydro needs
  +3% (to $13.6M from $13.2M), Galaxy Curation +7%, Saturn +10%.
- **The farmer-share rise**: the smallest share at the current
  implied value that flips it (Tydro: 0.052% instead of 0.05%).
- The trigger names the closer one in relative terms.

A trigger is a monitoring condition, not a prediction: "watch Tydro;
if its implied value rises 3%, it becomes FARM" is actionable in a
way "THIN" is not. The share is rounded up and shown to three
decimals of a percent so a threshold of 0.052% never prints as
"0.05% instead of 0.05%".

## Watchlist intel — all 40, with a reason and a trigger

The watchlist page (`#/watchlist`) lists every watchlist protocol
on the board with:

- **Reason**: TVL, age, category, chain count, implied value and
  odds in one line. Example: "Steakhouse Financial — TVL $2.75B, no
  token, 1.5y tracked, Risk Curators, 11 chains — implied $69.3M,
  odds 15%".
- **Signals**: its signal kinds as chips (Steakhouse Financial:
  `multi-chain-giant`, `thin-evidence-whale`).
- **Trigger**: for FARM rows, the launch itself — "Already FARM —
  the trigger is the launch itself; watch the protocol's own
  announcements, never a stranger's link." For THIN rows, the flip
  condition from above.

A watchlist protocol that already launched sits in the lanes
instead; the page covers the 40 on the board.

## Launch candidates — what looks like a launched comp

For each board row, the median distance — in standardised (logTVL,
growth, age) space, standardised on the comps' mean and sd — to its
5 nearest live-token comps. Closest on this snapshot: Qearn (0.155;
nearest: Yield Yak Aggregator, Anvil, Belt Finance, Badger DAO,
Synapse), Kava Mint (0.174), 9Summits (0.245).

**The separation check.** Comps sit at a median distance of 0.66
from each other; board rows sit at 0.72. The board is further from
the launched population than the launched are from each other, so
the distance reads as resemblance, not a launch probability. If the
two medians were equal, the distance would mean nothing, and the
page would say so.

## The daily workflow

1. Open `#/hunt`. Read the top 5 — they are the rows worth a
   morning's attention.
2. Read the top 3 risks (on this snapshot: Lightning Network, Set
   Protocol, DeFi Saver Asset Management) — the FARM/THIN rows
   most likely to hurt.
3. Read the closest THIN rows to FARM and set the watch: Tydro at
   +3%, Galaxy Curation at +7%.
4. Check the watchlist page for anything that moved — a new signal
   kind on a watched row is the change that matters.
5. Open an entity page for anything on the list; the farm plan,
   the break-even share and the Hunt Score components are all
   there, with a copy-summary button for the note.

## What the hunter system does not do

- It does not predict a launch date, for any protocol.
- It does not override the board: the rank is the implied value,
  the verdict is the farm economics, and the Hunt Score is a
  separate column a hunter can sort attention by.
- It does not use any data beyond the snapshot's ten fields. The
  live backend (`live/`, `docs/LIVE-BACKEND.md`) is the separate,
  optional answer to "what would I watch tomorrow" — the hunt page
  is the answer for this snapshot.
