# Backend Live (Opsional) — Token Launch Radar

> **Status: desain + skeleton, BUKAN bagian dari entry bounty.**
> Entry bounty tetap berbasis snapshot tersegel (758 protokol, 10 field,
> tanpa network di dashboard, dashboard statis < 64 KB). Dokumen ini dan
> folder `live/` menunjukkan bagaimana sistem naik kelas ke live **setelah**
> bounty selesai — tanpa mengubah kontrak snapshot dan tanpa menyentuh
> `main.ts`, `lib/`, atau `dashboard/`.
>
> Aturan pemisah yang tidak boleh dilanggar:
> - `live/` **tidak pernah** diimpor oleh `main.ts`, `lib/`, atau `dashboard/`.
> - Dashboard tetap statis: **tidak ada `fetch` di dashboard**.
> - `live/` hanya menulis snapshot baru; pipeline build-time yang sudah ada
>   (`lib/radar.ts` dan kawan-kawan) tetap membaca snapshot seperti biasa.

## 1. Gambaran Umum

Backend live adalah proses Node 22 (stdlib only, tanpa dependensi eksternal)
yang berjalan di luar entry. Ia melakukan tiga hal, dalam urutan ini:

1. **Polling** — mengambil daftar protokol + TVL dari DefiLlama dan
   harga/market-cap dari CoinGecko, pada interval yang menghormati rate limit
   API gratis.
2. **Deteksi & alert** — membandingkan daftar protokol antar polling untuk
   menemukan pendatang baru, menghitung sinyal hunter (lonjakan TVL,
   protokol masuk ambang FARM, dll.), dan menerbitkan alert berbasis aturan.
3. **Penerbitan snapshot** — menulis snapshot baru dalam format yang
   **identik** dengan kontrak snapshot tersegel, sehingga pipeline build-time
   yang sudah ada dapat memprosesnya tanpa satu baris perubahan.

```
                ┌─────────────────────┐
                │  DefiLlama API      │  GET /protocols (TVL, chain,
                │  (gratis, publik)  │  category, change_7d)
                └──────────┬──────────┘
                           │
                ┌──────────┴──────────┐
                │  CoinGecko API      │  GET /coins/markets
                │  (gratis, publik)  │  (harga, mcap, listed_at)
                └──────────┬──────────┘
                           │  fetch, dengan cache + rate limit
                           ▼
                ┌─────────────────────┐
                │  live/poller.mjs    │  normalisasi → 10 field
                │  - polling interval │  SnapProtocol
                │  - cache + backoff  │  deteksi protokol baru
                │  - dedup slug       │  (diff antar polling)
                └──────────┬──────────┘
                           │  snapshot + delta
                           ▼
                ┌─────────────────────┐      ┌──────────────────┐
                │  live/alerts.mjs    │─────▶│  alert sink      │
                │  mesin alert aturan │      │  (JSONL / webhook│
                │  - lonjakan TVL     │      │   / stdout)      │
                │  - masuk ambang     │      └──────────────────┘
                │    FARM             │
                │  - pendatang baru   │
                └──────────┬──────────┘
                           │
                           ▼
                ┌─────────────────────┐
                │  snapshot.json      │  format IDENTIK dengan
                │  (SQLite / JSONL)   │  kontrak snapshot tersegel
                └──────────┬──────────┘
                           │  dibaca apa adanya oleh
                           ▼
                ┌─────────────────────┐
                │  Pipeline build-time│  main.ts → lib/radar.ts
                │  (TIDAK BERUBAH)   │  → dashboard statis
                └─────────────────────┘
```

## 2. Modul

| Modul | File | Tanggung jawab |
|---|---|---|
| Poller | `live/poller.mjs` | Menjadwalkan polling, memanggil DefiLlama & CoinGecko, menormalisasi respons ke `SnapProtocol`, mendeteksi protokol baru, menulis snapshot + delta. |
| Mesin alert | `live/alerts.mjs` | Mengevaluasi aturan atas snapshot terbaru + delta, menerbitkan alert (JSONL/stdout/webhook). |
| Konfigurasi | `live/config.example.json` | Interval polling, ambang alert, batas rate limit, path penyimpanan. Tanpa kredensial. |
| Penyimpanan | `live/data/` (dibuat saat run) | SQLite (via `node:sqlite` bawaan Node 22) atau JSONL append-only. Tanpa server DB berbayar. |
| Watchlist | `live/watchlist.json` (dibuat pengguna) | Daftar slug yang dipantau; disinkronkan ke field `watchlist` pada snapshot. |

## 3. Poller — DefiLlama & CoinGecko

### 3.1 Sumber data

| Sumber | Endpoint (gratis, publik) | Data yang diambil | Frekuensi yang disarankan |
|---|---|---|---|
| DefiLlama | `GET https://api.llama.fi/protocols` | `slug`, `name`, `category`, `chains`, `tvl`, `change_7d` | 1× / 15 menit |
| CoinGecko | `GET https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&per_page=250&page=N` | `id` → `gecko_id`, `symbol`, `current_price`, `market_cap`, `ath_date` sebagai pendekatan `listed_at` | 1× / 15 menit, halaman bertahap |

### 3.2 Normalisasi ke kontrak snapshot

Poller memetakan respons API ke `SnapProtocol` — 10 field yang sama
persis dengan snapshot tersegel (`lib/types.ts`):

| Field `SnapProtocol` | Sumber |
|---|---|
| `slug` | DefiLlama `slug` (kunci gabung; unik per protokol) |
| `name` | DefiLlama `name` |
| `category` | DefiLlama `category`, atau `null` |
| `chains` | DefiLlama `chains`, atau `[]` |
| `tvl_usd` | DefiLlama `tvl` |
| `change_7d` | DefiLlama `change_7d`, atau `null` |
| `mcap_usd` | CoinGecko `market_cap` (digabung lewat `gecko_id`), atau `null` |
| `listed_at` | CoinGecko `ath_date` / tanggal listing bila tersedia, atau `null` |
| `gecko_id` | CoinGecko `id` yang cocok dengan slug/nama, atau `null` |
| `symbol` | CoinGecko `symbol`, atau `null` |

Aturan gabung CoinGecko: cocokkan berdasarkan `gecko_id` yang sudah
dikenal dari snapshot sebelumnya; bila belum dikenal, cocokkan `symbol`
+ nama yang dinormalisasi (huruf kecil, tanpa spasi). Bila tidak ada
yang cocok, `gecko_id`/`mcap_usd`/`symbol` tetap `null` — **lebih baik
null daripada tebakan yang salah**.

### 3.3 Deteksi protokol baru

Setiap polling, poller membandingkan himpunan slug saat ini dengan
himpunan slug pada polling sebelumnya (disimpan di `live/data/state.json`):

- Slug yang muncul pertama kali → **pendatang baru**, dicatat di delta
  dengan `first_seen` = waktu polling dan `tvl_usd` saat pertama terlihat.
- Slug yang hilang dari daftar → dicatat sebagai `dropped` (bukan dihapus
  dari riwayat; snapshot berikutnya tetap bisa memuatnya bila muncul lagi).
- Delta ditulis ke `live/data/delta-<tanggal>.jsonl`, satu baris JSON per
  kejadian: `{ "ts": ..., "kind": "new" | "dropped", "slug": ..., ... }`.

Pendatang baru yang TVL-nya langsung di atas `floor_usd` adalah sinyal
hunter paling awal: protokol yang belum punya token tapi sudah menarik
TVL besar.

### 3.4 Rate limit & caching

API gratis punya batas yang keras dan tidak bisa dinegosiasi:

| Sumber | Batas gratis (perkiraan) | Strategi |
|---|---|---|
| DefiLlama | Tanpa kunci API; batas longgar tapi tetap ada | 1× / 15 menit, cache respons mentah 15 menit di `live/data/cache/` |
| CoinGecko (tanpa kunci) | ±10–30 panggilan/menit, 10.000–30.000/bulan | Paginasi bertahap (maks. 1 halaman per 5 detik), cache per `gecko_id` 1 jam, hentikan paginasi bila mendekati batas harian |

Mekanisme yang diterapkan poller:

- **Cache disk** — respons mentah disimpan di `live/data/cache/` dengan
  TTL; bila API gagal atau rate limit tercapai, poller memakai cache
  terakhir dan mencatatnya, bukan mengulang request.
- **Backoff eksponensial** — pada HTTP 429, tunggu 60 detik, lalu 120,
  lalu 240 detik; setelah 3 kegagalan berturut-turut, polling dijeda
  sampai interval berikutnya dan kegagalan dicatat di log.
- **Jeda antar request** — minimal 5 detik antar panggilan CoinGecko;
  DefiLlama 1 detik.
- **Satu sumber gagal ≠ seluruh polling gagal** — bila CoinGecko gagal,
  snapshot tetap ditulis dengan `mcap_usd: null` untuk protokol yang
  belum punya harga, dan percobaan ulang dijadwalkan pada interval
  berikutnya. TVL dari DefiLlama adalah sumber utama; harga adalah
  pelengkap.

## 4. Mesin Alert — live/alerts.mjs

Mesin alert bersifat **murni dan berbasis aturan**: ia menerima snapshot
terbaru + delta, mengevaluasi daftar aturan, dan mengembalikan daftar
alert. Tidak ada state tersembunyi di dalam mesin; semua konteks
(snapshot sebelumnya, ambang) dilewatkan sebagai argumen. Ini membuat
aturan mudah diuji: beri masukan, periksa keluaran.

### 4.1 Aturan bawaan

| ID aturan | Nama | Kondisi | Tingkat |
|---|---|---|---|
| `tvl-surge-7d` | Lonjakan TVL 7 hari | `change_7d ≥ 50` dan `tvl_usd ≥ floor_usd` | `high` |
| `tvl-surge-1d` | Lonjakan TVL 1 hari | `change_1d ≥ 100` (bila field tersedia dari delta) dan `tvl_usd ≥ floor_usd` | `high` |
| `farm-entry` | Masuk ambang FARM | Sinyal per jam (`farm.ts`, ambang `FARM_THRESHOLD_PER_HOUR = 100`) terlampaui pertama kali pada polling ini | `high` |
| `new-protocol` | Protokol baru | Slug pertama kali muncul di delta, dengan `tvl_usd ≥ floor_usd` | `medium` |
| `new-protocol-big` | Pendatang baru besar | Slug pertama kali muncul dan `tvl_usd ≥ 10 × floor_usd` | `high` |
| `mcap-gap` | Kesenjangan mcap | `mcap_usd` tersedia dan `mcap_usd / tvl_usd < 0,1` (token dinilai jauh di bawah TVL yang diamankan) | `medium` |
| `watchlist-move` | Pergerakan watchlist | Protokol di `watchlist` mengalami `change_7d` absolut ≥ 25 | `medium` |

Ambang di atas adalah contoh awal yang hidup di `live/config.example.json`;
pengguna menyesuaikannya tanpa mengubah kode.

### 4.2 Bentuk alert

```json
{
  "id": "alert-20261201-091500-tvl-surge-7d-xxx",
  "ts": "2026-12-01T09:15:00+07:00",
  "rule": "tvl-surge-7d",
  "level": "high",
  "slug": "xxx",
  "name": "Xxx Protocol",
  "summary": "TVL naik 87% dalam 7 hari ke $12,4 jt",
  "data": { "tvl_usd": 12400000, "change_7d": 87.2 }
}
```

### 4.3 Tujuan alert (sink)

- **JSONL** (bawaan): `live/data/alerts.jsonl`, satu alert per baris —
  cukup untuk dibaca, di-`grep`, atau diumpankan ke alat lain.
- **stdout**: mode `--once` mencetak alert ke stdout sebagai JSON.
- **Webhook** (opsional, pengguna yang mengisi URL di konfigurasi):
  `POST` dengan body alert di atas. Tanpa URL, sink ini nonaktif —
  tidak ada data yang keluar dari mesin secara diam-diam.

### 4.4 Anti-bising

- **Cooldown per (aturan, slug)**: 24 jam bawaan; alert yang sama tidak
  dikirim ulang sebelum cooldown habis.
- **Dedup**: alert yang identik dengan yang sudah tercatat di
  `live/data/alerts.jsonl` dalam jendela cooldown dilewati.
- **Level**: `high` saja yang diteruskan ke webhook bila pengguna
  mengaturnya begitu; `medium` tetap tercatat di JSONL.

## 5. Sinkronisasi Watchlist

Watchlist adalah daftar slug yang dipantau pengguna (`live/watchlist.json`):

- Poller membaca `live/watchlist.json` setiap polling dan menyalinnya ke
  field `watchlist` pada snapshot — **format yang sama** dengan snapshot
  tersegel, sehingga `lib/radar.ts` tidak perlu tahu watchlist itu berasal
  dari file statis atau dari proses live.
- Slug watchlist yang belum ada di daftar protokol (misalnya protokol
  baru yang pengguna daftarkan duluan) tetap disimpan; begitu slug itu
  muncul di DefiLlama, alert `watchlist-move` mulai berlaku.
- Watchlist tidak pernah ditulis balik ke sumber eksternal; ia murni
  milik pengguna, lokal, dan tanpa kredensial.

## 6. Penyimpanan — SQLite / JSONL, Tanpa Server DB Berbayar

| Data | Format | Lokasi | Alasan |
|---|---|---|---|
| Snapshot terbaru | JSON | `live/data/snapshot.json` | Format identik dengan kontrak snapshot; langsung bisa dibaca pipeline build-time |
| Riwayat snapshot | JSONL (satu snapshot per baris, dipadatkan per hari) | `live/data/snapshots.jsonl` | Append-only, mudah diarsip, tanpa server |
| Delta protokol baru/hilang | JSONL | `live/data/delta-<tanggal>.jsonl` | Jejak audit deteksi |
| Alert | JSONL | `live/data/alerts.jsonl` | Jejak audit alert + dedup/cooldown |
| Cache respons API | JSON mentah + TTL | `live/data/cache/` | Menghindari request berulang saat rate limit |
| State poller | JSON | `live/data/state.json` | Himpunan slug terakhir, waktu polling terakhir, hitung kegagalan |
| Riwayat terstruktur (opsional) | SQLite via `node:sqlite` (bawaan Node 22) | `live/data/radar.sqlite` | Kueri riwayat TVL per slug tanpa server DB; tetap satu file lokal |

Tidak ada PostgreSQL, tidak ada layanan cloud, tidak ada biaya bulanan.
Satu file SQLite + beberapa JSONL sudah cukup untuk ribuan protokol
dengan polling 15 menitan (sekitar 96 snapshot/hari, masing-masing
beberapa ratus KB).

## 7. Umpan ke Pipeline Build-Time — Tanpa Mengubah Kontrak Snapshot

Inilah bagian terpenting dari desain ini: **backend live tidak mengubah
satu pun kontrak yang dipakai entry.**

1. Poller menulis `live/data/snapshot.json` dengan struktur yang sama
   persis dengan snapshot tersegel:
   `{ "as_of": ..., "source": "live", "floor_usd": ..., "protocols": [...], "watchlist": [...] }`.
   Satu-satunya perbedaan adalah `source: "live"` dan `as_of` yang
   bergerak — keduanya sudah bagian dari kontrak (`Snapshot.source`,
   `Snapshot.as_of`).
2. Pipeline build-time yang sudah ada (`main.ts` → `lib/radar.ts`) tidak
   tahu dan tidak peduli snapshot itu berasal dari file tersegel atau
   dari poller live. Cara memakainya adalah mengganti **masukan**,
   bukan kode:
   - Salin `live/data/snapshot.json` ke lokasi masukan snapshot,
     lalu jalankan build seperti biasa; atau
   - jalankan `main.ts` dengan snapshot live sebagai argumen masukan
     (bila build script mendukungnya).
3. Validasi tetap berlaku: snapshot live harus lolos `lib/validate.ts`
   (jumlah protokol mencukupi, field wajib ada, `tvl_usd` ≥ 0) sebelum
   dashboard dibangun. Bila validasi gagal, dashboard lama tetap
   dipakai — **kegagalan backend live tidak pernah merusak dashboard
   yang sudah jadi**.
4. Dashboard tetap statis dan tanpa `fetch`. Satu-satunya yang berubah
   adalah seberapa segar data yang dibakar ke dalamnya pada waktu build.

```
  live/data/snapshot.json ──(salin sebagai masukan)──▶ main.ts
  (source: "live")                                     lib/radar.ts
                                                       lib/validate.ts
                                                            │  (tidak berubah)
                                                            ▼
                                                      dashboard statis
                                                      (tetap tanpa fetch)
```

## 8. Cara Menjalankan

Lihat `live/README.md`. Ringkasnya:

```sh
cd live
cp config.example.json config.json   # sesuaikan interval & ambang
node poller.mjs --once               # satu kali polling (uji coba)
node poller.mjs                      # jalan terus, polling per interval
node alerts.mjs --check              # evaluasi aturan atas snapshot terbaru
```

## 9. Batasan — Dibaca Sebelum Memakai

- **Rate limit API gratis adalah batas nyata.** CoinGecko tanpa kunci
  API membatasi ±10–30 panggilan/menit dan ribuan panggilan/bulan;
  polling 15 menitan dengan paginasi bertahap sudah mendekati batas
  nyaman bila daftar protokol besar. Kunci API gratis CoinGecko
  (bila pengguna mendaftar sendiri) menaikkan batas, tapi itu keputusan
  dan akun pengguna sendiri — skeleton ini tidak membawa kunci apa pun.
- **DefiLlama tidak memberi harga token.** Harga dan market-cap hanya
  dari CoinGecko; protokol tanpa `gecko_id` yang cocok akan selalu
  punya `mcap_usd: null`. Itu kekurangan data, bukan bug.
- **Data holder dan sosial tidak tercakup.** Distribusi holder, jumlah
  pemegang token, dan sinyal sosial (Twitter/X, Discord, Telegram)
  **tidak tersedia** dari DefiLlama maupun CoinGecko gratis. Mendapatkan
  data itu butuh sumber lain (misalnya indexer chain atau API sosial),
  yang sebagian besar berbayar atau butuh kredensial — sengaja di luar
  cakupan skeleton ini.
- **Deteksi "protokol baru" hanya sebaik daftar DefiLlama.** Protokol
  yang belum terdaftar di DefiLlama tidak akan terdeteksi, betapapun
  besar TVL-nya di chain. Ini batas sumber, bukan batas desain.
- **Alert adalah sinyal, bukan rekomendasi.** Lonjakan TVL bisa berarti
  insentif farming, migrasi likuiditas, atau manipulasi — mesin alert
  tidak membedakan sebabnya. Keputusan tetap di tangan pengguna.
- **Skeleton ini tidak memanggil API berbayar dan tidak memakai
  kredensial.** Semua contoh respons di `live/poller.mjs` adalah data
  contoh, bukan hasil panggilan nyata.

## 10. Peta File

| File | Keterangan |
|---|---|
| `docs/LIVE-BACKEND.md` | Dokumen ini |
| `live/README.md` | Cara menjalankan skeleton |
| `live/poller.mjs` | Kerangka poller DefiLlama + CoinGecko |
| `live/alerts.mjs` | Kerangka mesin alert berbasis aturan |
| `live/config.example.json` | Contoh konfigurasi tanpa kredensial |
| `live/package.json` | `token-launch-radar-live`, `type: module`, tanpa dependencies |
