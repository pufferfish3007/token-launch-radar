// Token Launch Radar v3 — entry program for make.fun token-radar-01.
// Node 22, standard library only. Reads the sealed snapshot, scores every
// pre-token protocol with lib/radar.ts, and writes a complete /output:
// board.json, data.js (the dashboard's data), dashboard/, screenshots/
// and dossier.json via vendor/makefun-board.ts.
//
// v3: every value term is kept only if it passes two held-out tests
// (5-fold and older-to-newer time split). New in v3: partial pooling of
// category offsets, an ensemble of the global and pooled models,
// winsorized growth, hazard-shaped seasoning, launch odds judged on
// Brier score AND log-loss, a second placebo (label permutation), four
// named lanes for all 758 protocols, per-chain farm economics with
// break-even share and break-even implied value, and a snapshot-only
// risk score. Any candidate that loses either held-out test is dropped
// and the loss is recorded in docs/VALIDATION.md — the shipped model is
// whatever the tests chose, not whatever looked cleverest.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
// The grader runs it as `node main.ts` with /input/snapshot.json and /output.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, parseSnapshot } from './lib/radar.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1] as string;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snap = parseSnapshot(readFileSync(inputFile, 'utf8'));
const radar = buildRadar(snap);
const issue = boardIssue(radar.board, snap);
if (issue !== null) {
  process.stderr.write(`token radar: board refused: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
mkdirSync(join(out, 'dashboard'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });

writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: radar.board })}\n`);

const data = {
  meta: radar.meta,
  validation: radar.validation,
  rows: radar.board,
  live: radar.live,
  lanes: radar.lanes,
  lane_rows: radar.lane_rows,
};
const dataScript = `window.RADAR = ${JSON.stringify(data)};\n`;
writeFileSync(join(out, 'data.js'), dataScript);
writeFileSync(join(out, 'dashboard', 'data.js'), dataScript);

function copyDir(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const names: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const src = join(from, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(to, name));
    names.push(name);
  }
  return names;
}

const dashFiles = copyDir(join(here, 'dashboard'), join(out, 'dashboard'));
// data.js was written above; remove it from the copied list if a stale one was copied in.
const shots = copyDir(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length}: need 3\n`);
  process.exit(1);
}

writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 65_536,
    screenshots: { max: 4, max_bytes: 524_288 },
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

process.stdout.write(
  `token radar: ${snap.protocols.length} protocols, ${snap.watchlist.length} watchlist, ${radar.board.length} rows\n` +
    `token radar: wrote board.json, data.js, dashboard (${dashFiles.length} files), screenshots (${shots.length}) and dossier.json to ${out}\n`,
);
