// v6 diagnosis (scratch, not part of the shipped pipeline): can the
// age-regime hypothesis EVER be tested fairly on this snapshot?
// Age at the snapshot date is a deterministic function of the listed
// date (age = as_of - listed_at), so any time split by listed date
// with cutoff C puts comps listed in (as_of - 2y, C) in the young
// train regime. This script prints the counts that decide which
// cutoffs are testable at all — before any error number is seen.
//   node scripts/age-regime-diagnosis.ts --input <snapshot.json>

import { readFileSync } from 'node:fs';
import { parseSnapshot } from '../lib/snapshot.ts';
import { compPoints, V3_RULES } from '../lib/comps.ts';
import { yearsBetween } from '../lib/util.ts';
import type { SnapProtocol } from '../lib/types.ts';

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1] as string;
  return fallback;
}

const snap = parseSnapshot(readFileSync(arg('input', '/input/snapshot.json'), 'utf8'));
const protos = new Map<string, SnapProtocol>();
for (const p of snap.protocols) protos.set(p.slug, p);
const comps = compPoints(snap, V3_RULES);
const asOf = snap.as_of;
console.log(`snapshot as_of=${asOf} comps=${comps.length}`);

const ageOf = (slug: string): number | null => {
  const p = protos.get(slug) as SnapProtocol;
  return yearsBetween(p.listed_at, asOf);
};
const young = (cut: number) => (slug: string): boolean => {
  const a = ageOf(slug);
  return a !== null && a < cut;
};

const nYoung = comps.filter((pt) => young(2)(pt.slug)).length;
const nOld = comps.filter((pt) => {
  const a = ageOf(pt.slug);
  return a === null || a >= 2;
}).length;
const nNull = comps.filter((pt) => ageOf(pt.slug) === null).length;
console.log(`age at snapshot (<2y): young=${nYoung} old-or-unknown=${nOld} (unknown listed_at=${nNull})`);

// Listed-date histogram, half-year buckets.
const buckets = new Map<string, number>();
for (const pt of comps) {
  const l = pt.listed;
  if (l === null) {
    buckets.set('unknown', (buckets.get('unknown') ?? 0) + 1);
    continue;
  }
  const y = l.slice(0, 4);
  const h = l.slice(5, 7) <= '06' ? 'H1' : 'H2';
  const k = `${y}-${h}`;
  buckets.set(k, (buckets.get(k) ?? 0) + 1);
}
console.log('listed-date histogram (comps):');
for (const k of [...buckets.keys()].sort()) console.log(`  ${k}: ${buckets.get(k)}`);

// v5 time split, reproduced with counts.
const train24 = comps.filter((pt) => pt.listed !== null && pt.listed < '2024-01-01');
const test24 = comps.filter((pt) => pt.listed !== null && pt.listed >= '2024-01-01');
console.log(`\nv5 time split (cutoff 2024-01-01): train=${train24.length} test=${test24.length}`);
console.log(`  train young(<2y)=${train24.filter((pt) => young(2)(pt.slug)).length} old=${train24.filter((pt) => !young(2)(pt.slug)).length}`);
console.log(`  test  young(<2y)=${test24.filter((pt) => young(2)(pt.slug)).length} old=${test24.filter((pt) => !young(2)(pt.slug)).length}`);
console.log('  -> the v5 tie is an artifact: 0 young comps in train, young regime never fits.');

// Candidate later cutoffs: when does the young regime become trainable?
console.log('\ncutoff scan (train = listed < cutoff, test = listed >= cutoff):');
for (const cutoff of ['2024-07-01', '2025-01-01', '2025-04-01', '2025-07-01', '2025-10-01', '2026-01-01', '2026-04-01']) {
  const tr = comps.filter((pt) => pt.listed !== null && pt.listed < cutoff);
  const te = comps.filter((pt) => pt.listed !== null && pt.listed >= cutoff);
  const trY = tr.filter((pt) => young(2)(pt.slug)).length;
  const teY = te.filter((pt) => young(2)(pt.slug)).length;
  const ok = trY >= 15 && te.length >= 10 ? 'TESTABLE' : 'not testable';
  console.log(`  ${cutoff}: train=${tr.length} (young ${trY}, old ${tr.length - trY})  test=${te.length} (young ${teY}, old ${te.length - teY})  ${ok}`);
}

// Young-in-train for other age cutoffs at the late cutoffs.
console.log('\nyoung-in-train by age cutoff (train = listed < cutoff):');
for (const cutoff of ['2025-01-01', '2025-07-01', '2025-10-01', '2026-01-01']) {
  const tr = comps.filter((pt) => pt.listed !== null && pt.listed < cutoff);
  const counts = [1.5, 2, 2.5, 3].map((c) => `${c}y:${tr.filter((pt) => young(c)(pt.slug)).length}`).join('  ');
  console.log(`  ${cutoff}: train=${tr.length}  ${counts}`);
}
