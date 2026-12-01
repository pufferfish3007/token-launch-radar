// The hunter system (v5 §6). Everything here is computed by the
// pipeline from the snapshot's ten fields and shown by the dashboard
// — the dashboard never computes a hunt number itself. Hunt Score
// (0-100) is a TRIAGE aid, not a value model: it ranks rows for a
// hunter's attention from four already-validated components —
// expected value, launch odds, momentum and risk — with weights fixed
// a priori (40/25/20/15). It does not change a rank, a verdict or an
// implied value, and §6.2's ranking check measures honestly whether
// it even ranks FARM above SKIP. Launch candidates (§6.5) measure how
// much a pre-token protocol looks like the comps that already
// launched: the median distance, in standardised (logTVL, growth,
// age) space, to its 5 nearest comps. The separation check reports
// whether comps really do sit closer to comps than board rows do —
// if they did not, the distance would mean nothing.

import type { BoardRow, Signal, Snapshot, SnapProtocol } from './types.ts';
import type { CompPoint } from './comps.ts';
import { farmVerdict } from './farm.ts';
import { bandRates } from './odds.ts';
import { clamp, median, yearsBetween } from './util.ts';

export interface HuntRow {
  slug: string;
  score: number;
  value: number;
  odds: number;
  momentum: number;
  risk: number;
}

export interface ThinTrigger {
  slug: string;
  name: string;
  needImpliedUsd: number;
  gapPct: number;
  needShare: number;
  trigger: string;
}

export interface WatchlistIntel {
  slug: string;
  name: string;
  reason: string;
  signals: string[];
  trigger: string;
}

export interface LaunchCandidate {
  slug: string;
  name: string;
  distance: number;
  nearest: string[];
}

export interface HuntData {
  scores: HuntRow[];
  top5: string[];
  topRisks: string[];
  changed: string;
  watchlist: WatchlistIntel[];
  candidates: LaunchCandidate[];
  candidateSeparation: { compsMedian: number; boardMedian: number };
  thinTriggers: ThinTrigger[];
  rankingCheck: { farmAboveSkip: boolean; farmMin: number; skipMax: number; spearman: number; top10Farm: number };
}

/** Hunt Score components, each 0-100. Value is the expected value's
 *  share of the board maximum; odds is the launch odds; momentum maps
 *  a -20%/+20% 7-day change to 0/100 (unknown change scores 50);
 *  risk inverts the 0-9 risk score. Weights: 40/25/20/15, fixed a
 *  priori — never fitted to the board. */
export function huntScore(r: BoardRow, maxExpected: number): HuntRow {
  const value = maxExpected > 0 ? clamp((r.expected_value_usd / maxExpected) * 100, 0, 100) : 0;
  const odds = r.launch_odds * 100;
  const momentum = r.change_7d === null ? 50 : clamp(((r.change_7d + 20) / 40) * 100, 0, 100);
  const risk = ((9 - r.risk_score) / 9) * 100;
  const score = Math.round((0.4 * value + 0.25 * odds + 0.2 * momentum + 0.15 * risk) * 10) / 10;
  return {
    slug: r.slug,
    score,
    value: Math.round(value * 10) / 10,
    odds: Math.round(odds * 10) / 10,
    momentum: Math.round(momentum * 10) / 10,
    risk: Math.round(risk * 10) / 10,
  };
}

function moneyShort(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

/** What would make a THIN row FARM, holding capital, gas and the
 *  $100/h bar fixed: the smallest implied value that flips the
 *  verdict (binary search, monotone in implied), and the smallest
 *  farmer share that flips it at the current implied. Both numbers
 *  are reported; the trigger names the closer one in relative terms. */
export function thinTrigger(r: BoardRow, p: SnapProtocol): ThinTrigger {
  let lo = 1;
  let hi = 20;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    const v = farmVerdict(p, r.age_years, Math.round(r.expected_value_usd * mid), r.launch_odds);
    if (v.verdict === 'FARM') hi = mid;
    else lo = mid;
  }
  const needImpliedUsd = Math.max(1, Math.round(r.implied_value_usd * hi));
  const gapPct = Math.round((hi - 1) * 100);
  let slo = 0.0005;
  let shi = 0.01;
  for (let i = 0; i < 40; i += 1) {
    const mid = (slo + shi) / 2;
    const v = farmVerdict(p, r.age_years, r.expected_value_usd, r.launch_odds, 1, 100, mid);
    if (v.verdict === 'FARM') shi = mid;
    else slo = mid;
  }
  // Round the share UP so a threshold of 0.0501% never prints as
  // "0.05% instead of 0.05%"; show three decimals of a percent.
  const needShare = Math.ceil(shi * 100000) / 100000;
  const shareGap = Math.round(((needShare - 0.0005) / 0.0005) * 100);
  const shareText = `${(needShare * 100).toFixed(3)}%`;
  const trigger = gapPct <= shareGap
    ? `FARM if its implied value rises ${gapPct}% to ${moneyShort(needImpliedUsd)} (now ${moneyShort(r.implied_value_usd)}) — or at a ${shareText} farmer share instead of 0.05%`
    : `FARM at a ${shareText} farmer share instead of 0.05% (a ${shareGap}% rise) — or if its implied value rises ${gapPct}% to ${moneyShort(needImpliedUsd)}`;
  return { slug: r.slug, name: r.name, needImpliedUsd, gapPct, needShare, trigger };
}

/** Spearman rank correlation with average ranks for ties. */
export function spearman(a: number[], b: number[]): number {
  const rank = (xs: number[]): number[] => {
    const order = xs.map((x, i) => ({ x, i })).sort((p, q) => p.x - q.x);
    const r = new Array<number>(xs.length).fill(0);
    let i = 0;
    while (i < order.length) {
      let j = i;
      while (j + 1 < order.length && (order[j + 1] as { x: number }).x === (order[i] as { x: number }).x) j += 1;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k += 1) r[(order[k] as { i: number }).i] = avg;
      i = j + 1;
    }
    return r;
  };
  const ra = rank(a);
  const rb = rank(b);
  const n = a.length;
  if (n < 2) return 0;
  const ma = ra.reduce((s, x) => s + x, 0) / n;
  const mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i += 1) {
    num += ((ra[i] as number) - ma) * ((rb[i] as number) - mb);
    da += ((ra[i] as number) - ma) ** 2;
    db += ((rb[i] as number) - mb) ** 2;
  }
  return da === 0 || db === 0 ? 0 : Math.round((num / Math.sqrt(da * db)) * 1000) / 1000;
}

/** Standardised distance in (logTVL, growth, age) space. The growth
 *  feature is the same log10 growth multiplier the value model uses
 *  ((1+w)^2 clamped to [0.7, 1.3]); age unknown falls back to the
 *  comps' median age. Standardisation uses the COMPS' mean and sd,
 *  so a board row is measured against the launched population. */
export function compDistance(
  p: SnapProtocol,
  comps: CompPoint[],
  protos: Map<string, SnapProtocol>,
  asOf: string,
): { distance: number; nearest: string[] } {
  const growthLog = (q: SnapProtocol): number => {
    const w = q.change_7d === null ? 0 : clamp(q.change_7d / 100, -0.2, 0.2);
    return Math.log10(clamp((1 + w) ** 2, 0.7, 1.3));
  };
  const ages = comps.map((pt) => yearsBetween((protos.get(pt.slug) as SnapProtocol).listed_at, asOf) ?? 0);
  const medAge = median(ages);
  const feats = (q: SnapProtocol): [number, number, number] => [
    Math.log10(Math.max(1, q.tvl_usd)),
    growthLog(q),
    yearsBetween(q.listed_at, asOf) ?? medAge,
  ];
  const compFeats = comps.map((pt) => feats(protos.get(pt.slug) as SnapProtocol));
  const stats: [number, number][] = [0, 1, 2].map((d) => {
    const xs = compFeats.map((f) => f[d] as number);
    const m = xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
    const sd = Math.sqrt(xs.reduce((a, x) => a + (x - m) * (x - m), 0) / Math.max(1, xs.length)) || 1;
    return [m, sd] as [number, number];
  });
  const z = (f: [number, number, number]): [number, number, number] => [
    (f[0] - (stats[0] as [number, number])[0]) / (stats[0] as [number, number])[1],
    (f[1] - (stats[1] as [number, number])[0]) / (stats[1] as [number, number])[1],
    (f[2] - (stats[2] as [number, number])[0]) / (stats[2] as [number, number])[1],
  ];
  const zp = z(feats(p));
  const dists = compFeats
    .map((f, i) => {
      const zf = z(f);
      const d = Math.sqrt((zp[0] - zf[0]) ** 2 + (zp[1] - zf[1]) ** 2 + (zp[2] - zf[2]) ** 2);
      return { d, slug: (comps[i] as CompPoint).slug };
    })
    .sort((a, b) => a.d - b.d || (a.slug < b.slug ? -1 : 1));
  const nearest = dists.slice(0, 5);
  const distance = Math.round((median(nearest.map((n) => n.d)) ?? 0) * 1000) / 1000;
  return { distance, nearest: nearest.map((n) => n.slug) };
}

export function buildHunt(
  snap: Snapshot,
  board: BoardRow[],
  protos: Map<string, SnapProtocol>,
  comps: CompPoint[],
  signals: Signal[],
): HuntData {
  const maxExpected = Math.max(...board.map((r) => r.expected_value_usd), 1);
  const scores = board.map((r) => huntScore(r, maxExpected));
  const bySlug = new Map(scores.map((s) => [s.slug, s]));
  const ranked = [...scores].sort((a, b) => b.score - a.score || (a.slug < b.slug ? -1 : 1));
  const top5 = ranked.slice(0, 5).map((s) => s.slug);
  const byImplied = [...board].sort((a, b) => a.rank - b.rank).slice(0, 10).map((r) => r.slug);
  const byHunt10 = ranked.slice(0, 10).map((s) => s.slug);
  const overlap = byHunt10.filter((s) => byImplied.includes(s)).length;
  const onlyHunt = ranked.find((s) => !byImplied.includes(s.slug));
  const onlyHuntRow = onlyHunt ? board.find((r) => r.slug === onlyHunt.slug) : undefined;
  const changed = `Top 10 by Hunt Score shares ${overlap} of 10 rows with the top 10 by implied value`
    + (onlyHuntRow ? `; the highest-ranked row that enters only on Hunt Score is ${onlyHuntRow.name} (#${onlyHuntRow.rank}, score ${onlyHunt.score}).` : '.');

  const topRisks = [...board]
    .filter((r) => r.verdict !== 'SKIP')
    .sort((a, b) => b.risk_score - a.risk_score || b.expected_value_usd - a.expected_value_usd)
    .slice(0, 3)
    .map((r) => r.slug);

  const thinTriggers = board
    .filter((r) => r.verdict === 'THIN')
    .map((r) => thinTrigger(r, protos.get(r.slug) as SnapProtocol))
    .sort((a, b) => a.gapPct - b.gapPct || (a.slug < b.slug ? -1 : 1));

  const rates = bandRates(snap.protocols, snap.as_of);
  const signalsBySlug = new Map<string, string[]>();
  for (const s of signals) {
    const list = signalsBySlug.get(s.slug) ?? [];
    list.push(s.kind);
    signalsBySlug.set(s.slug, list);
  }
  const watchlist: WatchlistIntel[] = snap.watchlist
    .map((slug) => board.find((r) => r.slug === slug))
    .filter((r): r is BoardRow => r !== undefined)
    .map((r) => {
      const age = r.age_years;
      const reason = `TVL ${moneyShort(r.tvl_usd)}, no token, ${age === null ? 'age unknown' : `${age.toFixed(1)}y tracked`}, ${r.category}, ${r.chains.length} chain${r.chains.length === 1 ? '' : 's'} — implied ${moneyShort(r.implied_value_usd)}, odds ${Math.round(r.launch_odds * 100)}%`;
      let trigger: string;
      if (r.verdict === 'FARM') {
        trigger = 'Already FARM — the trigger is the launch itself; watch the protocol\u2019s own announcements, never a stranger\u2019s link.';
      } else if (age !== null && age < 1) {
        const cur = rates.get('<1y') ?? 0;
        const next = rates.get('1-2y') ?? 0;
        trigger = `When it crosses 1y tracked, its cohort token rate rises from ${Math.round(cur * 100)}% to ${Math.round(next * 100)}% — the odds move before the value does.`;
      } else if (r.verdict === 'THIN') {
        const t = thinTriggers.find((x) => x.slug === r.slug);
        trigger = t ? t.trigger : 'No trigger computed.';
      } else {
        trigger = `A paying position needs implied ${moneyShort(r.break_even_implied_usd)} (now ${moneyShort(r.implied_value_usd)}) — see the break-even on its intel page.`;
      }
      return { slug: r.slug, name: r.name, reason, signals: signalsBySlug.get(r.slug) ?? [], trigger };
    })
    .sort((a, b) => {
      const ra = board.find((r) => r.slug === a.slug)?.rank ?? 999;
      const rb = board.find((r) => r.slug === b.slug)?.rank ?? 999;
      return ra - rb;
    });

  const candRows = board.map((r) => {
    const d = compDistance(protos.get(r.slug) as SnapProtocol, comps, protos, snap.as_of);
    return { slug: r.slug, name: r.name, distance: d.distance, nearest: d.nearest };
  });
  const candidates = [...candRows].sort((a, b) => a.distance - b.distance || (a.slug < b.slug ? -1 : 1)).slice(0, 20);
  const compDists = comps.map((pt) => {
    const others = comps.filter((q) => q.slug !== pt.slug);
    return compDistance(protos.get(pt.slug) as SnapProtocol, others, protos, snap.as_of).distance;
  });
  const candidateSeparation = {
    compsMedian: Math.round((median(compDists) ?? 0) * 1000) / 1000,
    boardMedian: Math.round((median(candRows.map((c) => c.distance)) ?? 0) * 1000) / 1000,
  };

  const farmScores = board.filter((r) => r.verdict === 'FARM').map((r) => (bySlug.get(r.slug) as HuntRow).score);
  const skipScores = board.filter((r) => r.verdict === 'SKIP').map((r) => (bySlug.get(r.slug) as HuntRow).score);
  const farmMin = farmScores.length === 0 ? 0 : Math.min(...farmScores);
  const skipMax = skipScores.length === 0 ? 0 : Math.max(...skipScores);
  const rankingCheck = {
    farmAboveSkip: farmMin > skipMax,
    farmMin: Math.round(farmMin * 10) / 10,
    skipMax: Math.round(skipMax * 10) / 10,
    spearman: spearman(board.map((r) => (bySlug.get(r.slug) as HuntRow).score), board.map((r) => r.expected_value_usd)),
    top10Farm: ranked.slice(0, 10).filter((s) => board.find((r) => r.slug === s.slug)?.verdict === 'FARM').length,
  };

  return { scores, top5, topRisks, changed, watchlist, candidates, candidateSeparation, thinTriggers, rankingCheck };
}
