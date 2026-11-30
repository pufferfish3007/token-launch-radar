import test from 'node:test';
import assert from 'node:assert/strict';
import { bandRates, globalRateOf, oddsPredict, scoreOdds } from '../lib/odds.ts';
import type { SnapProtocol } from '../lib/types.ts';

const mk = (slug: string, listed: string | null, token: boolean): SnapProtocol => ({
  slug, name: slug, category: 'Lending', chains: ['Ethereum'], change_7d: 0,
  gecko_id: token ? slug : null, listed_at: listed,
  mcap_usd: token ? 1000 : null, symbol: token ? 'T' : null, tvl_usd: 100_000_000,
});

test('globalRateOf is the token share, smoothed (tok+2)/(n+4)', () => {
  const ps = [mk('a', '2020-01-01', true), mk('b', '2020-01-01', false), mk('c', '2020-01-01', false)];
  // (1 + 2) / (3 + 4) = 3/7.
  assert.equal(globalRateOf(ps), 3 / 7);
});

test('bandRates rises with age on a cohort that does', () => {
  const ps: SnapProtocol[] = [];
  for (let i = 0; i < 10; i += 1) ps.push(mk(`young-${i}`, '2026-06-01', i < 1));
  for (let i = 0; i < 10; i += 1) ps.push(mk(`old-${i}`, '2021-01-01', i < 5));
  const bands = bandRates(ps, '2026-11-14');
  assert.ok((bands.get('3y+') as number) > (bands.get('<1y') as number), 'old cohort tokenises more');
});

test('oddsPredict stays inside [0.05, 0.85] and rises with age', () => {
  const ps: SnapProtocol[] = [];
  for (let i = 0; i < 20; i += 1) ps.push(mk(`y-${i}`, '2026-06-01', i < 2));
  for (let i = 0; i < 20; i += 1) ps.push(mk(`o-${i}`, '2021-01-01', i < 10));
  const g = globalRateOf(ps);
  const young = oddsPredict('age075', ps, mk('q', '2026-06-01', false), '2026-11-14', g);
  const old = oddsPredict('age075', ps, mk('q', '2021-01-01', false), '2026-11-14', g);
  assert.ok(young >= 0.05 && young <= 0.85, `young odds ${young}`);
  assert.ok(old >= 0.05 && old <= 0.85, `old odds ${old}`);
  assert.ok(old > young, 'older protocol gets higher odds');
});

test('scoreOdds: Brier in [0, 1], log-loss non-negative, and a constant model scores (1-rate)^2', () => {
  const train = [mk('a', '2020-01-01', true), mk('b', '2020-01-01', true), mk('c', '2020-01-01', false)];
  const testSet = [mk('d', '2020-01-01', true)];
  const s = scoreOdds('global', train, testSet, '2026-11-14');
  // Global rate of train is (2+2)/(3+4) = 4/7; the test protocol has a
  // token, so Brier is (1 - 4/7)^2 and log-loss is -ln(4/7).
  assert.ok(Math.abs(s.brier - (3 / 7) ** 2) < 1e-12, `brier ${s.brier}`);
  assert.ok(Math.abs(s.logloss - -Math.log(4 / 7)) < 1e-12, `logloss ${s.logloss}`);
  assert.ok(s.brier >= 0 && s.brier <= 1);
  assert.ok(s.logloss >= 0);
});
