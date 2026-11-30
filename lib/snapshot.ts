// Snapshot parsing and schema validation. The sealed snapshot carries
// exactly ten fields per protocol; a file that breaks that shape is
// refused with an error naming the protocol and the field, never with a
// bare TypeError from deep inside the model. Every check here is
// deterministic and needs no network.

import type { SnapProtocol, Snapshot } from './types.ts';

const FIELDS: [string, (v: unknown) => boolean][] = [
  ['slug', (v): boolean => typeof v === 'string' && v.length > 0 && !/\s/.test(v)],
  ['name', (v): boolean => typeof v === 'string' && v.length > 0],
  ['category', (v): boolean => v === null || typeof v === 'string'],
  ['chains', (v): boolean => Array.isArray(v) && v.every((c) => typeof c === 'string')],
  ['tvl_usd', (v): boolean => typeof v === 'number' && Number.isFinite(v) && v >= 0],
  ['change_7d', (v): boolean => v === null || (typeof v === 'number' && Number.isFinite(v))],
  // mcap_usd accepts any finite number: the sealed snapshot carries one
  // -1 (autofinance), and the comp filter requires mcap > 0 anyway.
  ['mcap_usd', (v): boolean => v === null || (typeof v === 'number' && Number.isFinite(v))],
  ['listed_at', (v): boolean => v === null || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v))],
  ['gecko_id', (v): boolean => v === null || typeof v === 'string'],
  ['symbol', (v): boolean => v === null || typeof v === 'string'],
];

function fail(what: string): never {
  throw new Error(`snapshot: ${what}`);
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    fail('not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) fail('top level is not an object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) fail('as_of is not a YYYY-MM-DD date');
  if (typeof o.source !== 'string' || o.source.length === 0) fail('source is missing');
  if (typeof o.floor_usd !== 'number' || !Number.isFinite(o.floor_usd)) fail('floor_usd is not a number');
  if (!Array.isArray(o.protocols)) fail('protocols is not an array');
  if (!Array.isArray(o.watchlist) || !o.watchlist.every((s) => typeof s === 'string')) {
    fail('watchlist is not an array of slugs');
  }
  const seen = new Set<string>();
  const protocols: SnapProtocol[] = [];
  for (let i = 0; i < o.protocols.length; i += 1) {
    const p = o.protocols[i] as Record<string, unknown>;
    const who = typeof p?.slug === 'string' && (p.slug as string).length > 0 ? `protocol ${p.slug}` : `protocol at index ${i}`;
    if (typeof p !== 'object' || p === null || Array.isArray(p)) fail(`${who}: not an object`);
    for (const [field, ok] of FIELDS) {
      if (!(field in p)) fail(`${who}: field ${field} is missing`);
      if (!ok(p[field])) fail(`${who}: field ${field} has the wrong type or value (${JSON.stringify(p[field])})`);
    }
    const slug = p.slug as string;
    if (seen.has(slug)) fail(`protocol ${slug}: duplicate slug`);
    seen.add(slug);
    protocols.push(p as unknown as SnapProtocol);
  }
  for (const s of o.watchlist as string[]) {
    if (!seen.has(s)) fail(`watchlist names ${s}, which is not among the protocols`);
  }
  return {
    as_of: o.as_of as string,
    source: o.source as string,
    floor_usd: o.floor_usd as number,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

export function hasToken(p: SnapProtocol): boolean {
  return p.gecko_id !== null && p.symbol !== null;
}
