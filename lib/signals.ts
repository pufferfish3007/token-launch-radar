// Hunter signal taxonomy (v5 §6.1). Every signal is a rule on the
// snapshot's ten fields, computed the same way for every protocol.
// A signal is a flag to look, never a recommendation — and every
// kind below is documented with its rule, its strength formula and
// its cap in docs/SIGNALS.md. The three v4 kinds are kept exactly
// (growth outlier, TVL outlier, single-chain whale); v5 adds seven
// more, so the board's 20 flags become a taxonomy of up to 60.
//
// Strength is comparable only WITHIN a kind, never across kinds:
// a growth z-score of 4 and a TVL ratio of 4 are different units.
// The dashboard sorts by strength within the table, and the kind
// column always names the rule.

import type { BoardRow, Signal, Snapshot, SnapProtocol } from './types.ts';
import { median, percentile, stdev } from './util.ts';

export function buildSignals(snap: Snapshot, board: BoardRow[], catComps: Map<string, number>): Signal[] {
  const out: Signal[] = [];
  const byCat = new Map<string, SnapProtocol[]>();
  for (const p of snap.protocols) {
    const list = byCat.get(p.category ?? 'Unknown') ?? [];
    list.push(p);
    byCat.set(p.category ?? 'Unknown', list);
  }
  const boardBySlug = new Map(board.map((r) => [r.slug, r]));
  const allTvls = snap.protocols.map((p) => p.tvl_usd).sort((a, b) => a - b);
  const p95 = percentile(allTvls, 0.95);
  const p90 = percentile(allTvls, 0.9);

  // Growth outliers, per category (v4, kept exactly).
  const growth: Signal[] = [];
  for (const [cat, list] of byCat) {
    const ch = list.map((p) => p.change_7d).filter((x): x is number => x !== null);
    if (ch.length < 5) continue;
    const m = ch.reduce((a, b) => a + b, 0) / ch.length;
    const sd = stdev(ch);
    if (sd === 0) continue;
    for (const p of list) {
      if (p.change_7d === null) continue;
      const z = (p.change_7d - m) / sd;
      if (Math.abs(z) > 2) {
        growth.push({
          slug: p.slug, name: p.name, kind: 'growth-outlier',
          detail: `${cat}: 7-day change ${p.change_7d}% vs category mean ${m.toFixed(1)}% (z=${z.toFixed(1)})`,
          strength: Math.round(Math.abs(z) * 10) / 10,
        });
      }
    }
  }
  growth.sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...growth.slice(0, 12));

  // TVL outliers, per category (v4, kept exactly).
  const tvlOut: Signal[] = [];
  for (const [cat, list] of byCat) {
    const tvls = list.map((p) => p.tvl_usd).sort((a, b) => a - b);
    const p95c = percentile(tvls, 0.95);
    for (const p of list) {
      if (p.tvl_usd >= p95c && list.length >= 5) {
        tvlOut.push({
          slug: p.slug, name: p.name, kind: 'tvl-outlier',
          detail: `${cat}: TVL $${Math.round(p.tvl_usd / 1e6)}M, at or above the category's 95th percentile ($${Math.round(p95c / 1e6)}M)`,
          strength: Math.round((p.tvl_usd / Math.max(1, p95c)) * 10) / 10,
        });
      }
    }
  }
  tvlOut.sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...tvlOut.slice(0, 8));

  // Single-chain whales (v4, kept exactly).
  const whales = board
    .filter((r) => r.chains.length === 1 && r.tvl_usd >= 1_000_000_000)
    .map((r) => ({
      slug: r.slug, name: r.name, kind: 'single-chain-whale',
      detail: `TVL $${Math.round(r.tvl_usd / 1e6)}M on one chain (${r.chains[0]}) — all of it in one place`,
      strength: Math.round((r.tvl_usd / 1e9) * 10) / 10,
    }))
    .sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...whales.slice(0, 10));

  // v5: seasoned giants — big and old without a token.
  const giants = board
    .filter((r) => r.tvl_usd >= p95 && r.age_years !== null && r.age_years >= 3)
    .map((r) => ({
      slug: r.slug, name: r.name, kind: 'seasoned-giant',
      detail: `TVL $${Math.round(r.tvl_usd / 1e6)}M (top 5% of all protocols) and ${(r.age_years as number).toFixed(1)}y tracked without a token`,
      strength: Math.round(((r.tvl_usd / Math.max(1, p95)) + ((r.age_years as number) / 3)) * 10) / 10,
    }))
    .sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...giants.slice(0, 8));

  // v5: momentum surge and crash — hard ±20% 7-day moves.
  const surge = board
    .filter((r) => r.change_7d !== null && (r.change_7d as number) >= 20)
    .map((r) => ({
      slug: r.slug, name: r.name, kind: 'momentum-surge',
      detail: `TVL up ${(r.change_7d as number).toFixed(1)}% in 7 days — the fastest movers are often the ones that fall hardest next week`,
      strength: Math.round(((r.change_7d as number) / 10) * 10) / 10,
    }))
    .sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...surge.slice(0, 8));
  const crash = board
    .filter((r) => r.change_7d !== null && (r.change_7d as number) <= -20)
    .map((r) => ({
      slug: r.slug, name: r.name, kind: 'momentum-crash',
      detail: `TVL down ${(r.change_7d as number).toFixed(1)}% in 7 days — check whether the outflow is a rotation or an exit`,
      strength: Math.round((Math.abs(r.change_7d as number) / 10) * 10) / 10,
    }))
    .sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...crash.slice(0, 8));

  // v5: hot categories — the category median 7-day change is +10%.
  const hot: Signal[] = [];
  for (const [cat, list] of byCat) {
    const ch = list.map((p) => p.change_7d).filter((x): x is number => x !== null);
    if (ch.length < 5) continue;
    const med = median(ch);
    if (med < 10) continue;
    for (const p of list) {
      if (!boardBySlug.has(p.slug)) continue;
      hot.push({
        slug: p.slug, name: p.name, kind: 'category-hot',
        detail: `${cat} is hot: median 7-day change ${med.toFixed(1)}% across ${ch.length} protocols`,
        strength: Math.round((med / 10) * 10) / 10,
      });
    }
  }
  hot.sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...hot.slice(0, 8));

  // v5: thin-evidence whales and multi-chain giants.
  const thin = board
    .filter((r) => r.tvl_usd >= 1_000_000_000 && (catComps.get(r.category) ?? 0) < 3)
    .map((r) => ({
      slug: r.slug, name: r.name, kind: 'thin-evidence-whale',
      detail: `TVL $${Math.round(r.tvl_usd / 1e6)}M but ${r.category} has only ${catComps.get(r.category) ?? 0} live-token comps — the curve is thin evidence here`,
      strength: Math.round((r.tvl_usd / 1e9) * 10) / 10,
    }))
    .sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...thin.slice(0, 5));
  const multi = board
    .filter((r) => r.chains.length >= 4 && r.tvl_usd >= p90)
    .map((r) => ({
      slug: r.slug, name: r.name, kind: 'multi-chain-giant',
      detail: `${r.chains.length} chains with TVL $${Math.round(r.tvl_usd / 1e6)}M (top 10%) — diversified and big`,
      strength: Math.round((r.chains.length + r.tvl_usd / Math.max(1, p90)) * 10) / 10,
    }))
    .sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...multi.slice(0, 5));

  // v5: watchlist + seasoned.
  const wseasoned = board
    .filter((r) => r.watchlist && r.age_years !== null && r.age_years >= 2)
    .map((r) => ({
      slug: r.slug, name: r.name, kind: 'watchlist-seasoned',
      detail: `on the watchlist and ${(r.age_years as number).toFixed(1)}y tracked without a token — the watchlist's own long wait`,
      strength: Math.round((r.age_years as number) * 10) / 10,
    }))
    .sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  out.push(...wseasoned.slice(0, 8));

  out.sort((a, b) => b.strength - a.strength || (a.slug < b.slug ? -1 : 1));
  return out.slice(0, 60);
}
