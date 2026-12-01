import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSnapshot } from '../lib/snapshot.ts';
import { buildRadar } from '../lib/radar.ts';
import { boardIssue } from '../lib/board.ts';
import { fixtureSnapshot } from './fixtures.ts';

test('parseSnapshot rejects bad JSON and missing fields', () => {
  assert.throws(() => parseSnapshot('not json'), /snapshot/i);
  assert.throws(() => parseSnapshot('{"as_of":"2026-11-14"}'), /snapshot/i);
  const bad = fixtureSnapshot();
  const json = JSON.parse(JSON.stringify(bad)) as Record<string, unknown>;
  delete (json.protocols as Record<string, unknown>[])[0]?.tvl_usd;
  assert.throws(() => parseSnapshot(JSON.stringify(json)), /tvl_usd/i);
});

test('parseSnapshot accepts the real snapshot quirks: null listed_at, negative mcap', () => {
  const snap = fixtureSnapshot();
  snap.protocols[0]!.listed_at = null;
  snap.protocols[1]!.mcap_usd = -1;
  const parsed = parseSnapshot(JSON.stringify(snap));
  assert.equal(parsed.protocols[0]?.listed_at, null);
  assert.equal(parsed.protocols[1]?.mcap_usd, -1);
});

test('buildRadar on the fixture: ranks 1..N, implied non-increasing, watchlist complete', () => {
  const snap = fixtureSnapshot();
  const r = buildRadar(snap);
  assert.ok(r.board.length > 0, 'board is non-empty');
  assert.equal(r.board.length, 10, 'all 10 pre-token candidates are on the board');
  r.board.forEach((row, i) => assert.equal(row.rank, i + 1, `rank ${i + 1}`));
  for (let i = 1; i < r.board.length; i += 1) {
    assert.ok((r.board[i] as { implied_value_usd: number }).implied_value_usd
      <= (r.board[i - 1] as { implied_value_usd: number }).implied_value_usd,
      'implied value is non-increasing');
  }
  const slugs = new Set(r.board.map((x) => x.slug));
  for (const w of snap.watchlist) assert.ok(slugs.has(w), `watchlist ${w} on board`);
  // Lanes account for every protocol.
  const total = r.lanes.reduce((s, l) => s + l.count, 0);
  assert.equal(total, snap.protocols.length);
  // Validation numbers are finite.
  assert.ok(Number.isFinite(r.validation.fold_median_miss));
  assert.ok(Number.isFinite(r.validation.time_median_miss ?? NaN) || r.validation.time_median_miss === null);
  // The gate decides: on this small synthetic fixture the v5 combined
  // spec (Huber + TVL x growth interaction) wins both tests, so it
  // ships here — while on the real snapshot every v5 candidate loses
  // and the v3 model ships. The shipped description always says
  // which model won and why; the test only pins that the gate named
  // one of its three generations.
  assert.ok(
    r.validation.shipped_model.startsWith('v3 model')
    || r.validation.shipped_model.startsWith('v4 model')
    || r.validation.shipped_model.startsWith('v5 model'),
    r.validation.shipped_model,
  );
  const kept = r.validation.term_tests.filter((t) => t.decision === 'keep');
  assert.ok(kept.length >= 3, 'at least the base terms are kept');
});

test('buildRadar is deterministic on the fixture', () => {
  const a = buildRadar(fixtureSnapshot());
  const b = buildRadar(fixtureSnapshot());
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test('boardIssue catches a short board and a missing watchlist entry', () => {
  const snap = fixtureSnapshot();
  const r = buildRadar(snap);
  assert.ok(boardIssue(r.board, snap) !== null, '10 rows fail the 100-row gate');
  // A synthetic 100-row board that passes every other gate, so the
  // watchlist check is the one that fires.
  const step = 'Do one real action in the protocol and write down the hash.';
  const board = Array.from({ length: 100 }, (_, i) => ({
    ...r.board[0] as object,
    slug: `row-${i}`,
    rank: i + 1,
    implied_value_usd: 1_000_000_000 - i * 1_000_000,
    farm_steps: [step, step, step],
    watchlist: i === 0,
  }));
  const snap2 = { ...snap, watchlist: ['row-0'] };
  assert.equal(boardIssue(board as never, snap2), null);
  const fake = { ...snap2, watchlist: ['row-0', 'not-on-board'] };
  assert.match(boardIssue(board as never, fake) as string, /watchlist missing/);
  const badRank = board.map((x) => ({ ...x }));
  (badRank[5] as { rank: number }).rank = 99;
  assert.match(boardIssue(badRank as never, snap2) as string, /rank 6 is wrong/);
});
