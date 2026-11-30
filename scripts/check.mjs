// Token Launch Radar v4 — local gate checks. Runs the test suite,
// enforces the dashboard byte budget the dossier text cap imposes
// (app.css + app.js + index.html must fit in 65,536 bytes, because
// data.js is a single line the dossier builder truncates away), and —
// when the sealed kit snapshot is present — rebuilds twice and
// requires byte-identical output. Skips the kit-dependent part when
// the kit is absent (CI), and says so.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, statSync, readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
let failed = 0;
const fail = (msg) => { failed += 1; process.stderr.write(`check: FAIL ${msg}\n`); };
const ok = (msg) => process.stdout.write(`check: ok ${msg}\n`);

// 1. Dashboard byte budget.
const dashFiles = ['app.css', 'app.js', 'index.html'];
let dashBytes = 0;
for (const f of dashFiles) {
  const p = join(root, 'dashboard', f);
  if (!existsSync(p)) { fail(`dashboard/${f} is missing`); continue; }
  dashBytes += statSync(p).size;
}
if (dashBytes >= 65536) fail(`dashboard source is ${dashBytes} bytes, must be < 65536`);
else ok(`dashboard source ${dashBytes} bytes (< 65536)`);

// 2. No network in the dashboard: no fetch, no http(s) URLs, no
// external script or stylesheet references.
// fetch/XHR, any http(s) URL, or a protocol-relative src="//...".
// A relative <script src="../data.js"> is local and fine.
const netRe = /\bfetch\s*\(|XMLHttpRequest|https?:\/\/|src\s*=\s*["']\/\//i;
for (const f of dashFiles) {
  const p = join(root, 'dashboard', f);
  if (!existsSync(p)) continue;
  const src = readFileSync(p, 'utf8');
  // data.js is generated; the shipped dashboard files must not call out.
  if (netRe.test(src)) fail(`dashboard/${f} references the network`);
}
ok('dashboard files make no network calls');

// 3. Test suite.
const test = spawnSync('node', ['--test'], { cwd: root, stdio: 'inherit' });
if (test.status !== 0) fail('node --test failed');
else ok('test suite passes');

// 4. Determinism, when the sealed snapshot is available.
const kitSnap = join(root, '..', '..', 'token-radar-01', 'token-radar-01-kit', 'input', 'snapshot.json');
const snap = process.env.MAKEFUN_INPUT ?? (existsSync(kitSnap) ? kitSnap : null);
if (snap === null || !existsSync(snap)) {
  process.stdout.write('check: skip determinism (no sealed snapshot here; the grader runs main.ts itself)\n');
} else {
  const a = mkdtempSync(join(tmpdir(), 'radar-a-'));
  const b = mkdtempSync(join(tmpdir(), 'radar-b-'));
  try {
    execFileSync('node', ['main.ts', '--input', snap, '--output', a], { cwd: root, stdio: 'pipe' });
    execFileSync('node', ['main.ts', '--input', snap, '--output', b], { cwd: root, stdio: 'pipe' });
    const walk = (dir, base = '') => {
      const out = [];
      for (const name of readdirSync(dir).sort()) {
        const p = join(dir, name);
        const rel = base ? `${base}/${name}` : name;
        const st = statSync(p);
        if (st.isDirectory()) out.push(...walk(p, rel));
        else out.push(rel);
      }
      return out;
    };
    const filesA = walk(a);
    const filesB = walk(b);
    if (JSON.stringify(filesA) !== JSON.stringify(filesB)) fail('two runs produced different file lists');
    for (const f of filesA) {
      if (readFileSync(join(a, f)).equals(readFileSync(join(b, f)))) continue;
      fail(`two runs differ in ${f}`);
    }
    if (failed === 0) ok('two runs are byte-identical');
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
}

if (failed > 0) {
  process.stderr.write(`check: ${failed} failure(s)\n`);
  process.exit(1);
}
process.stdout.write('check: all green\n');
