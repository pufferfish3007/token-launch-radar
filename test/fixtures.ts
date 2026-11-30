// Shared synthetic snapshot for the test suite. Deterministic
// (seeded PRNG), small, and shaped to exercise every lane: 30 live-token
// comps that pass the v3 cleaning rules, 10 pre-token board candidates,
// 5 exchanges, 5 token-adjacent, 5 extra live-token protocols, and a
// 5-entry watchlist. It is NOT the sealed snapshot — it only exists so
// `npm test` runs anywhere, including CI, without the kit.

import type { Snapshot, SnapProtocol } from '../lib/types.ts';

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Only categories the set-aside rules never exclude, so the fixture's
// comps stay comps and its pre-token candidates stay board-eligible.
const CATS = ['Lending', 'DEX', 'Yield', 'Derivatives', 'RWA', 'Perpetuals'];
const CHAINS = [['Ethereum'], ['Solana'], ['Ethereum', 'Arbitrum'], ['Base'], ['BSC', 'Ethereum', 'Polygon']];

export function fixtureSnapshot(): Snapshot {
  const rnd = mulberry32(20261114);
  const protocols: SnapProtocol[] = [];
  let n = 0;
  const next = (p: Partial<SnapProtocol> & { slug: string; name: string }): SnapProtocol => {
    n += 1;
    return {
      category: 'Lending', chains: ['Ethereum'], change_7d: 0, gecko_id: null,
      listed_at: null, mcap_usd: null, name: p.name, slug: p.slug, symbol: null,
      tvl_usd: 100_000_000, ...p,
    };
  };
  // 30 comps: live tokens whose mcap follows the v3 curve with noise,
  // so the fitted slope lands near 0.5 and the cleaning rules keep them.
  for (let i = 0; i < 30; i += 1) {
    const tvl = 10 ** (7 + rnd() * 3.5);
    const logFdv = 3.194 + 0.498 * Math.log10(tvl) + (rnd() - 0.5) * 0.3;
    const year = 2021 + Math.floor(rnd() * 5);
    const month = 1 + Math.floor(rnd() * 12);
    protocols.push(next({
      slug: `comp-${i}`, name: `Comp ${i}`,
      category: CATS[i % CATS.length],
      chains: CHAINS[i % CHAINS.length] as string[],
      change_7d: Math.round((rnd() * 40 - 10) * 10) / 10,
      gecko_id: `comp-${i}`, symbol: `CMP${i}`,
      listed_at: `${year}-${String(month).padStart(2, '0')}-15`,
      mcap_usd: Math.round(10 ** logFdv),
      tvl_usd: Math.round(tvl),
    }));
  }
  // 10 pre-token board candidates.
  const watchlist: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const slug = `pre-${i}`;
    if (i < 5) watchlist.push(slug);
    protocols.push(next({
      slug, name: `Pre ${i}`,
      category: CATS[i % CATS.length],
      chains: CHAINS[i % CHAINS.length] as string[],
      change_7d: Math.round((rnd() * 30 - 5) * 10) / 10,
      listed_at: `202${2 + (i % 4)}-0${1 + (i % 9)}-10`,
      tvl_usd: Math.round(60_000_000 + rnd() * 4_000_000_000),
    }));
  }
  // 5 exchanges (CEX category, live token or not — they are set aside).
  for (let i = 0; i < 5; i += 1) {
    protocols.push(next({
      slug: `cex-${i}`, name: `Central Exchange ${i}`,
      category: 'CEX', chains: ['Ethereum'],
      gecko_id: `cex-${i}`, symbol: `CEX${i}`,
      listed_at: '2020-03-01',
      mcap_usd: 1_000_000_000 + i * 100_000_000,
      tvl_usd: 5_000_000_000 + i * 1_000_000_000,
    }));
  }
  // 5 token-adjacent: a symbol but no CoinGecko id.
  for (let i = 0; i < 5; i += 1) {
    protocols.push(next({
      slug: `adj-${i}`, name: `Adjacent ${i}`,
      category: 'Yield', chains: ['Solana'],
      symbol: `ADJ${i}`,
      listed_at: '2023-06-01',
      tvl_usd: 200_000_000 + i * 50_000_000,
    }));
  }
  // 5 extra live-token protocols.
  for (let i = 0; i < 5; i += 1) {
    protocols.push(next({
      slug: `live-${i}`, name: `Live ${i}`,
      category: 'DEX', chains: ['Base'],
      change_7d: 5,
      gecko_id: `live-${i}`, symbol: `LIVE${i}`,
      listed_at: '2022-01-01',
      mcap_usd: 500_000_000,
      tvl_usd: 800_000_000,
    }));
  }
  return {
    as_of: '2026-11-14',
    source: 'test fixture (synthetic, not the sealed snapshot)',
    floor_usd: 50_000_000,
    watchlist,
    protocols,
  };
}
