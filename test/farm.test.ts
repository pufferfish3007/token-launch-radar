import test from 'node:test';
import assert from 'node:assert/strict';
import { gasFor, capitalFor, farmVerdict, farmPlan, riskScore, farmTimeline } from '../lib/farm.ts';
import type { SnapProtocol } from '../lib/types.ts';

const p = (over: Partial<SnapProtocol> & { slug: string }): SnapProtocol => ({
  name: over.slug, category: 'Lending', chains: ['Ethereum'], change_7d: 0,
  gecko_id: null, listed_at: null, mcap_usd: null, symbol: null,
  tvl_usd: 100_000_000, ...over,
});

test('gasFor uses the stated table, $2 for unknown chains', () => {
  assert.equal(gasFor(['Ethereum']), 9);
  assert.equal(gasFor(['Solana']), 1);
  assert.equal(gasFor(['Base']), 2);
  assert.equal(gasFor(['SomeNewChain']), 2);
  assert.equal(gasFor(['Ethereum'], 0.5), 4.5);
  assert.equal(gasFor(['Ethereum'], 1.5), 13.5);
});

test('capitalFor is a fixed $500 for every row', () => {
  assert.equal(capitalFor(1), 500);
  assert.equal(capitalFor(1_000_000_000), 500);
});

test('farmVerdict: FARM needs net > 0 and >= $100/hour; THIN is net > 0 below that', () => {
  // Age 1 -> 45 hold days, 6 weeks, 11 gas actions on Ethereum ($9):
  // cost $500 + $99 = $599, hours 5.2.
  // expected 100_000 -> farmer share 0.05% = $50, minus $599 = negative.
  const skip = farmVerdict(p({ slug: 'a' }), 1, 100_000, 0.1);
  assert.equal(skip.verdict, 'SKIP');
  assert.ok(skip.net < 0);
  // expected 4_000_000 -> share $2,000, minus $599 = $1,401 net,
  // $269/hour -> FARM.
  const farm = farmVerdict(p({ slug: 'b' }), 1, 4_000_000, 0.1);
  assert.equal(farm.verdict, 'FARM');
  assert.ok(farm.netPerHour >= 100);
  // expected 1_200_000 -> share $600, minus $599 = $1 net, $0.2/hour -> THIN.
  const thin = farmVerdict(p({ slug: 'c' }), 1, 1_200_000, 0.1);
  assert.equal(thin.verdict, 'THIN');
  assert.ok(thin.net > 0 && thin.netPerHour < 100);
});

test('farmVerdict break-even share is capital+gas over expected value', () => {
  const v = farmVerdict(p({ slug: 'a' }), 1, 2_000_000, 0.1);
  // 11 gas actions at $9 = $99, plus $500 capital = $599; 599/2,000,000
  // = 0.0002995, rounded to 6 decimals in the verdict.
  assert.ok(Math.abs(v.breakEvenShare - 0.0003) < 1e-6, `be ${v.breakEvenShare}`);
  assert.ok(v.breakEvenImplied > 0, 'break-even implied value is positive');
});

test('farmPlan has 3-12 steps, each 20-600 chars, and a timeline', () => {
  const plan = farmPlan(p({ slug: 'a', chains: ['Solana'] }), 2, 500, 1);
  assert.ok(plan.steps.length >= 3 && plan.steps.length <= 12, `steps ${plan.steps.length}`);
  for (const s of plan.steps) {
    assert.ok(s.trim().length >= 20 && s.trim().length <= 600, `step length ${s.trim().length}`);
  }
  assert.ok(plan.holdDays >= 1 && plan.hours > 0);
  const tl = farmTimeline(p({ slug: 'a' }), 2);
  assert.ok(tl.length >= 2, 'timeline has at least two events');
  assert.equal(tl[0]?.label, 'fresh wallet');
  assert.equal(tl[tl.length - 1]?.label, 'claim + exit test');
  assert.ok(tl.every((e) => e.day >= 0 && e.day <= plan.holdDays), 'timeline stays inside the hold');
});

test('riskScore is 0-9 and single-chain + falling TVL scores higher', () => {
  const risky = riskScore(p({ slug: 'a', chains: ['Ethereum'], change_7d: -25, tvl_usd: 60_000_000 }), null, 0);
  const calm = riskScore(p({ slug: 'b', chains: ['Ethereum', 'Solana', 'Base'], change_7d: 5, tvl_usd: 5_000_000_000 }), 4, 10);
  assert.ok(risky.score >= 0 && risky.score <= 9);
  assert.ok(calm.score >= 0 && calm.score <= 9);
  assert.ok(risky.score > calm.score, `risky ${risky.score} > calm ${calm.score}`);
});
