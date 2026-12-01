// live/alerts.mjs — kerangka mesin alert berbasis aturan Token Launch Radar.
//
// Mesin ini MURNI: ia menerima snapshot terbaru + delta protokol baru,
// mengevaluasi daftar aturan, dan mengembalikan daftar alert. Tidak ada
// state tersembunyi di dalam mesin; semua konteks (snapshot sebelumnya,
// ambang, cooldown) dilewatkan sebagai argumen — sehingga aturan mudah
// diuji: beri masukan, periksa keluaran.
//
// Aturan bawaan (ambang hidup di config.json — ubah tanpa mengubah kode):
//   tvl-surge-7d      change_7d >= ambang, tvl di atas floor
//   farm-entry        sinyal per jam melewati ambang FARM (lib/farm.ts:
//                     FARM_THRESHOLD_PER_HOUR = 100)
//   new-protocol      slug pertama kali muncul di delta, tvl di atas floor
//   new-protocol-big  pendatang baru dengan tvl >= 10x floor
//   mcap-gap          mcap/tvl < 0,1 (token dinilai jauh di bawah TVL)
//   watchlist-move    protokol watchlist bergerak >= ambang (abs change_7d)
//
// Pemakaian:
//   node alerts.mjs --check   # evaluasi atas live/data/snapshot.json
//   node alerts.mjs --demo    # evaluasi atas data contoh, tanpa file
//
// Alert diterbitkan ke: stdout (JSON) dan live/data/alerts.jsonl.
// Webhook hanya aktif bila webhookUrl diisi di config.json.

import { mkdir, readFile, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

const DEFAULT_THRESHOLDS = {
  tvlSurge7dPct: 50,
  tvlSurge1dPct: 100,
  mcapTvlRatio: 0.1,
  watchlistMovePct: 25,
  newProtocolBigMultiple: 10,
  cooldownMs: 86_400_000, // 24 jam per (aturan, slug)
  webhookUrl: '',
  webhookLevels: ['high'],
};

// Data contoh — untuk --demo dan pengujian aturan tanpa file.
const DEMO_SNAPSHOT = {
  as_of: '2026-12-01T09:15:00+07:00',
  source: 'live',
  floor_usd: 1_000_000,
  protocols: [
    {
      slug: 'contoh-finance', name: 'Contoh Finance', category: 'Lending',
      chains: ['Ethereum'], tvl_usd: 12_400_000, change_7d: 87.2,
      mcap_usd: 7_100_000, listed_at: '2024-03-11T00:00:00.000Z',
      gecko_id: 'contoh-finance', symbol: 'ctf',
    },
    {
      slug: 'baru-protocol', name: 'Baru Protocol', category: 'Dexes',
      chains: ['Solana'], tvl_usd: 31_000_000, change_7d: null,
      mcap_usd: null, listed_at: null, gecko_id: null, symbol: null,
    },
    {
      slug: 'murah-token', name: 'Murah Token', category: 'Dexes',
      chains: ['Base'], tvl_usd: 20_000_000, change_7d: 5.0,
      mcap_usd: 1_200_000, listed_at: '2025-01-01T00:00:00.000Z',
      gecko_id: 'murah-token', symbol: 'mrh',
    },
  ],
  watchlist: ['contoh-finance'],
};

const DEMO_DELTA = [
  { ts: '2026-12-01T09:15:00+07:00', kind: 'new', slug: 'baru-protocol', name: 'Baru Protocol', tvl_usd: 31_000_000 },
];

// ---------------------------------------------------------------------------
// Aturan — setiap aturan menerima konteks dan mengembalikan 0..n alert mentah
// ---------------------------------------------------------------------------

const fmtUsd = (x) => `$${x >= 1_000_000 ? `${(x / 1_000_000).toFixed(1)} jt` : x.toLocaleString('en-US')}`;

// Sinyal per jam ala lib/farm.ts: ambang FARM_THRESHOLD_PER_HOUR = 100.
// Di sini "per jam" dihitung dari change_7d yang diratakan per jam
// (change_7d / 168 jam) — pendekatan konservatif sampai ada data change_1d.
function farmSignalPerHour(protocol) {
  if (typeof protocol.change_7d !== 'number') return 0;
  return (protocol.change_7d / 168) * (protocol.tvl_usd / 1_000_000);
}

function ruleTvlSurge7d(snapshot, _delta, thresholds) {
  return snapshot.protocols
    .filter((p) => typeof p.change_7d === 'number'
      && p.change_7d >= thresholds.tvlSurge7dPct
      && p.tvl_usd >= snapshot.floor_usd)
    .map((p) => ({
      rule: 'tvl-surge-7d', level: 'high', slug: p.slug, name: p.name,
      summary: `TVL naik ${p.change_7d}% dalam 7 hari ke ${fmtUsd(p.tvl_usd)}`,
      data: { tvl_usd: p.tvl_usd, change_7d: p.change_7d },
    }));
}

function ruleFarmEntry(snapshot, _delta, thresholds) {
  return snapshot.protocols
    .filter((p) => farmSignalPerHour(p) >= 100)
    .map((p) => ({
      rule: 'farm-entry', level: 'high', slug: p.slug, name: p.name,
      summary: `Sinyal per jam ${farmSignalPerHour(p).toFixed(1)} melewati ambang FARM (100)`,
      data: { tvl_usd: p.tvl_usd, change_7d: p.change_7d, signalPerHour: farmSignalPerHour(p) },
    }));
}

function ruleNewProtocol(snapshot, delta, thresholds) {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  return delta
    .filter((e) => e.kind === 'new' && bySlug.has(e.slug))
    .map((e) => {
      const p = bySlug.get(e.slug);
      const big = p.tvl_usd >= snapshot.floor_usd * thresholds.newProtocolBigMultiple;
      return {
        rule: big ? 'new-protocol-big' : 'new-protocol',
        level: big ? 'high' : 'medium',
        slug: p.slug, name: p.name,
        summary: big
          ? `Pendatang baru BESAR: ${fmtUsd(p.tvl_usd)} TVL saat pertama terlihat`
          : `Protokol baru terdeteksi: ${fmtUsd(p.tvl_usd)} TVL`,
        data: { tvl_usd: p.tvl_usd, first_seen: e.ts },
      };
    });
}

function ruleMcapGap(snapshot, _delta, thresholds) {
  return snapshot.protocols
    .filter((p) => typeof p.mcap_usd === 'number' && p.mcap_usd > 0
      && p.tvl_usd > 0 && p.mcap_usd / p.tvl_usd < thresholds.mcapTvlRatio)
    .map((p) => ({
      rule: 'mcap-gap', level: 'medium', slug: p.slug, name: p.name,
      summary: `Mcap ${fmtUsd(p.mcap_usd)} hanya ${(100 * p.mcap_usd / p.tvl_usd).toFixed(1)}% dari TVL ${fmtUsd(p.tvl_usd)}`,
      data: { tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, ratio: p.mcap_usd / p.tvl_usd },
    }));
}

function ruleWatchlistMove(snapshot, _delta, thresholds) {
  const watched = new Set(snapshot.watchlist ?? []);
  return snapshot.protocols
    .filter((p) => watched.has(p.slug)
      && typeof p.change_7d === 'number'
      && Math.abs(p.change_7d) >= thresholds.watchlistMovePct)
    .map((p) => ({
      rule: 'watchlist-move', level: 'medium', slug: p.slug, name: p.name,
      summary: `Watchlist bergerak ${p.change_7d}% dalam 7 hari (TVL ${fmtUsd(p.tvl_usd)})`,
      data: { tvl_usd: p.tvl_usd, change_7d: p.change_7d },
    }));
}

const RULES = [ruleTvlSurge7d, ruleFarmEntry, ruleNewProtocol, ruleMcapGap, ruleWatchlistMove];

// Evaluasi semua aturan. `ctx` berisi snapshot, delta, ambang, dan
// daftar alert sebelumnya (untuk cooldown/dedup).
export function evaluateAlerts(snapshot, delta, thresholds, previousAlerts = []) {
  const now = Date.parse(snapshot.as_of) || Date.now();
  const onCooldown = new Set(
    previousAlerts
      .filter((a) => now - Date.parse(a.ts) < thresholds.cooldownMs)
      .map((a) => `${a.rule}|${a.slug}`),
  );
  const alerts = [];
  for (const rule of RULES) {
    for (const raw of rule(snapshot, delta, thresholds)) {
      if (onCooldown.has(`${raw.rule}|${raw.slug}`)) continue; // anti-bising
      alerts.push({
        id: `alert-${snapshot.as_of.slice(0, 10)}-${raw.rule}-${raw.slug}`,
        ts: snapshot.as_of,
        ...raw,
      });
    }
  }
  return alerts;
}

// ---------------------------------------------------------------------------
// Sink: JSONL + stdout + webhook (opsional)
// ---------------------------------------------------------------------------

async function publishAlerts(alerts, thresholds, dataDir) {
  if (alerts.length === 0) {
    console.log('[alerts] tidak ada alert baru.');
    return;
  }
  await mkdir(dataDir, { recursive: true });
  await appendFile(
    join(dataDir, 'alerts.jsonl'),
    alerts.map((a) => JSON.stringify(a)).join('\n') + '\n',
  );
  for (const alert of alerts) console.log(JSON.stringify(alert));

  if (thresholds.webhookUrl && thresholds.webhookLevels.includes('high')) {
    for (const alert of alerts.filter((a) => a.level === 'high')) {
      try {
        const res = await fetch(thresholds.webhookUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(alert),
        });
        if (!res.ok) console.error(`[alerts] webhook HTTP ${res.status} untuk ${alert.id}`);
      } catch (err) {
        console.error(`[alerts] webhook gagal untuk ${alert.id}:`, err.message);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Entrypoint
// ---------------------------------------------------------------------------

const args = new Set(process.argv.slice(2));
const demo = args.has('--demo');

let thresholds = { ...DEFAULT_THRESHOLDS };
let dataDir = join(HERE, 'data');
try {
  const config = JSON.parse(await readFile(join(HERE, 'config.json'), 'utf8'));
  thresholds = { ...DEFAULT_THRESHOLDS, ...(config.alerts ?? {}) };
  if (config.dataDir) dataDir = join(HERE, config.dataDir);
} catch {
  // tanpa config.json: pakai ambang bawaan
}

let snapshot;
let delta = [];
if (demo) {
  snapshot = DEMO_SNAPSHOT;
  delta = DEMO_DELTA;
  console.log('[alerts] mode --demo: memakai data contoh.');
} else if (args.has('--check')) {
  const snapPath = join(dataDir, 'snapshot.json');
  if (!existsSync(snapPath)) {
    console.error('[alerts] snapshot tidak ditemukan — jalankan `node poller.mjs --once` dulu.');
    process.exit(1);
  }
  snapshot = JSON.parse(await readFile(snapPath, 'utf8'));
  // Delta hari ini, bila ada.
  const day = snapshot.as_of.slice(0, 10);
  const deltaPath = join(dataDir, `delta-${day}.jsonl`);
  if (existsSync(deltaPath)) {
    const lines = (await readFile(deltaPath, 'utf8')).trim().split('\n').filter(Boolean);
    delta = lines.map((l) => JSON.parse(l));
  }
} else {
  console.error('Pemakaian: node alerts.mjs --check | --demo');
  process.exit(1);
}

let previousAlerts = [];
const alertsPath = join(dataDir, 'alerts.jsonl');
if (existsSync(alertsPath)) {
  const lines = (await readFile(alertsPath, 'utf8')).trim().split('\n').filter(Boolean);
  previousAlerts = lines.map((l) => JSON.parse(l));
}

const alerts = evaluateAlerts(snapshot, delta, thresholds, previousAlerts);
await publishAlerts(alerts, thresholds, dataDir);
