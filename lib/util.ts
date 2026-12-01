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

/** Least squares for a small feature matrix, by Gaussian elimination
 *  on the normal equations. Pure numbers: each row is a feature
 *  vector, ys the targets. Returns one coefficient per feature. */
export function leastSquares(rows: number[][], ys: number[]): number[] {
  const k = rows[0]?.length ?? 0;
  const ata: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const atb: number[] = new Array<number>(k).fill(0);
  for (let i = 0; i < rows.length; i += 1) {
    const f = rows[i] as number[];
    const y = ys[i] as number;
    for (let a = 0; a < k; a += 1) {
      atb[a] = (atb[a] as number) + (f[a] as number) * y;
      for (let b = 0; b < k; b += 1) {
        (ata[a] as number[])[b] = ((ata[a] as number[])[b] as number) + (f[a] as number) * (f[b] as number);
      }
    }
  }
  const m = ata.map((row, i) => [...row, atb[i] as number]);
  for (let col = 0; col < k; col += 1) {
    let piv = col;
    for (let r = col + 1; r < k; r += 1) {
      if (Math.abs((m[r] as number[])[col] as number) > Math.abs((m[piv] as number[])[col] as number)) piv = r;
    }
    const tmp = m[col] as number[];
    m[col] = m[piv] as number[];
    m[piv] = tmp;
    const div = (m[col] as number[])[col] as number;
    if (Math.abs(div) < 1e-12) continue;
    for (let r = 0; r < k; r += 1) {
      if (r === col) continue;
      const factor = ((m[r] as number[])[col] as number) / div;
      for (let c = col; c <= k; c += 1) {
        (m[r] as number[])[c] = ((m[r] as number[])[c] as number) - factor * ((m[col] as number[])[c] as number);
      }
    }
  }
  return m.map((row, i) => {
    const div = row[i] as number;
    return Math.abs(div) < 1e-12 ? 0 : (row[k] as number) / div;
  });
}

