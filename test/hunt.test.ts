// The hunter system (§6): Hunt Score, THIN triggers, launch
// candidates and the buildHunt assembly. The score is a triage aid
// with fixed a priori weights — these tests pin the arithmetic, the
// bounds and the shapes, not any claim that the score beats the
// value model (the ranking check in the real build says it does
// not separate FARM from SKIP cleanly, and the docs say so).

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRadar } from '../lib/radar.ts';
import { compPoints } from '../lib/comps.ts';
import { buildSignals } from '../lib/signals.ts';
import { buildHunt, compDistance, huntScore, spearman, thinTrigger } from '../lib/hunt.ts';
import type { BoardRow, SnapProtocol } from '../lib/types.ts';
import { fixtureSnapshot } from './fixtures.ts';

const row = (over: Partial<BoardRow> = {}): BoardRow => ({
  slug: 'x', name: 'X', rank: 1, implied_value_usd: 10_000_000,
  expected_value_usd: 2_000_000, curve_value_usd: 10_000_000,
  tvl_usd: 1_000_000_000, category: 'Lending', chains: ['Ethereum'],
  change_7d: 10, age_years: 2, launch_odds: 0.2, growth_factor: 1,
  seasoning: 1, watchlist: false, capital_usd: 500, gas_usd: 2,
  gas_actions: 14, hold_days: 60, hours_total: 6.7, net_usd: 472,
  net_per_hour_usd: 70, verdict: 'THIN', farm_steps: ['do the thing'],
  break_even_share: 0.000264, break_even_implied_usd: 2_640_000,
  risk_score: 3, risk_label: 'MEDIUM', labels: [],
  ...over,
});

const proto = (slug: string, listed: string): SnapProtocol => ({
  slug, name: slug, category: 'Lending', chains: ['Ethereum'],
  change_7d: 0, gecko_id: null, listed_at: listed,
  mcap_usd: null, symbol: null, tvl_usd: 1_000_000_000,
});

test('huntScore is the 40/25/20/15 weighted sum of its components', () => {
  const s = huntScore(row(), 4_000_000);
  // value 50 (2M of 4M max), odds 20, momentum 75 (+10% maps to 75), risk 66.7.
  assert.ok(Math.abs(s.value - 50) < 0.05, `value ${s.value}`);
  assert.ok(Math.abs(s.odds - 20) < 0.05, `odds ${s.odds}`);
  assert.ok(Math.abs(s.momentum - 75) < 0.05, `momentum ${s.momentum}`);
  assert.ok(Math.abs(s.risk - 66.7) < 0.05, `risk ${s.risk}`);
  const expected = 0.4 * 50 + 0.25 * 20 + 0.2 * 75 + 0.15 * 66.6666667;
  assert.ok(Math.abs(s.score - expected) < 0.15, `score ${s.score} vs ${expected}`);
  for (const v of [s.score, s.value, s.odds, s.momentum, s.risk]) {
    assert.ok(v >= 0 && v <= 100, `component ${v} in [0, 100]`);
  }
});

test('huntScore gives unknown momentum 50 and clamps extremes', () => {
  assert.equal(huntScore(row({ change_7d: null }), 4_000_000).momentum, 50);
  assert.equal(huntScore(row({ change_7d: 100 }), 4_000_000).momentum, 100);
  assert.equal(huntScore(row({ change_7d: -100 }), 4_000_000).momentum, 0);
  assert.equal(huntScore(row({ change_7d: -20 }), 4_000_000).momentum, 0);
  assert.equal(huntScore(row({ change_7d: 20 }), 4_000_000).momentum, 100);
});

test('spearman is 1 for identical order, -1 for reversed, 0 for a constant', () => {
  assert.equal(spearman([1, 2, 3, 4], [1, 2, 3, 4]), 1);
  assert.equal(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  assert.equal(spearman([5, 5, 5, 5], [1, 2, 3, 4]), 0);
  assert.ok(Math.abs(spearman([1, 2, 3], [1, 3, 2]) - 0.5) < 0.01, 'one swap halves the correlation');
});

test('compDistance names the protocol itself as its nearest comp', () => {
  const snap = fixtureSnapshot();
  const comps = compPoints(snap);
  const protos = new Map(snap.protocols.map((p) => [p.slug, p]));
  const self = protos.get('comp-0') as SnapProtocol;
  const { distance, nearest } = compDistance(self, comps, protos, snap.as_of);
  assert.equal(nearest[0], 'comp-0', 'a comp is its own nearest neighbour');
  assert.ok(distance >= 0 && Number.isFinite(distance), `distance ${distance}`);
  // A far-away board row sits further from the comps than a comp does.
  const far = proto('far', '2026-01-01');
  const farD = compDistance({ ...far, tvl_usd: 50_000_000, change_7d: -40 }, comps, protos, snap.as_of);
  assert.ok(farD.distance > distance, `far ${farD.distance} should exceed self ${distance}`);
});

test('thinTrigger: the flip needs more implied value or more share, never less', () => {
  // Capital $500 + gas $2 x 14 actions = $528 cost; at 0.05% share
  // an expected value of $2M nets $472 over 6.7h = $70/h: THIN.
  const t = thinTrigger(row(), proto('x', '2024-01-01'));
  assert.ok(t.needImpliedUsd > row().implied_value_usd, `need ${t.needImpliedUsd} above ${row().implied_value_usd}`);
  assert.ok(t.gapPct > 0, `gap ${t.gapPct}%`);
  assert.ok(t.needShare > 0.0005 && t.needShare <= 0.01, `share ${t.needShare}`);
  assert.ok(t.trigger.startsWith('FARM'), `trigger ${t.trigger}`);
  // The displayed share is never the 0.05% the row already has.
  assert.ok(!t.trigger.includes('0.05% farmer share instead of 0.05%'), `trigger must not print a no-op share: ${t.trigger}`);
});

test('buildHunt on the fixture: shapes, sorts and watchlist coverage', () => {
  const snap = fixtureSnapshot();
  const radar = buildRadar(snap);
  const h = radar.hunt;
  assert.equal(h.top5.length, 5, 'top 5');
  assert.equal(h.scores.length, radar.board.length, 'one score per board row');
  const sorted = [...h.scores].sort((a, b) => b.score - a.score);
  assert.deepEqual(h.scores.map((s) => s.slug), radar.board.map((r) => r.slug), 'scores follow board order');
  assert.deepEqual(h.top5, sorted.slice(0, 5).map((s) => s.slug), 'top5 are the five highest scores');
  for (const s of h.scores) assert.ok(s.score >= 0 && s.score <= 100, `score ${s.score}`);
  // The fixture watchlist has 5 entries, all on the board.
  assert.equal(h.watchlist.length, 5, 'watchlist intel covers the fixture watchlist');
  for (const w of h.watchlist) {
    assert.ok(w.reason.length > 0, 'reason present');
    assert.ok(w.trigger.length > 0, 'trigger present');
    assert.ok(Array.isArray(w.signals), 'signals list present');
  }
  // One trigger per THIN row, smallest gap first.
  const nThin = radar.board.filter((r) => r.verdict === 'THIN').length;
  assert.equal(h.thinTriggers.length, nThin, 'one trigger per THIN row');
  for (let i = 1; i < h.thinTriggers.length; i += 1) {
    assert.ok((h.thinTriggers[i] as { gapPct: number }).gapPct >= (h.thinTriggers[i - 1] as { gapPct: number }).gapPct, 'triggers sorted by gap');
  }
  // Candidates are sorted by distance, nearest first.
  assert.ok(h.candidates.length > 0, 'launch candidates present');
  for (let i = 1; i < h.candidates.length; i += 1) {
    assert.ok((h.candidates[i] as { distance: number }).distance >= (h.candidates[i - 1] as { distance: number }).distance, 'candidates sorted by distance');
  }
  assert.ok(Number.isFinite(h.candidateSeparation.compsMedian), 'comps separation finite');
  assert.ok(Number.isFinite(h.candidateSeparation.boardMedian), 'board separation finite');
  assert.ok(h.rankingCheck.spearman >= -1 && h.rankingCheck.spearman <= 1, 'spearman in range');
  assert.equal(h.topRisks.length, 3, 'three top risks');
});

test('buildHunt agrees with the direct builders', () => {
  const snap = fixtureSnapshot();
  const radar = buildRadar(snap);
  const comps = compPoints(snap);
  const protos = new Map(snap.protocols.map((p) => [p.slug, p]));
  const catComps = new Map<string, number>();
  for (const pt of comps) {
    const cat = protos.get(pt.slug)?.category ?? 'Unknown';
    catComps.set(cat, (catComps.get(cat) ?? 0) + 1);
  }
  const signals = buildSignals(snap, radar.board, catComps);
  const direct = buildHunt(snap, radar.board, protos, comps, signals);
  assert.deepEqual(direct, radar.hunt, 'buildHunt through the pipeline equals the direct call');
});
