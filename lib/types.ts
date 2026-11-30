// Shared interfaces for the radar. Every module imports its types from
// here, so no module imports another module for types alone.

export interface SnapProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapProtocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  expected_value_usd: number;
  curve_value_usd: number;
  tvl_usd: number;
  category: string;
  chains: string[];
  change_7d: number | null;
  age_years: number | null;
  launch_odds: number;
  growth_factor: number;
  seasoning: number;
  watchlist: boolean;
  capital_usd: number;
  gas_usd: number;
  gas_actions: number;
  hold_days: number;
  hours_total: number;
  net_usd: number;
  net_per_hour_usd: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
  farm_steps: string[];
  break_even_share: number;
  break_even_implied_usd: number;
  risk_score: number;
  risk_label: 'LOW' | 'MEDIUM' | 'HIGH';
  labels: string[];
}

export interface TermTest {
  term: string;
  fold_median_miss: number;
  fold_within_3x: number;
  time_median_miss: number | null;
  time_within_3x: number | null;
  decision: 'keep' | 'drop' | 'downweight';
  note: string;
}

export interface OddsTest {
  model: string;
  brier_fold: number;
  brier_time: number;
  logloss_fold: number;
  logloss_time: number;
  decision: 'keep' | 'drop' | 'downweight';
}

export interface OddsCurvePoint {
  band: string;
  rate: number;
  tok: number;
  n: number;
}

export interface LaneSummary {
  lane: string;
  count: number;
  reason: string;
}

export interface LaneRow {
  slug: string;
  name: string;
  lane: string;
  reason: string;
  tvl_usd: number;
  mcap_usd: number | null;
}

export interface PooledTest {
  k: number;
  fold_median_miss: number;
  time_median_miss: number | null;
}

export interface FarmSensitivity {
  threshold_usd_per_hour: number;
  farm: number;
  thin: number;
}

export interface GasSensitivity {
  gas_multiplier: number;
  farm: number;
  thin: number;
  skip: number;
}

export interface CompsTest {
  rule_change: string;
  n_comps: number;
  fold_median_miss: number;
  time_median_miss: number | null;
  decision: 'keep' | 'drop';
  note: string;
}

export interface CandidateTest {
  candidate: string;
  fold_median_miss: number;
  time_median_miss: number | null;
  decision: 'keep' | 'drop';
  note: string;
}

export interface LabelDef {
  label: string;
  count: number;
  rule: string;
}

export interface GraphNode {
  slug: string;
  name: string;
  x: number;
  y: number;
  r: number;
  verdict: string;
  category: string;
}

export interface GraphEdge {
  a: string;
  b: string;
  shared_chains: number;
  same_category: boolean;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface FlowLink {
  from: string;
  to: string;
  tvl_usd: number;
}

export interface FlowData {
  lanes: { lane: string; tvl_usd: number; count: number }[];
  chains: { chain: string; tvl_usd: number; count: number }[];
  links: FlowLink[];
}

export interface Signal {
  slug: string;
  name: string;
  kind: string;
  detail: string;
  strength: number;
}

export interface ChainAgg {
  chain: string;
  n_protocols: number;
  n_board: number;
  tvl_usd: number;
  median_odds: number | null;
  top_farm: string[];
}

export interface CategoryAgg {
  category: string;
  n_protocols: number;
  n_board: number;
  tvl_usd: number;
  median_odds: number | null;
  n_comps: number;
  top_farm: string[];
}

export interface Validation {
  n_comps: number;
  intercept: number;
  slope: number;
  fold_median_miss: number;
  fold_within_3x: number;
  loo_median_miss: number;
  loo_within_3x: number;
  time_median_miss: number | null;
  time_within_3x: number | null;
  time_train: number;
  time_test: number;
  curve_only_fold: number;
  curve_only_time: number | null;
  shipped_model: string;
  pooled_k: number | null;
  ensemble_weight: number | null;
  growth_mode: 'clamped' | 'winsorized';
  growth_exponent: number;
  curve_shape: 'linear' | 'quadratic' | 'piecewise';
  hhi_mode: 'none' | 'logn' | 'invn';
  seasoning_mode: 'linear' | 'hazard';
  odds_mode: string;
  winsorize_lo_pct: number;
  winsorize_hi_pct: number;
  term_tests: TermTest[];
  odds_tests: OddsTest[];
  pooled_tests: PooledTest[];
  ensemble_fold_median_miss: number;
  ensemble_time_median_miss: number | null;
  winsorize_fold_median_miss: number;
  winsorize_time_median_miss: number | null;
  hazard_season_fold_median_miss: number;
  hazard_season_time_median_miss: number | null;
  combined_fold_median_miss: number | null;
  combined_time_median_miss: number | null;
  noise_fold_median_miss: number;
  noise_fold_within_3x: number;
  perm_fold_median_miss: number;
  perm_fold_within_3x: number;
  category_test_fold: number;
  category_test_time: number | null;
  global_odds: number;
  odds_curve: OddsCurvePoint[];
  farm_sensitivity: FarmSensitivity[];
  gas_sensitivity: GasSensitivity[];
  comps_tests: CompsTest[];
  v4_candidates: CandidateTest[];
  quad_fold_median_miss: number;
  quad_time_median_miss: number | null;
  piecewise_fold_median_miss: number;
  piecewise_time_median_miss: number | null;
}

export interface RadarResult {
  board: BoardRow[];
  validation: Validation;
  live: { slug: string; name: string; category: string; tvl_usd: number; mcap_usd: number; ratio: number }[];
  lanes: LaneSummary[];
  lane_rows: LaneRow[];
  labels: LabelDef[];
  graph: GraphData;
  flows: FlowData;
  signals: Signal[];
  chains: ChainAgg[];
  categories: CategoryAgg[];
  meta: {
    as_of: string;
    source: string;
    floor_usd: number;
    n_protocols: number;
    n_watchlist: number;
    n_pre_token: number;
    farm_threshold_usd_per_hour: number;
  };
}
