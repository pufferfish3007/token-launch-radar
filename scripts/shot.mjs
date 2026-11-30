// Token Launch Radar v4 — dashboard screenshots. Renders the built
// dashboard in headless Chromium at 1280x800, fails on any JS error,
// and writes three JPEGs (quality 85) into screenshots/: 1-board,
// 2-entity (the top-ranked protocol's intel page), 3-graph. The
// screenshots must match board.json, so they are taken from a fresh
// main.ts build — run `npm run build` (or point SHOT_DIR at a build
// output) before this, then rebuild so the dossier picks them up.
//
// Usage: SHOT_DIR=/tmp/out-v4 node scripts/shot.mjs
// Requires playwright-core in /tmp/shot (npm install playwright-core)
// and the cached Chromium in ~/.cache/ms-playwright.
import { chromium } from '/tmp/shot/node_modules/playwright-core/index.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dir = process.env.SHOT_DIR ?? join(root, 'out');
const board = JSON.parse(readFileSync(join(dir, 'board.json'), 'utf8'));
const topSlug = board.rows[0].slug;
const outDir = join(root, 'screenshots');
mkdirSync(outDir, { recursive: true });

// The cached Chromium is build 1255 (chrome-linux64 layout); point
// Playwright at it directly instead of the version it would download.
const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

const base = pathToFileURL(join(dir, 'dashboard', 'index.html')).href;
// Quality 78: the dossier budget (<550,000 bytes total) leaves ~367KB
// raw for three screenshots once the 58KB dashboard text is counted,
// and 85 was ~411KB. The pages are dark flat UI, so 78 stays crisp.
const shots = [
  ['1-board.jpg', `${base}#/board`, null],
  ['2-entity.jpg', `${base}#/protocol/${topSlug}`, '.detail'],
  ['3-graph.jpg', `${base}#/graph`, 'svg.graph'],
];
for (const [file, url, scrollSel] of shots) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  if (scrollSel) await page.evaluate((sel) => { document.querySelector(sel)?.scrollIntoView(); }, scrollSel);
  await page.waitForTimeout(200);
  const rows = await page.evaluate(() => document.querySelectorAll('table.board tbody tr').length);
  console.log(`shot: ${file} <- ${url} (board table rows visible: ${rows})`);
  await page.screenshot({ path: join(outDir, file), type: 'jpeg', quality: 78 });
}
await browser.close();

if (errors.length > 0) {
  console.error('shot: JS errors on the dashboard:');
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log('shot: no JS errors; wrote 3 JPEGs to screenshots/');
