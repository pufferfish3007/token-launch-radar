# Backend Live — Skeleton (Token Launch Radar)

Skeleton backend live **opsional** untuk Token Launch Radar. Ini **bukan**
bagian dari entry bounty: entry tetap memakai snapshot tersegel dan
dashboard statis tanpa network. Skeleton ini menunjukkan bagaimana sistem
naik kelas ke live setelah bounty selesai.

## Yang dilakukan skeleton ini

- `poller.mjs` — polling DefiLlama (TVL) & CoinGecko (harga/mcap),
  normalisasi ke 10 field `SnapProtocol`, deteksi protokol baru lewat
  diff antar polling, tulis snapshot + delta ke `live/data/`.
- `alerts.mjs` — mesin alert berbasis aturan atas snapshot terbaru +
  delta (lonjakan TVL, masuk ambang FARM, pendatang baru, dll.).

## Prasyarat

- Node.js 22 atau lebih baru (stdlib only — **tanpa dependensi eksternal**).
- Akses internet ke `api.llama.fi` dan `api.coingecko.com` (API gratis,
  publik, tanpa kunci).

## Cara menjalankan

```sh
cd live

# 1. Salin contoh konfigurasi, lalu sesuaikan interval & ambang bila perlu.
cp config.example.json config.json

# 2. Satu kali polling (uji coba — memakai contoh respons bila API
#    tidak terjangkau, dan tidak pernah memanggil API berbayar).
node poller.mjs --once

# 3. Jalan terus: polling setiap interval yang diatur di config.json.
node poller.mjs

# 4. Evaluasi aturan alert atas snapshot terbaru.
node alerts.mjs --check

# 5. Lihat alert yang tercatat.
cat data/alerts.jsonl
```

## Keluaran

| Path | Isi |
|---|---|
| `data/snapshot.json` | Snapshot terbaru, format **identik** dengan kontrak snapshot tersegel (`source: "live"`) |
| `data/snapshots.jsonl` | Riwayat snapshot (satu per baris) |
| `data/delta-<tanggal>.jsonl` | Protokol baru / hilang per polling |
| `data/alerts.jsonl` | Alert yang diterbitkan |
| `data/state.json` | Himpunan slug terakhir, waktu polling terakhir |
| `data/cache/` | Cache respons mentah API (TTL) |
| `data/radar.sqlite` | (Opsional) riwayat terstruktur via `node:sqlite` |

## Umpan ke pipeline build-time

Salin `data/snapshot.json` sebagai masukan snapshot, lalu jalankan build
seperti biasa (`main.ts` → `lib/radar.ts`). Tidak ada perubahan kode di
pipeline: kontrak snapshot tidak berubah. Bila validasi (`lib/validate.ts`)
gagal, pakai snapshot lama — kegagalan backend live tidak pernah merusak
dashboard yang sudah jadi.

## Batasan

- API gratis punya rate limit (CoinGecko ±10–30 panggilan/menit tanpa
  kunci). Poller memakai cache, jeda antar request, dan backoff
  eksponensial pada HTTP 429.
- Data holder dan sosial **tidak tercakup** — butuh sumber lain.
- Deteksi protokol baru hanya sebaik daftar DefiLlama.
- Skeleton ini tidak memakai kredensial dan tidak memanggil API berbayar.
