// live/poller.mjs — kerangka poller backend live Token Launch Radar.
//
// Mengambil daftar protokol + TVL dari DefiLlama dan harga/market-cap
// dari CoinGecko (keduanya API gratis, publik, tanpa kunci), lalu
// menormalisasi ke 10 field SnapProtocol yang SAMA PERSIS dengan kontrak
// snapshot tersegel (lib/types.ts). Hasilnya ditulis ke live/data/.
//
// BUKAN bagian dari entry bounty: file ini tidak pernah diimpor oleh
// main.ts, lib/, atau dashboard/. Dashboard tetap statis, tanpa fetch.
// Skeleton ini tidak memanggil API berbayar dan tidak memakai kredensial.
//
// Pemakaian:
//   node poller.mjs --once   # satu kali polling (uji coba)
//   node poller.mjs          # jalan terus, polling per interval
//   node poller.mjs --demo   # jalan dengan data contoh, tanpa network
//
// Contoh respons DefiLlama GET /protocols (satu entri dari array):
//   {
//     "id": "123", "name": "Contoh Finance", "slug": "contoh-finance",
//     "category": "Lending", "chains": ["Ethereum", "Arbitrum"],
//     "tvl": 12400000, "change_7d": 87.2, "mcap": null
//   }
//
// Contoh respons CoinGecko GET /coins/markets (satu entri dari array):
//   {
//     "id": "contoh-finance", "symbol": "ctf", "name": "Contoh Finance",
//     "current_price": 1.42, "market_cap": 7100000,
//     "ath_date": "2024-03-11T00:00:00.000Z"
//   }

import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// Data contoh — dipakai mode --demo dan sebagai fallback bila API tidak
// terjangkau saat uji coba. BUKAN hasil panggilan nyata.
// ---------------------------------------------------------------------------

const DEMO_LLAMA = [
  {
    id: '1',
    name: 'Contoh Finance',
    slug: 'contoh-finance',
    category: 'Lending',
    chains: ['Ethereum', 'Arbitrum'],
    tvl: 12_400_000,
    change_7d: 87.2,
    mcap: null,
  },
  {
    id: '2',
    name: 'Baru Protocol',
    slug: 'baru-protocol',
    category: 'Dexes',
    chains: ['Solana'],
    tvl: 3_100_000,
    change_7d: null,
    mcap: null,
  },
];

const DEMO_GECKO = [
  {
    id: 'contoh-finance',
    symbol: 'ctf',
    name: 'Contoh Finance',
    current_price: 1.42,
    market_cap: 7_100_000,
    ath_date: '2024-03-11T00:00:00.000Z',
  },
];

// ---------------------------------------------------------------------------
// Konfigurasi
// ---------------------------------------------------------------------------

async function loadConfig() {
  const fallback = {
    pollIntervalMs: 900_000,
    floorUsd: 1_000_000,
    dataDir: './data',
    watchlistPath: './watchlist.json',
    defillama: {
      protocolsUrl: 'https://api.llama.fi/protocols',
      cacheTtlMs: 900_000,
      minGapMs: 1000,
    },
    coingecko: {
      marketsUrl: 'https://api.coingecko.com/api/v3/coins/markets',
      vsCurrency: 'usd',
      perPage: 250,
      maxPages: 4,
      minGapMs: 5000,
      cacheTtlMs: 3_600_000,
      dailyCallBudget: 8000,
    },
    retry: { maxAttempts: 3, initialDelayMs: 60_000, backoffFactor: 2 },
  };
  const path = join(HERE, 'config.json');
  if (!existsSync(path)) return fallback;
  return { ...fallback, ...JSON.parse(await readFile(path, 'utf8')) };
}

// ---------------------------------------------------------------------------
// HTTP dengan cache disk, jeda antar request, dan backoff pada HTTP 429
// ---------------------------------------------------------------------------

function cachePath(dataDir, key) {
  return join(dataDir, 'cache', `${key}.json`);
}

async function readCache(dataDir, key, ttlMs) {
  try {
    const raw = JSON.parse(await readFile(cachePath(dataDir, key), 'utf8'));
    if (Date.now() - raw.cachedAt > ttlMs) return null; // kedaluwarsa
    return raw.data;
  } catch {
    return null;
  }
}

async function writeCache(dataDir, key, data) {
  await mkdir(join(dataDir, 'cache'), { recursive: true });
  await writeFile(
    cachePath(dataDir, key),
    JSON.stringify({ cachedAt: Date.now(), data }),
  );
}

// fetch dengan backoff eksponensial pada 429 / 5xx. Mengembalikan null
// setelah maxAttempts kegagalan — pemanggil yang memutuskan fallback.
async function fetchWithRetry(url, retry, label) {
  let delay = retry.initialDelayMs;
  for (let attempt = 1; attempt <= retry.maxAttempts; attempt += 1) {
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (res.ok) return await res.json();
    console.error(`[${label}] HTTP ${res.status} (percobaan ${attempt}/${retry.maxAttempts})`);
    if (res.status !== 429 && res.status < 500) return null;
    if (attempt < retry.maxAttempts) {
      await sleep(delay);
      delay *= retry.backoffFactor;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Normalisasi ke SnapProtocol (10 field — kontrak snapshot tersegel)
// ---------------------------------------------------------------------------

function normalizeProtocol(llamaEntry, geckoBySlug) {
  const gecko = geckoBySlug.get(llamaEntry.slug) ?? null;
  return {
    slug: llamaEntry.slug,
    name: llamaEntry.name,
    category: llamaEntry.category ?? null,
    chains: Array.isArray(llamaEntry.chains) ? llamaEntry.chains : [],
    tvl_usd: typeof llamaEntry.tvl === 'number' ? llamaEntry.tvl : 0,
    change_7d: typeof llamaEntry.change_7d === 'number' ? llamaEntry.change_7d : null,
    mcap_usd: gecko?.market_cap ?? null,
    listed_at: gecko?.ath_date ?? null,
    gecko_id: gecko?.id ?? null,
    symbol: gecko?.symbol ?? null,
  };
}

// Cocokkan entri CoinGecko ke slug DefiLlama: utamakan id yang sama,
// lalu symbol + nama yang dinormalisasi. Bila tidak cocok, biarkan null
// — lebih baik null daripada tebakan yang salah.
function matchGecko(llamaList, geckoList) {
  const byId = new Map(geckoList.map((g) => [g.id, g]));
  const bySymbolName = new Map(
    geckoList.map((g) => [`${g.symbol?.toLowerCase()}|${g.name?.toLowerCase().replace(/\s+/g, '')}`, g]),
  );
  const out = new Map();
  for (const p of llamaList) {
    const direct = byId.get(p.slug);
    if (direct) {
      out.set(p.slug, direct);
      continue;
    }
    const key = `${p.name?.toLowerCase().replace(/\s+/g, '')}`;
    const fuzzy = [...bySymbolName.values()].find(
      (g) => g.name?.toLowerCase().replace(/\s+/g, '') === key,
    );
    if (fuzzy) out.set(p.slug, fuzzy);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Deteksi protokol baru: diff himpunan slug antar polling
// ---------------------------------------------------------------------------

function detectDelta(prevSlugs, current) {
  const now = new Date().toISOString();
  const currentSlugs = new Set(current.map((p) => p.slug));
  const added = current.filter((p) => !prevSlugs.has(p.slug));
  const dropped = [...prevSlugs].filter((s) => !currentSlugs.has(s));
  const events = [
    ...added.map((p) => ({
      ts: now, kind: 'new', slug: p.slug, name: p.name, tvl_usd: p.tvl_usd,
    })),
    ...dropped.map((slug) => ({ ts: now, kind: 'dropped', slug })),
  ];
  return { events, currentSlugs };
}

// ---------------------------------------------------------------------------
// Satu siklus polling
// ---------------------------------------------------------------------------

async function pollOnce(config, demo) {
  const dataDir = join(HERE, config.dataDir);
  await mkdir(dataDir, { recursive: true });

  // 1. DefiLlama — daftar protokol + TVL.
  let llamaList;
  if (demo) {
    llamaList = DEMO_LLAMA;
  } else {
    llamaList =
      (await readCache(dataDir, 'llama-protocols', config.defillama.cacheTtlMs)) ??
      (await fetchWithRetry(config.defillama.protocolsUrl, config.retry, 'defillama'));
    if (llamaList) await writeCache(dataDir, 'llama-protocols', llamaList);
  }
  if (!Array.isArray(llamaList)) {
    console.error('[poller] DefiLlama tidak tersedia dan cache kosong — polling dibatalkan.');
    return null;
  }
  // Filter ke protokol di atas floor, seperti snapshot tersegel.
  llamaList = llamaList.filter((p) => typeof p.tvl === 'number' && p.tvl >= config.floorUsd);

  // 2. CoinGecko — harga/mcap, halaman bertahap dengan jeda.
  //    Satu sumber gagal TIDAK menggagalkan seluruh polling: mcap jadi null.
  let geckoList = [];
  if (demo) {
    geckoList = DEMO_GECKO;
  } else {
    for (let page = 1; page <= config.coingecko.maxPages; page += 1) {
      const cacheKey = `gecko-markets-p${page}`;
      const cached = await readCache(dataDir, cacheKey, config.coingecko.cacheTtlMs);
      if (cached) {
        geckoList.push(...cached);
        continue;
      }
      const url =
        `${config.coingecko.marketsUrl}?vs_currency=${config.coingecko.vsCurrency}` +
        `&per_page=${config.coingecko.perPage}&page=${page}`;
      const pageData = await fetchWithRetry(url, config.retry, `coingecko p${page}`);
      if (!Array.isArray(pageData) || pageData.length === 0) break; // habis / rate limit
      geckoList.push(...pageData);
      await writeCache(dataDir, cacheKey, pageData);
      if (page < config.coingecko.maxPages) await sleep(config.coingecko.minGapMs);
    }
  }

  // 3. Normalisasi + gabung.
  const geckoBySlug = matchGecko(llamaList, geckoList);
  const protocols = llamaList.map((p) => normalizeProtocol(p, geckoBySlug));

  // 4. Watchlist: disalin apa adanya ke snapshot (format kontrak).
  let watchlist = [];
  try {
    watchlist = JSON.parse(await readFile(join(HERE, config.watchlistPath), 'utf8'));
    if (!Array.isArray(watchlist)) watchlist = [];
  } catch {
    watchlist = []; // belum ada watchlist — bukan error
  }

  // 5. Deteksi protokol baru dari state sebelumnya.
  const statePath = join(dataDir, 'state.json');
  let prevSlugs = new Set();
  try {
    const state = JSON.parse(await readFile(statePath, 'utf8'));
    prevSlugs = new Set(state.slugs ?? []);
  } catch {
    prevSlugs = new Set();
  }
  const { events, currentSlugs } = detectDelta(prevSlugs, protocols);

  // 6. Tulis snapshot — struktur IDENTIK dengan kontrak snapshot tersegel.
  const snapshot = {
    as_of: new Date().toISOString(),
    source: 'live',
    floor_usd: config.floorUsd,
    protocols,
    watchlist,
  };
  await writeFile(join(dataDir, 'snapshot.json'), JSON.stringify(snapshot, null, 2));
  await appendFile(
    join(dataDir, 'snapshots.jsonl'),
    JSON.stringify(snapshot) + '\n',
  );
  if (events.length > 0) {
    const day = new Date().toISOString().slice(0, 10);
    await appendFile(
      join(dataDir, `delta-${day}.jsonl`),
      events.map((e) => JSON.stringify(e)).join('\n') + '\n',
    );
  }
  await writeFile(
    statePath,
    JSON.stringify({
      lastPoll: snapshot.as_of,
      slugs: [...currentSlugs],
      protocolCount: protocols.length,
    }),
  );

  console.log(
    `[poller] ${snapshot.as_of} — ${protocols.length} protokol, ` +
      `${events.filter((e) => e.kind === 'new').length} baru, ` +
      `${events.filter((e) => e.kind === 'dropped').length} hilang.`,
  );
  return { snapshot, events };
}

// ---------------------------------------------------------------------------
// Entrypoint
// ---------------------------------------------------------------------------

const args = new Set(process.argv.slice(2));
const demo = args.has('--demo');
const once = args.has('--once');

const config = await loadConfig();
if (demo) console.log('[poller] mode --demo: memakai data contoh, tanpa network.');

await pollOnce(config, demo);
if (!once && !demo) {
  console.log(`[poller] polling tiap ${config.pollIntervalMs / 1000} detik. Ctrl+C untuk berhenti.`);
  setInterval(async () => {
    try {
      await pollOnce(config, false);
    } catch (err) {
      console.error('[poller] polling gagal:', err);
    }
  }, config.pollIntervalMs).unref();
}
