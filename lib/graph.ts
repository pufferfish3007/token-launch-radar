// Relationship graph and TVL flows. Everything here is derived
// from the snapshot's ten fields by rules written as code — no name
// is ever placed by hand. The graph is a graph of shared
// infrastructure (chains and categories), not of transactions: the
// snapshot carries no transactions. The flows split a protocol's TVL
// equally across its chains, because the snapshot records no
// per-chain TVL. See docs/GRAPH.md for the exact rules.

import type { BoardRow, FlowData, GraphData, Snapshot, SnapProtocol } from './types.ts';

// ---------------------------------------------------------------- graph

/** Relationship graph over the board: two protocols are linked when
 *  they share a chain (weight 2 per shared chain) or a category
 *  (weight 1). Each node keeps its 4 strongest neighbours, so the
 *  graph stays readable. Positions are a deterministic radial layout:
 *  categories take angular sectors by size, rank sets the radius, so
 *  the same snapshot always draws the same picture. This is a graph
 *  of shared infrastructure, not of transactions — the snapshot
 *  carries no transactions. */
export function buildGraph(rows: BoardRow[]): GraphData {
  const cats = new Map<string, BoardRow[]>();
  for (const r of rows) {
    const list = cats.get(r.category) ?? [];
    list.push(r);
    cats.set(r.category, list);
  }
  const catOrder = [...cats.entries()].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
  const W = 900;
  const H = 600;
  const cx = W / 2;
  const cy = H / 2;
  const maxLog = Math.max(...rows.map((r) => Math.log10(Math.max(1, r.tvl_usd))));
  const nodes: GraphData['nodes'] = [];
  let angle = -Math.PI / 2;
  const total = rows.length;
  for (const [cat, list] of catOrder) {
    const span = (list.length / total) * Math.PI * 2;
    const sorted = [...list].sort((a, b) => a.rank - b.rank);
    sorted.forEach((r, i) => {
      const a = angle + ((i + 0.5) / list.length) * span;
      const rad = 60 + ((r.rank - 1) / Math.max(1, total - 1)) * 230;
      const x = Math.round(cx + rad * Math.cos(a));
      const y = Math.round(cy + rad * Math.sin(a) * 0.72);
      nodes.push({
        slug: r.slug, name: r.name, x, y,
        r: Math.round((3 + 7 * (Math.log10(Math.max(1, r.tvl_usd)) / maxLog)) * 10) / 10,
        verdict: r.verdict, category: cat,
      });
    });
    angle += span;
  }
  const chainSets = new Map<string, Set<string>>();
  for (const r of rows) chainSets.set(r.slug, new Set(r.chains));
  const edgeKeys = new Set<string>();
  const edges: GraphData['edges'] = [];
  for (const r of rows) {
    const scored: { slug: string; score: number; shared: number; sameCat: boolean }[] = [];
    for (const o of rows) {
      if (o.slug === r.slug) continue;
      const a = chainSets.get(r.slug) as Set<string>;
      const b = chainSets.get(o.slug) as Set<string>;
      let shared = 0;
      for (const c of a) if (b.has(c)) shared += 1;
      if (shared === 0 && o.category !== r.category) continue;
      const sameCat = o.category === r.category;
      const tvlClose = 1 - Math.abs(Math.log10(o.tvl_usd) - Math.log10(r.tvl_usd)) / 6;
      scored.push({ slug: o.slug, score: 2 * shared + (sameCat ? 1 : 0) + Math.max(0, tvlClose), shared, sameCat });
    }
    scored.sort((x, y) => y.score - x.score || (x.slug < y.slug ? -1 : 1));
    for (const s of scored.slice(0, 4)) {
      const key = [r.slug, s.slug].sort().join('|');
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push({ a: r.slug, b: s.slug, shared_chains: s.shared, same_category: s.sameCat });
    }
  }
  edges.sort((a, b) => (a.a < b.a ? -1 : a.a > b.a ? 1 : a.b < b.b ? -1 : 1));
  return { nodes, edges };
}

// ---------------------------------------------------------------- flows

/** TVL flows, lane to chain. ALLOCATION RULE, stated, not measured:
 *  a protocol's TVL is split equally across its chains, because the
 *  snapshot records no per-chain TVL. Links are shown only for the
 *  top 8 chains by TVL, so the picture stays readable. */
export function buildFlows(snap: Snapshot, laneOf: (p: SnapProtocol) => string): FlowData {
  const laneTvl = new Map<string, { tvl: number; count: number }>();
  const chainTvl = new Map<string, { tvl: number; count: number }>();
  const linkTvl = new Map<string, number>();
  for (const p of snap.protocols) {
    const lane = laneOf(p);
    const le = laneTvl.get(lane) ?? { tvl: 0, count: 0 };
    le.tvl += p.tvl_usd;
    le.count += 1;
    laneTvl.set(lane, le);
    const share = p.tvl_usd / Math.max(1, p.chains.length);
    for (const c of p.chains) {
      const ce = chainTvl.get(c) ?? { tvl: 0, count: 0 };
      ce.tvl += share;
      ce.count += 1;
      chainTvl.set(c, ce);
      const key = `${lane}|${c}`;
      linkTvl.set(key, (linkTvl.get(key) ?? 0) + share);
    }
  }
  const chains = [...chainTvl.entries()]
    .map(([chain, v]) => ({ chain, tvl_usd: Math.round(v.tvl), count: v.count }))
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, 8);
  const topChains = new Set(chains.map((c) => c.chain));
  const links: FlowData['links'] = [];
  for (const [key, tvl] of linkTvl) {
    const [from, to] = key.split('|') as [string, string];
    if (!topChains.has(to)) continue;
    links.push({ from, to, tvl_usd: Math.round(tvl) });
  }
  links.sort((a, b) => b.tvl_usd - a.tvl_usd);
  return {
    lanes: [...laneTvl.entries()].map(([lane, v]) => ({ lane, tvl_usd: Math.round(v.tvl), count: v.count })),
    chains,
    links,
  };
}


