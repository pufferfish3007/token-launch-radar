// Live-token comps: the protocols whose tokens already trade, cleaned
// before any fitting. Each cleaning rule is named and can be switched
// off, so the v4 comps experiments (§5.1) test one rule at a time
// instead of arguing about the whole set at once. The v3 rule set is
// the default; an ablation that does not beat the v3 model on both
// held-out tests is dropped, like every other candidate.

import type { SnapProtocol, Snapshot } from './types.ts';

export interface CompPoint {
  x: number;
  y: number;
  slug: string;
  listed: string | null;
}

export const BAD_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);

const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isVersioned(name: string): boolean {
  return VERSION_TAIL.test(name);
}

/** One cleaning rule: its id, what it drops, and how many comps it
 *  drops on the sealed snapshot (filled in by describeRules). */
export interface CleanRule {
  id: string;
  description: string;
  drops: number;
}

export type RuleSet = {
  gecko: boolean;
  badcat: boolean;
  version: boolean;
  ratio: 'v3' | 'wide' | 'none';
};

export const V3_RULES: RuleSet = { gecko: true, badcat: true, version: true, ratio: 'v3' };

export function compPoints(snap: Snapshot, rules: RuleSet = V3_RULES): CompPoint[] {
  return snap.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .filter((p) => !rules.gecko || (p.gecko_id !== null && p.symbol !== null))
    .filter((p) => !rules.badcat || p.category === null || !BAD_CATEGORIES.has(p.category))
    .filter((p) => !rules.version || !isVersioned(p.name))
    .filter((p) => {
      if (rules.ratio === 'none') return true;
      const r = (p.mcap_usd as number) / p.tvl_usd;
      return rules.ratio === 'wide' ? r >= 0.0005 && r <= 200 : r >= 0.002 && r <= 50;
    })
    .map((p) => ({
      x: Math.log10(p.tvl_usd),
      y: Math.log10(p.mcap_usd as number),
      slug: p.slug,
      listed: p.listed_at,
    }))
    .sort((a, b) => (a.slug < b.slug ? -1 : 1));
}

/** Each rule on its own: how many comps it drops from the raw
 *  live-token set, so the reader can see what the cleaning costs. */
export function describeRules(snap: Snapshot): CleanRule[] {
  const raw = snap.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0).length;
  const count = (rules: RuleSet): number => compPoints(snap, rules).length;
  const all = count(V3_RULES);
  return [
    { id: 'gecko', description: 'needs a CoinGecko id and a symbol', drops: count({ ...V3_RULES, gecko: false }) - all },
    { id: 'badcat', description: 'drops bridge / staking / restaking / CEX categories', drops: count({ ...V3_RULES, badcat: false }) - all },
    { id: 'version', description: 'drops versioned listings (Name V2, Name 2.0)', drops: count({ ...V3_RULES, version: false }) - all },
    { id: 'ratio', description: 'drops market-cap/TVL ratios outside [0.002, 50]', drops: count({ ...V3_RULES, ratio: 'none' }) - all },
    { id: 'raw-live', description: 'live-token protocols before any cleaning', drops: raw - all },
  ];
}
