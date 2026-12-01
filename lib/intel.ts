// Intel assembly (v5). The board is priced in lib/board.ts and the
// model is chosen in lib/gating.ts; this file builds everything the
// dashboard shows AROUND the board — lanes, labels, the relation
// graph, TVL flows, the hunter signals, the hunter system, chain and
// category aggregates, and the live-token table. It decides nothing
// about the model; it only derives displays from the snapshot and
// the priced board.

import type {
  BoardRow, CategoryAgg, ChainAgg, FlowData, GraphData, HuntData,
  LabelDef, LaneRow, LaneSummary, Signal, Snapshot, SnapProtocol,
} from './types.ts';
import type { CompPoint } from './comps.ts';
import { hasToken } from './snapshot.ts';
import { classifyLanes, buildCategoryAggs, buildChainAggs, buildLabels, isExchange, isSetAside } from './lanes.ts';
import { buildFlows, buildGraph } from './graph.ts';
import { buildSignals } from './signals.ts';
import { buildHunt } from './hunt.ts';

export interface Intel {
  lanes: LaneSummary[];
  lane_rows: LaneRow[];
  labels: LabelDef[];
  graph: GraphData;
  flows: FlowData;
  signals: Signal[];
  hunt: HuntData;
  chains: ChainAgg[];
  categories: CategoryAgg[];
  live: { slug: string; name: string; category: string; tvl_usd: number; mcap_usd: number; ratio: number }[];
}

export function buildIntel(
  snap: Snapshot,
  board: BoardRow[],
  boardSlugs: Set<string>,
  catComps: Map<string, number>,
  protos: Map<string, SnapProtocol>,
  comps: CompPoint[],
): Intel {
  const { lanes, laneRows } = classifyLanes(snap, boardSlugs, board.length);
  const labels = buildLabels(board);
  const graph = buildGraph(board);
  const laneOf = (p: SnapProtocol): string => {
    if (boardSlugs.has(p.slug)) return 'On the board';
    if (hasToken(p)) return 'Already has a token';
    if (isExchange(p)) return 'Exchange — not a launch candidate';
    if (isSetAside(p) || p.symbol !== null) return 'Token-adjacent — no launch of its own';
    return 'Pre-token, below the board cut';
  };
  const flows = buildFlows(snap, laneOf);
  const signals = buildSignals(snap, board, catComps);
  const hunt = buildHunt(snap, board, protos, comps, signals);
  const chains = buildChainAggs(snap, board);
  const categories = buildCategoryAggs(snap, board, catComps);
  const live = snap.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category ?? 'Unknown',
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd as number,
      ratio: Math.round(((p.mcap_usd as number) / p.tvl_usd) * 100) / 100,
    }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd)
    .slice(0, 50);
  return { lanes, lane_rows: laneRows, labels, graph, flows, signals, hunt, chains, categories, live };
}
