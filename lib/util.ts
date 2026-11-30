// Shared small math and time helpers. No Math.random, no Date.now:
// everything here is a pure function of its inputs, so two runs agree.

export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 0) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) * (b - m), 0) / (xs.length - 1));
}

export function percentile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.floor(q * (sorted.length - 1));
  return sorted[i] as number;
}

export function yearsBetween(listedAt: string | null, asOf: string): number | null {
  if (!listedAt) return null;
  const ms = Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${listedAt}T00:00:00Z`);
  if (Number.isNaN(ms) || ms < 0) return 0;
  return ms / (1000 * 60 * 60 * 24 * 365.25);
}

export function ageBand(age: number | null): string {
  if (age === null) return 'unknown';
  if (age < 1) return '<1y';
  if (age < 2) return '1-2y';
  if (age < 3) return '2-3y';
  return '3y+';
}

/** Deterministic pseudo-random multiplier in [0.7, 1.3] from a slug's
 *  FNV-1a hash — the noise control. No Math.random anywhere, so two
 *  runs are byte-identical. */
export function noiseMultiplier(slug: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i += 1) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 0.7 + 0.6 * (h / 0xffffffff);
}

/** Round to 4 significant figures: the byte-budget rounding for data.js.
 *  70,534,362 becomes 70,530,000; 0.1534 stays 0.1534. Values under 1000
 *  are untouched, so small figures keep full precision. */
export function round4(x: number): number {
  if (x === 0 || !Number.isFinite(x)) return x;
  const a = Math.abs(x);
  if (a < 1000) return Math.round(x * 1000) / 1000;
  const digits = Math.floor(Math.log10(a)) - 3;
  const f = 10 ** digits;
  return Math.round(x / f) * f;
}
