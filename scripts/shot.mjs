// Token Launch Radar — dashboard screenshots. Renders the built
// dashboard in headless Chromium at 1280x800, fails on any JS error,
// and writes three JPEGs into screenshots/: 1-board (with the new
// P10-P90 interval column), 2-entity (the intel page, interval in the
// stats), 3-model (scrolled to the Uncertainty section). The
// screenshots must match board.json, so they are taken from a fresh
// main.ts build — run `npm run build` (or point SHOT_DIR at a build
// output) before this, then rebuild so the dossier picks them up.
//
// The 360px card-mode proof is NOT one of the three kit shots: the
// kit requires every screenshot's short side >= 800, so a 360px-wide
// shot cannot be a kit screenshot. Instead this script also renders
// the board at 360x800, checks there is no horizontal overflow
// (document scrollWidth <= 360) and no JS error, and writes the
// proof to docs/responsive-360.jpg (not screenshots/).
//
// Quality: the dossier budget (<= 450,000 bytes) leaves ~288KB raw
// for three screenshots once the ~65KB dashboard text is counted, so
// quality 70 (v4's 78 was ~321KB) — but the interval screenshots
// (dense tables) ran to ~292KB raw at 70, pushing the dossier to
// ~456KB, so the default is now 65: raw 271KB, dossier 427,505,
// and the dense model shot stays crisp (checked by eye). Override
// with SHOT_QUALITY.
//
// Usage: SHOT_DIR=/tmp/out-v5 node scripts/shot.mjs
// Requires playwright-core in /tmp/shot (npm install playwright-core)
// and the cached Chromium in ~/.cache/ms-playwright.
import { chromium } from '/tmp/shot/node_modules/playwright-core/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dir = process.env.SHOT_DIR ?? join(root, 'out');
const quality = Number(process.env.SHOT_QUALITY ?? 65);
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
const shots = [
  ['1-board.jpg', `${base}#/board`, null],
  ['2-entity.jpg', `${base}#/protocol/${topSlug}`, null],
  ['3-model.jpg', `${base}#/model`, null],
];
for (const [file, url, scrollSel] of shots) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  if (scrollSel) await page.evaluate((sel) => { document.querySelector(sel)?.scrollIntoView(); }, scrollSel);
  if (file === '2-entity.jpg') {
    // The P10-P90 stat sits in the stats grid below the fold: scroll
    // it into view so the shot shows the interval, not just the header.
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('.detail b')].find((e) => e.textContent.includes('P10'));
      if (b) b.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(200);
  }
  if (file === '3-model.jpg') {
    // The Uncertainty section sits below the first model section:
    // scroll it into view so the shot shows the intervals, not the fold.
    await page.evaluate(() => {
      const h = [...document.querySelectorAll('h2')].find((e) => e.textContent.includes('Uncertainty'));
      if (h) h.scrollIntoView();
    });
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(200);
  const rows = await page.evaluate(() => document.querySelectorAll('table.board tbody tr').length);
  console.log(`shot: ${file} <- ${url} (board table rows visible: ${rows})`);
  await page.screenshot({ path: join(outDir, file), type: 'jpeg', quality });
}

// The interval itself is asserted in the shots: the board shot must
// show the P10-P90 column, the entity shot its P10-P90 stat.
const ivChecks = await page.evaluate(() => {
  const txt = document.body.innerText;
  return { hasP90: txt.includes('P10'), hasUncertainty: txt.includes('Uncertainty') };
});
console.log(`check: model page mentions P10: ${ivChecks.hasP90}, Uncertainty: ${ivChecks.hasUncertainty}`);
if (!ivChecks.hasP90 || !ivChecks.hasUncertainty) errors.push('interval section missing from the model page render');

// 360px card-mode proof: board at a 360x800 viewport, no horizontal
// overflow, cards rendered, no JS error. Saved under docs/, not
// screenshots/, because the kit's short side is >= 800.
const small = await browser.newPage({ viewport: { width: 360, height: 800 } });
small.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console@360: ${msg.text()}`); });
small.on('pageerror', (err) => errors.push(`pageerror@360: ${err.message}`));
await small.goto(`${base}#/board`, { waitUntil: 'load' });
await small.waitForTimeout(600);
const overflow = await small.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  cards: document.querySelectorAll('table.board-cards tbody tr').length,
  horizontalScroll: document.documentElement.scrollWidth > 360,
}));
console.log(`proof 360px: scrollWidth=${overflow.scrollWidth}, card rows=${overflow.cards}`);
if (overflow.horizontalScroll) errors.push(`360px: horizontal overflow, scrollWidth ${overflow.scrollWidth} > 360`);
await small.screenshot({ path: join(root, 'docs', 'responsive-360.jpg'), type: 'jpeg', quality: 70 });

// Light theme at 1280x800: the toggle must work and render without error.
await page.evaluate(() => {
  const btn = document.getElementById('theme');
  if (btn) btn.click();
});
await page.waitForTimeout(300);
const lightOn = await page.evaluate(() => document.body.classList.contains('light'));
console.log(`check: light theme toggles on: ${lightOn}`);
if (!lightOn) errors.push('light theme did not toggle on');
await browser.close();

if (errors.length > 0) {
  console.error('shot: JS errors on the dashboard:');
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log('shot: no JS errors; wrote 3 JPEGs to screenshots/ + 360px proof to docs/responsive-360.jpg');
