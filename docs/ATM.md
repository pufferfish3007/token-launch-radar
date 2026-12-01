# ATM §9 — Amati, Tiru, Modifikasi

Riset kompetitif untuk entry Token Launch Radar (bounty make.fun `token-radar-01`).
Ditulis 1 Desember 2026. Semua klaim di bawah ini berasal dari halaman yang
dibaca pada tanggal tersebut lewat `browser.search` / `browser.open`; tidak ada
angka yang dikarang. Bila suatu sumber tidak bisa dibaca atau tidak memuat
informasi yang dicari, itu dicatat apa adanya.

Konteks entry ini (dari brief internal, bukan dari riset ini): radar berbasis
snapshot tersegel 758 protokol DefiLlama, 10 field per protokol, tanpa data
live. Model v4: `log10(FDV) = 3,194 + 0,498 × log10(TVL)` pada 90 comps
live-token. Skor v4: rank 2.909/23.552, judge 92,32%. Yang pernah menaikkan
judge: perbaikan model + odds. Polish dashboard saja tidak menggerakkan judge
(v3→v4 turun 0,70 poin). Target Top 10 (judge ≥96,21%).

---

## 1. Apa yang membuat radar pemenang Top 10 meyakinkan juri

### 1.1 Leaderboard make.fun — tidak bisa dibaca dari sini

Halaman `https://make.fun/bounty/token-radar-01` berhasil dibaca
(1 Des 2026, 02:00 UTC). Isinya: brief bounty, escrow USDC $1.325,
pembagian hadiah (juara 1 $1.000; 2–5 masing-masing $50; 6–10 masing-masing
$25), syarat deliverable (repo publik, `main.ts`, `vendor/makefun-board.ts`,
`dashboard/` statis tanpa network, `board.json` minimal 100 baris dengan
implied value dan farm plan, 3 screenshot, `dossier.json`, transkrip agen),
dan aturan submisi (maksimal 5 per hari, 10 total, submisi terakhir sebelum
deadline 14 Des 2026 10:00 UTC yang dihitung).

**Yang tidak ada di halaman tersebut: daftar peringkat / leaderboard entry.**
Teks yang terambil tidak memuat nama, rank, atau skor entry mana pun, dan
tidak ada tautan ke repo pemenang. Karena itu tidak ada satu pun dossier
pemenang Top 10 yang bisa diverifikasi dari leaderboard lewat riset ini.
Semua pengamatan tentang "apa yang meyakinkan juri" di bawah ini berasal dari
repo entry kompetitor yang ditemukan lewat pencarian GitHub (bagian 3) dan
dari brief bounty itu sendiri — bukan dari dossier pemenang yang terverifikasi.

### 1.2 Yang bisa disimpulkan dari brief dan dari entry kompetitor

Dari brief: juri AI membandingkan dashboard dua-dua dan entry diranking
berdasarkan seberapa sering dipilih. Deliverable yang dinilai juri adalah
dashboard + `dossier.json` (yang dibaca juri) + `board.json`. Jadi yang
meyakinkan juri adalah apa yang terlihat dan terbaca di dashboard dan
dossier, bukan kode di baliknya.

Dari repo entry kompetitor yang dibaca (bagian 3), pola yang berulang pada
entry yang paling matang secara metodologi:

- **Model dinyatakan sebagai rumus yang bisa dihitung ulang, bukan klaim.**
  Entry terkuat menuliskan rumus lengkap, konstanta hasil fit, dan jumlah
  comps di README — misalnya fynix39 menulis `log(mcap) = 6,96 + 0,52 ×
  log(TVL)` (R² 0,19, 128 comps) beserta tabel validasi. Juri bisa memeriksa
  klaim tanpa membuka kode.
- **Validasi disajikan sebagai tabel perbandingan, bukan satu angka.**
  fynix39 menampilkan LOO, random-half split, dan walk-forward berdampingan,
  plus perbandingan melawan baseline (flat per-category median) — sehingga
  keunggulan model terlihat sebagai selisih, bukan sebagai angka tunggal
  yang tidak bisa dinilai.
- **Setiap input model harus "mendapatkan tempatnya" lewat uji buta.**
  fynix39 menjalankan two-blind term test (LOO + walk-forward, dua framing)
  dan membuang growth, maturity, dan chain multiplier karena tidak lolos —
  lalu menuliskan hasil negatif itu secara terbuka di README. Kejujuran
  tentang apa yang *tidak* bekerja adalah pola yang berulang dan membuat
  klaim yang tersisa lebih dipercaya.
- **Ketidakpastian ditampilkan, bukan disembunyikan.** Interval konformal
  80% per baris dengan cakupan yang diuji secara buta (82% dari 128 comps
  held-out masuk interval, melawan target 80%), rentang rank p10–p90 dari
  bootstrap 200 kali, dan pengakuan titik lemah (Canonical Bridge: cakupan
  50% pada 8 comps). Entry yang menampilkan interval jujur terlihat lebih
  meyakinkan daripada entry yang hanya menampilkan satu angka pasti.
- **Odds launch dipisah dari nilai, dan divalidasi dengan metrik yang
  tepat.** fynix39 dan razzaaq07 memvalidasi odds dengan Brier score dan
  log loss pada tiga split (LOO, time split, 5-fold CV), bukan dengan
  akurasi mentah. Odds dinyatakan sebagai cohort rate (bagian protokol
  sejenis yang sudah punya token), bukan sebagai tanggal peluncuran.
- **Audit kelengkapan: seluruh snapshot dipertanggungjawabkan.** fynix39
  menulis `289 ranked + 416 live-token + 53 excluded = 758` dan
  mencantumkan ke-53 protokol yang tidak diranking beserta alasannya.
  razzaaq07 melakukan hal yang sama (198 ranked, 144 pre-token excluded,
  118 comps, 298 token recorded tanpa cap). Tidak ada protokol yang hilang
  tanpa jejak.
- **Farm plan diberi verdict ekonomi yang dihitung, bukan sekadar daftar
  langkah.** fynix39: setiap baris membawa verdict FARM / THIN / SKIP
  (61 / 166 / 62) yang dinetting pada P10 dari rentang nilai, plus modal
  minimum viable, break-even share, dan nilai per $1 biaya farm dan per jam
  kerja. razzaaq07: hanya 12 dari 198 baris yang lolos biaya pada skenario
  yang dinyatakan. Billsmokes: rencana 7 langkah dengan gas per chain dan
  modal per TVL. Farm plan yang jujur berkata "jangan farm ini" lebih
  meyakinkan daripada rencana yang menyarankan semua baris.
- **Dashboard membuktikan dirinya sendiri di browser.** fynix39 punya
  "integrity strip": dashboard menghitung ulang sampel implied value di
  browser dan menampilkan PASS/FAIL, memeriksa total cakupan 758 dan 40
  protokol watchlist. Billsmokes: detail view menghitung ulang implied
  value di halaman dan mencocokkannya dengan `board.json`. Pola ini membuat
  juri tidak perlu percaya begitu saja — ia bisa melihat buktinya.
- **Portfolio planner: dari ranking menjadi keputusan.** fynix39
  menambahkan planner yang, dari budget modal dan jam per minggu, memilih
  set farm yang memaksimalkan expected value per dolar biaya farm.
  Ini mengubah radar dari "daftar" menjadi "alat keputusan".

---

## 2. Repo referensi yang ditugaskan

### 2.1 RAYDENFLY/quantumterminal — dashboard terminal kripto

- Repo: `github.com/RAYDENFLY/quantumterminal` — 30 stars, 61 commits, MIT,
  Next.js 16 + React + TypeScript. Dibaca 1 Des 2026.
- **Pola yang bisa ditiru:** tema terminal ala Bloomberg (gelap,
  profesional, padat informasi); ticker berjalan (breaking news + harga)
  di bar atas; modul terpisah per fungsi (heatmap orderbook, terminal L1,
  market overview, news feed); metrik mikrostruktur ringkas (spread,
  imbalance, bias jangka pendek) yang diringkas dalam satu kalimat;
  peringatan saat feed data terputus dengan tombol retry; sumber data
  dicantumkan eksplisit per modul (CoinGecko, CoinDesk RSS, DeFiLlama,
  Binance, Alternative.me).
- **Yang tidak bisa dipakai:** hampir semua fitur bergantung pada data live
  (WebSocket orderbook, harga real-time, whale tracking, gas) — tidak ada
  di snapshot tersegel. Orderbook heatmap, CVD/delta, dan whale wall
  detection tidak bisa direplikasi dari 10 field snapshot. Yang bisa
  ditiru hanyalah *penyajiannya*: kepadatan informasi, ticker, dan
  penanda status data.

### 2.2 gauravsonii/AURA — dashboard Web3 portofolio

- Repo: `github.com/gauravsonii/AURA` — 25 stars, 9 commits, Apache-2.0.
  Dibaca 1 Des 2026.
- **Hasil: README kosong (hanya berisi satu karakter ".").** Tidak ada
  deskripsi fitur, struktur, atau pola yang bisa dibaca dari halaman repo.
  Root repo menunjukkan folder `ai/`, `contract/`, `frontend/` dan topik
  Avalanche C-Chain / DEX / dApp, tetapi tanpa README tidak ada pola yang
  terverifikasi untuk ditiru. Dicatat sebagai sumber yang tidak memberi
  apa-apa, bukan sebagai sumber pola.

### 2.3 colekennelly1/awesome-defi-trackers — daftar kurasi tracker DeFi

- Repo: `github.com/colekennelly1/awesome-defi-trackers` — 185 stars, 261
  commits, dibuat 2020. Dibaca 1 Des 2026 (baris 0–529 dari 947).
- **Pola yang bisa ditiru:** struktur per-entitas — setiap protokol mendapat
  satu seksi berisi kumpulan tautan ke sumber yang relevan (situs resmi,
  DefiLlama/DeFi Pulse, CoinGecko, Dune dashboard, Token Terminal,
  Etherscan, DappRadar, Amberdata). Ini adalah pola "entity page sebagai
  hub tautan": satu halaman per protokol yang mengumpulkan semua tempat
  untuk memverifikasi klaim tentang protokol itu. Pola ini langsung
  relevan untuk detail view entry ini: tiap protokol bisa menautkan ke
  halaman DefiLlama-nya, ke CoinGecko bila ada, dan ke sumber yang
  menjelaskan kategorinya.
- **Yang harus dihindari:** daftar ini tidak dikurasi ulang sejak lama —
  banyak tautan mengarah ke layanan yang sudah mati atau berubah
  (DeFi Pulse, defimarketcap.io, yield.fi). Pelajaran: tautan eksternal
  harus ke sumber yang masih hidup dan diverifikasi, dan jangan
  mengandalkan tautan sebagai pengganti data sendiri. Juga: daftar tanpa
  deskripsi per tautan (hanya URL mentah) sulit dipakai juri — setiap
  tautan butuh label yang menjelaskan apa yang akan ditemukan di sana.

### 2.4 TokenBrice/pharos-watch — dashboard risiko stablecoin

- Repo: `github.com/TokenBrice/pharos-watch` — 24 stars, 19.889 commits,
  MIT, Next.js + Cloudflare Workers + D1. Dibaca 1 Des 2026.
- **Pola yang bisa ditiru (paling kaya dari semua repo referensi):**
  - **Skor komposit yang dijelaskan komponennya:** DEX Liquidity Score
    menggabungkan TVL pool, volume, durabilitas, kualitas pool, dan
    diversitas pasangan; Peg Score untuk kesehatan peg. Pola: satu angka
    ringkas di permukaan, komponennya bisa dibuka di detail view.
  - **Halaman metodologi terpisah** (`/methodology`) dan halaman status
    (`/status`) — metodologi bukan sekadar paragraf di README, melainkan
    halaman produk yang bisa dibuka juri.
  - **Sinyal kesegaran dan status di permukaan publik** ("data can be
    delayed, incomplete, or degraded when upstream providers fail; public
    surfaces include freshness and status signals") — pengguna bisa menilai
    sendiri apakah snapshot cukup segar. Langsung relevan: dashboard entry
    ini harus menampilkan tanggal snapshot (14 Nov 2026) dan status
    "frozen" secara mencolok, bukan menyembunyikannya.
  - **Cakupan lifecycle:** aset aktif, pre-launch, frozen, retired, dan
    "Stablecoin Cemetery" untuk aset yang gagal. Pola: jangan hanya
    menampilkan kandidat — tampilkan juga yang sudah tidak relevan, dengan
    status yang jelas. Analoginya di entry ini: "Already launched" /
    excluded view (sudah ada) dan bisa diperkuat dengan alasan eksklusi
    per protokol.
  - **Dependency mapping dan safety report cards:** konteks risiko
    disajikan sebagai kartu per entitas, bukan sebagai teks panjang.
  - **Validasi sebelum publikasi:** structural validation sebelum cache
    dipublikasikan, circuit breaker per sumber, cross-validation harga
    DEX sebelum mempublikasikan depeg parah. Pola: pemeriksaan integritas
    sebelum angka ditampilkan — sejalan dengan "integrity strip" di
    bagian 1.2.
  - **Dokumentasi yang diverifikasi:** folder `docs/` berisi "verified
    product, architecture, methodology, and runbook docs" — dokumen yang
    diklaim terverifikasi, bukan sekadar catatan.
- **Yang tidak bisa dipakai:** semua pemantauan live (peg 15 menit,
  FreezeWatch, mint/burn flows, live reserves) butuh data live. Yang
  bisa ditiru adalah struktur penyajian: skor komposit + metodologi +
  status kesegaran + lifecycle.

### 2.5 harishkotra/riskfi — dashboard risiko DeFi + AI lokal

- Repo: `github.com/harishkotra/riskfi` — 1 star, 4 commits, dibuat
  21 Jan 2026. Dibaca 1 Des 2026.
- **Pola yang bisa ditiru:** visualisasi Risk vs. Reward (TVL/volatilitas)
  dalam chart interaktif — satu scatter yang memetakan seluruh board
  dalam dua dimensi; pemisahan "Live Market Data" (angka global: volume,
  fees, top protocols) dari analisis per protokol; disclaimer yang
  eksplisit ("educational purposes only, not financial advice").
- **Yang harus dihindari:** README hampir seluruhnya berisi screenshot
  (7 gambar) tanpa penjelasan metodologi apa pun — tidak ada rumus, tidak
  ada definisi skor risiko, tidak ada validasi. Repo ini menunjukkan
  bahwa tampilan yang bagus tanpa metodologi yang tertulis tidak memberi
  juri apa pun untuk dinilai. Juga: fitur AI (chat dengan model lokal
  Ollama) bergantung pada layanan eksternal dan tidak relevan untuk
  dashboard statis tanpa network.

### 2.6 nirholas/crypto-market-data — dashboard pasar + MCP server

- Repo: `github.com/nirholas/crypto-market-data` — 32 stars, 60 commits,
  dashboard live di Cloudflare Pages + MCP server. Dibaca 1 Des 2026.
- **Pola yang bisa ditiru:**
  - **Kesederhanaan yang disengaja:** "Cryptocurrency prices and market
    data. That's it! With a basic UI." Satu fungsi, dilakukan dengan
    baik — pelajaran melawan godaan menambah modul.
  - **Sparklines 7 hari** di samping setiap baris: tren ringkas tanpa
    grafik penuh. (Untuk entry ini, analoginya adalah menampilkan
    `change_7d` TVL sebagai sparkline/bar mini per baris — field ini
    memang ada di snapshot.)
  - **Dibangun untuk agen AI juga:** `AGENTS.md`, `llms.txt`,
    `llms-full.txt` di repo agar coding agent bisa membaca konteks repo
    langsung. Pelajaran: sertakan file konteks yang bisa dibaca mesin —
    `board.json` dan dossier yang terstruktur sudah mengarah ke sana.
  - **Sumber data dicantumkan singkat dan eksplisit** (CoinGecko,
    DeFiLlama) dengan tautan.
  - **Verifikasi deploy yang konkret:** perintah `curl -sI` untuk
    memeriksa status HTTP — pola "cara memeriksa" yang bisa ditiru
    untuk instruksi verifikasi entry.
- **Yang tidak bisa dipakai:** data live CoinGecko/DeFiLlama dan MCP
  server — entry ini statis dan tersegel.

### 2.7 cipher-rc5/UnofficialArkhamAPI — dokumentasi API Arkham

- Repo: `github.com/cipher-rc5/UnofficialArkhamAPI` — 7 stars, 3 commits,
  dibuat 2024. Dibaca 1 Des 2026.
- **Hasil: README hanya satu kalimat** ("Unofficial community composition
  of the Arkham Intelligence API; intended for users to interact/utilize
  more easily") plus file `arkham.yaml` (spesifikasi OpenAPI) dan
  `index.html`. Tidak ada penjelasan pola entity page, label, atau aliran
  dana yang bisa dibaca dari README. Yang bisa dicatat hanya polanya
  sebagai artefak: spesifikasi API yang bisa dibaca mesin (OpenAPI YAML)
  sebagai cara mendokumentasikan antarmuka — analog dengan `board.json`
  sebagai kontrak data yang bisa dibaca mesin di entry ini.

### 2.8 DOGECOIN87/arkham-intelligence-claude-skill — skill Arkham untuk Claude Code

- Repo: `github.com/DOGECOIN87/arkham-intelligence-claude-skill` — 1 star,
  5 commits, MIT. Dibaca 1 Des 2026.
- **Pola yang bisa ditiru (sebagai pola penyajian, bukan sebagai data):**
  - **Tabel contoh query per tipe pertanyaan** (Wallet Analysis, Entity
    Research, Token Holders, Whale Tracking, Market Intelligence, Smart
    Money) — masing-masing dengan satu contoh konkret. Pola: jangan
    menjelaskan kemampuan secara abstrak; tunjukkan satu contoh nyata
    per kemampuan. Analoginya di entry ini: satu contoh worked example
    per fitur model (misalnya satu baris yang dihitung langkah demi
    langkah dari TVL ke implied value).
  - **Batasan yang dinyatakan jujur di README:** rate limit per tipe
    endpoint (20 req/detik standar, 1 req/detik heavy), catatan bahwa
    endpoint swaps tergantung tier, dan disclaimer "unofficial,
    not affiliated". Pola: batasan ditulis di tempat yang sama
    mencoloknya dengan fitur.
  - **Struktur repo yang bisa dibaca dari README** (pohon direktori
    dengan komentar per file) — membantu juri memahami artefak tanpa
    membuka repo.
- **Yang tidak bisa dipakai:** seluruh isinya butuh API key Arkham dan
  data live (holder, transfer whale, smart money, aliran token antar
  entitas, 10+ chain). Tidak satu pun dari data itu ada di snapshot.
  Label Arkham (exchange, fund, market maker) dan graf aliran dana
  adalah pola yang *tidak bisa* direplikasi dari snapshot — dicatat
  sebagai batasan di bagian 5.

### 2.9 fajarekomulyawan/launchscope-token-radar — entry kompetitor bounty

- Repo: `github.com/fajarekomulyawan/launchscope-token-radar` — 1 star,
  14 commits, dibuat 18 Nov 2026, oleh @qtz. Dibaca 1 Des 2026.
- **Pola yang bisa ditiru:**
  - **README yang menyatakan model dalam lima baris:** `implied = TVL ×
    category multiple × momentum × maturity × breadth`, dengan satu
    paragraf per faktor dan aturan fallback yang eksplisit (kategori
    dengan <4 comps memakai median semua kategori). Juri bisa memahami
    model dalam 30 detik.
  - **Pernyataan "no protocol name is special-cased"** — menegaskan
    tidak ada hardcode per nama, satu kode menilai semua baris.
  - **Farm plan 5 langkah konkret** dengan biaya dan durasi, digenerate
    dari kategori, chain, dan ukuran protokol.
  - **"Already launched" view yang memisahkan comps** — token yang sudah
    beredar ditampilkan pada nilai pasarnya sendiri, "they are the
    comparables, never ranked". Pola pemisahan yang bersih antara
    kandidat dan pembanding.
  - **Badge rank/reward make.fun di README** — menautkan entry ke
    leaderboard bounty secara langsung.
- **Yang harus dihindari / kelemahan relatif:** tidak ada angka validasi
  apa pun di README (tidak ada R², tidak ada LOO, tidak ada Brier, tidak
  ada interval) — model dinyatakan tapi tidak dibuktikan. Dibandingkan
  fynix39 (bagian 3), entry ini menunjukkan bahwa rumus saja, tanpa
  bukti, adalah posisi yang lemah di hadapan juri.

---

## 3. Repo / radar baru yang ditemukan (belum diteliti sebelumnya)

Ditemukan lewat `browser.search` (query "token launch radar github",
"defi token launch tracker github", "airdrop hunter tracker dashboard
github") dan README-nya dibaca langsung pada 1 Des 2026.

### 3.1 Billsmokes/Token-radar — entry kompetitor, model radar-2

- `github.com/Billsmokes/Token-radar` — 0 stars, 5 commits, dibuat
  14 Nov 2026. README dibaca penuh.
- Board 213 baris (40 watchlist + 173 early). Model: `implied = TVL ×
  base × growth × maturity × breadth`, dengan `base` terkalibrasi
  (median mcap/TVL 0,2138 dari 128 comps; fallback 0,25 bila <10 comps)
  dan aturan eksklusi mcap negatif.
- **Pola yang bisa ditiru:**
  - Tabel funnel build (`758 → 342 no token → 40 watchlist → 213 baris`)
    dengan alasan eksklusi per kelompok (15 exchange, 9 versioned pool,
    12 wrapped/staked derivative) — audit trail yang ringkas.
  - Farm plan 7 langkah dengan gas per chain (Ethereum ~$12, Solana
    ~$0,05, L2 besar ~$1) dan modal per TVL ($50/$100/$150/$250); langkah
    ke-6 berisi peringatan keamanan ("claim only from the link it
    publishes, never pay to claim").
  - Guard di program: menolak board yang kehilangan slug watchlist,
    merusak urutan rank, atau membawa langkah farm di luar 20–600 karakter
    — validasi artefak yang bisa ditiru sebagai pemeriksaan sebelum submit.
  - File `ACCESSIBILITY.md` terpisah — perhatian pada aksesibilitas yang
    jarang ada di entry lain.
  - Dashboard menghitung ulang implied value di halaman dan
    mencocokkannya dengan `board.json` (integrity check di browser).
- **Yang harus dihindari:** tidak ada validasi model di README (tidak ada
  R², LOO, atau split) — kalibrasi dinyatakan tapi tidak diuji; aturan
  eksklusi early row yang lebih longgar dari watchlist (bridge dan liquid
  staking tetap diranking di bawah floor) adalah keputusan yang
  dipertahankan dengan argumen, tapi berisiko terlihat inkonsisten di
  hadapan juri.

### 3.2 razzaaq07/token-radar — entry kompetitor, model radar-3

- `github.com/razzaaq07/token-radar` — dibuat 25 Nov 2026. README dibaca
  lewat hasil pencarian (cuplikan panjang, terverifikasi dari halaman
  hasil search).
- Board 198 baris. Model: `implied = fitted × growth × maturity × odds`
  dengan kurva log-log yang di-fit ulang tiap run (`fitted = exp(7,9295 +
  0,4617 × ln(TVL))`, R² 0,144, n=118).
- **Pola yang bisa ditiru:**
  - **Setiap baris dicosting dengan verdict:** hanya 12 dari 198 baris
    yang lolos biaya pada skenario yang dinyatakan (airdrop pool 10%
    dari implied value, farmer aktif 25× passive). Ini pola "kejujuran
    ekonomi" yang kuat.
  - **Kejujuran interval yang diukur:** rentang P25–P75 dinyatakan
    dengan cakupannya yang terukur (51% market cap riil masuk interval
    secara LOO, 52% walk-forward) — interval yang dilaporkan bersama
    bukti seberapa sering ia benar.
  - **Dashboard menampilkan plan persis seperti `board.json`** ("never
    regenerated, so the page and the board cannot disagree") — kebalikan
    dari pola Billsmokes yang meregenerasi di halaman; keduanya sah,
    tapi konsistensi board↔dashboard adalah hal yang harus dijamin salah
    satu caranya.
  - Akuntansi penuh snapshot dalam tabel grup (40 ranked watchlist, 158
    early, 144 pre-token excluded, 118 comps, 298 token recorded tanpa
    cap = 758).
- **Yang harus dihindari:** top board-nya berbeda drastis dari entry lain
  (Polymarket International di #1 dengan $17,6M implied, sementara
  Billsmokes menaruh Steakhouse Financial di #1 dengan $520,7M) — ini
  menunjukkan betapa sensitifnya ranking terhadap pilihan model (odds
  vs. multiple). Pelajaran: bila model mengubah pemimpin board secara
  ekstrem, juri akan mempertanyakan; perubahan sebesar itu butuh
  penjelasan yang sangat eksplisit.

### 3.3 fynix39/token-radar — entry kompetitor, model radar-9 (paling matang)

- `github.com/fynix39/token-radar` — 0 stars, 18 commits, dibuat
  18 Nov 2026. README dibaca penuh.
- Board 289 baris (40 watchlist + semua pre-token lain yang bisa
  diranking). Model: kurva log-log yang di-fit tiap run
  (`log(mcap) = 6,96 + 0,52 × log(TVL)`, R² 0,19, 128 comps) + odds
  sebagai blend 50/50 antara cohort rate dan regresi logistik.
- **Pola yang bisa ditiru (terbanyak dari satu sumber):**
  - **Two-blind term test:** setiap term diuji ulang pada LOO atas 128
    comps DAN walk-forward atas 5 cutoff tanggal listing, dalam dua
    framing (buang term dari model penuh; tambah term ke model kurva
    saja), dengan margin noise 0,01 — term dipertahankan hanya bila
    keempat delta melewati margin. Hasilnya: tidak ada term tambahan
    yang lolos, jadi board memakai kurva saja. Menuliskan hasil negatif
    ini adalah bukti kejujuran metodologi.
  - **Pencarian ide yang luas dan dilaporkan:** 31 ide dalam 7 famili
    plus 13 ide di harness Python — tidak ada yang lolos kedua uji buta;
    yang terdekat (kurva kubik) dilaporkan dengan angkanya. Ini
    menunjukkan usaha yang dilakukan, bukan hanya hasil akhir.
  - **Interval konformal 80% per kategori** dari residual LOO, dengan
    cakupan buta 82% vs target 80%, plus titik lemah yang diakui
    (Canonical Bridge 50% pada 8 comps; RWA paling tajam).
  - **Odds blend yang divalidasi tiga arah:** tabel Brier + log loss
    untuk empirical table vs logistic vs blend pada LOO, time split,
    dan 5-fold CV — blend menang di ketiganya pada kedua metrik.
  - **Audit lengkap + integrity strip + portfolio planner** (lihat
    bagian 1.2).
  - **Determinisme yang ditegaskan:** program berjalan dua kali di
    grader dan harus menulis byte yang sama; seed tercantum
    (20261126); runtime ~5 detik; ukuran dashboard dan dossier
    dicantumkan.
  - **Pernyataan batasan yang tepat:** "The odds are a cohort rate —
    never a launch date: the snapshot has no launch dates, so no launch
    clock is built and none is claimed."
- **Yang harus dihindari:** dossier 1.477.111 bytes dan dashboard
  64.639 bytes — ukuran dossier yang sangat besar bisa menjadi beban
  bagi juri yang membacanya; kepadatan bukti harus diimbangi dengan
  ringkasan yang bisa dibaca cepat. Juga: README ini sangat panjang —
  kekuatan metodologinya berisiko tidak terbaca bila juri hanya
  memindai; ringkasan eksekutif di atas tetap diperlukan.

### 3.4 Gren01r/token-radar-01 — entry kompetitor, formula-driven

- `github.com/Gren01r/token-radar-01` — dibuat 23 Nov 2026. README dibaca
  lewat hasil pencarian.
- Board 194 baris; 30 protokol live-token terbesar dipisah dan ditampilkan
  pada nilai pasar. Model: TVL × multiple kategori × growth × maturity ×
  breadth; "Nothing is scored by name and nothing is hardcoded per
  protocol."
- **Pola yang bisa ditiru:** pernyataan eksplisit bahwa board "never
  claims a launch will happen — an implied value is the model's own
  arithmetic, stated in the open" — pemisahan yang bersih antara estimasi
  model dan prediksi kejadian. Dashboard statis satu halaman dengan
  detail view per protokol.
- **Yang harus dihindari:** tidak ada angka validasi di README yang
  terambil — sama seperti LaunchScope, rumus tanpa bukti.

### 3.5 FarmDash (farmdash.one) — platform intelijen airdrop & yield (bukan bounty)

- `farmdash.one` — dibaca lewat `ai.txt`-nya dari hasil pencarian.
  Bukan repo GitHub dan bukan entry bounty; platform hosted untuk
  "Preflight for Autonomous Capital".
- **Pola yang bisa ditiru:**
  - **Loop empat tahap yang diberi nama:** Discover → Evaluate →
    Control → Verify. Pola: alur kerja pengguna yang diberi nama dan
    dijelaskan, sehingga pembaca langsung paham cara memakai alat ini.
    Analoginya di entry ini: alur "Rank → Validate → Farm → Verify"
    yang bisa dijadikan struktur dashboard.
  - **Trail Intelligence / Trail Heat:** penemuan airdrop dan points
    yang dinormalisasi, dengan "Pioneer Pace" — pola pemberian nama
    pada skor agar mudah dirujuk.
  - **Pemeriksaan Sybil dan risiko kontrak sebagai fitur eksplisit**
    (wallet & Sybil risk audits) — mengingatkan bahwa farm plan yang
    baik harus membahas risiko Sybil, bukan hanya langkah.
  - **Batasan yang dinyatakan di depan:** "Trail Heat is a research
    heuristic, not investment advice and not a guaranteed airdrop
    forecast"; "Tracking uses public wallet data, protocol APIs, and
    marked fallbacks" — fallback yang ditandai, bukan disembunyikan.
- **Yang tidak bisa dipakai / harus dihindari:** seluruh produk ini
  bergantung pada data live, API, simulasi transaksi (Alchemy), dan
  otorisasi EIP-712 — tidak ada yang bisa direplikasi dari snapshot
  tersegel. Juga pola "otomatisasi eksekusi" (delegasi transaksi) adalah
  hal yang tidak boleh ditiru oleh radar riset: entry ini memberi
  rencana, bukan mengeksekusi.

### 3.6 Catatan: Lootbot-Premium (pola yang harus dihindari)

- Ditemukan lewat pencarian yang sama: bot Telegram untuk "one-click
  airdrop farming" multi-chain dengan manajemen hingga 50 wallet,
  rotasi wallet, dan penjadwalan tugas otomatis.
- **Pola yang harus dihindari:** otomatisasi farming multi-wallet adalah
  perilaku Sybil — bertentangan dengan farm plan yang jujur (satu wallet
  segar, log transaksi, klaim hanya dari tautan resmi protokol). Radar
  ini tidak boleh menyarankan rotasi wallet atau otomatisasi interaksi.
  Dicatat di sini agar pola ini tidak terserap tanpa sadar dari riset
  "airdrop farming".

---

## 4. Sintesis — pelajaran konkret untuk entry snapshot-only ini

### Pelajaran 1 — Model harus ditampilkan sebagai rumus + bukti, bukan klaim
Sumber: fynix39/token-radar, razzaaq07/token-radar, Billsmokes/Token-radar,
LaunchScope.
Entry terkuat menuliskan rumus lengkap dengan konstanta hasil fit dan jumlah
comps di tempat yang bisa dibaca juri (README/dashboard), lalu menampilkan
tabel validasi (LOO, split, walk-forward) melawan baseline. Rumus tanpa bukti
(LaunchScope, Gren01r) terlihat lebih lemah. Untuk entry ini: tampilkan
`log10(FDV) = 3,194 + 0,498 × log10(TVL)` (90 comps) beserta validasinya
(5-fold, LOO, time-split, Brier odds) di dashboard dan dossier — bukan
hanya di dokumen internal.

### Pelajaran 2 — Setiap input model harus lolos uji buta, dan hasil negatif harus ditulis
Sumber: fynix39/token-radar (two-blind term test, 31 + 13 ide yang gagal).
Juri lebih percaya pada model yang menunjukkan apa yang sudah dicoba dan
dibuang daripada model yang hanya menampilkan yang berhasil. Bila suatu
kandidat perbaikan (misalnya efek kategori, growth, atau chain) tidak lolos
LOO + walk-forward, tuliskan hasil negatif itu dengan angkanya di dashboard
— itu bukti, bukan kelemahan.

### Pelajaran 3 — Tampilkan ketidakpastian sebagai interval yang teruji, dan akui titik lemahnya
Sumber: fynix39/token-radar (interval konformal 80%, cakupan buta 82%,
Canonical Bridge 50% pada 8 comps), razzaaq07/token-radar (P25–P75 dengan
cakupan LOO 51% / walk-forward 52%).
Satu angka pasti tanpa interval terlihat seperti klaim yang berlebihan.
Interval harus disertai bukti seberapa sering ia benar, termasuk kategori
di mana ia gagal. Untuk entry ini: interval odds dan nilai yang sudah ada
harus ditampilkan bersama cakupannya, dan kategori dengan cakupan terburuk
harus disebutkan.

### Pelajaran 4 — Pisahkan odds dari nilai, validasi odds dengan Brier dan log loss
Sumber: fynix39/token-radar (blend cohort + logistik, tiga split, dua
metrik), razzaaq07/token-radar (odds × fitted).
Odds adalah cohort rate — bagian protokol sejenis yang sudah punya token —
bukan tanggal peluncuran. Validasi yang tepat adalah Brier score dan log
loss pada split out-of-sample, bukan akurasi. Untuk entry ini: pertahankan
pemisahan implied value vs. expected value (implied × odds) dan tampilkan
tabel Brier/log loss odds di dashboard.

### Pelajaran 5 — Pertanggungjawabkan seluruh snapshot: audit kelengkapan
Sumber: fynix39/token-radar (289 + 416 + 53 = 758, ke-53 excluded
dicantumkan dengan alasan), razzaaq07/token-radar (tabel grup lengkap),
Billsmokes/Token-radar (tabel funnel + alasan eksklusi).
Tidak ada protokol yang boleh hilang tanpa jejak. Dashboard harus punya
bagian audit yang mencantumkan setiap protokol yang tidak diranking beserta
alasannya, dan totalnya harus berjumlah 758. Ini juga melindungi entry dari
tuduhan cherry-picking.

### Pelajaran 6 — Entity page = hub verifikasi, bukan sekadar kartu data
Sumber: colekennelly1/awesome-defi-trackers (seksi per protokol berisi
tautan ke DefiLlama, CoinGecko, Dune, Token Terminal), TokenBrice/
pharos-watch (safety report cards, dependency mapping, halaman metodologi
dan status terpisah).
Detail view per protokol harus mengumpulkan semua cara untuk memverifikasi
klaim tentang protokol itu: tautan ke halaman DefiLlama-nya, comps
terdekat (kin + size neighbours, seperti fynix39), breakdown faktor nilai,
dan status kesegaran data. Label dan skor komposit (ala Pharos) ditampilkan
dengan komponennya yang bisa dibuka — satu angka di permukaan, buktinya
satu klik di bawahnya.

### Pelajaran 7 — Farm plan harus diberi verdict ekonomi yang jujur, termasuk "jangan farm"
Sumber: fynix39/token-radar (FARM/THIN/SKIP 61/166/62, dinetting pada P10,
modal minimum viable, break-even share), razzaaq07/token-radar (hanya 12
dari 198 lolos biaya), Billsmokes/Token-radar (gas per chain, peringatan
klaim palsu), FarmDash (risiko Sybil sebagai fitur).
Farm plan yang menyarankan semua baris tidak bisa dipercaya. Setiap baris
harus membawa verdict yang dihitung dari biayanya sendiri, dengan skenario
yang dinyatakan secara eksplisit (misalnya airdrop pool sebagai % implied
value). Peringatan keamanan (klaim hanya dari tautan resmi, jangan bayar
untuk klaim) adalah bagian dari plan, bukan catatan kaki. Dan: jangan
pernah menyarankan rotasi multi-wallet atau otomatisasi (pola Lootbot) —
itu perilaku Sybil.

### Pelajaran 8 — Dashboard harus bisa membuktikan dirinya sendiri di browser
Sumber: fynix39/token-radar (integrity strip: hitung ulang di browser,
PASS/FAIL, cek total 758 dan 40 watchlist), Billsmokes/Token-radar
(detail view menghitung ulang implied value dan mencocokkan dengan
`board.json`), nirholas/crypto-market-data (perintah verifikasi konkret),
TokenBrice/pharos-watch (sinyal kesegaran/status di permukaan publik).
Juri tidak perlu percaya begitu saja bila dashboard menampilkan hasil
pemeriksaan dirinya sendiri: angka yang dihitung ulang, total yang
dijumlahkan, dan tanggal snapshot (14 Nov 2026, frozen) yang ditampilkan
secara mencolok. Untuk entry ini: pertahankan dan tonjolkan pemeriksaan
integritas di dashboard, dan tampilkan status "snapshot tersegel, tidak
ada data live" sebagai fakta, bukan sebagai kekurangan yang disembunyikan.

---

## 5. Batasan jujur — pola yang TIDAK bisa dipakai di entry ini

Snapshot tersegel berisi 758 protokol dengan 10 field per protokol dan
tidak ada data live. Pola-pola berikut ditemukan dalam riset ini tetapi
**tidak bisa** direplikasi di entry ini, dan dicatat sebagai batasan —
bukan sebagai rencana:

- **Aliran dana dan graf antar entitas** (Arkham: transfer whale, top
  holders, smart money, counterparties; DOGECOIN87 skill; cipher-rc5
  API): butuh data transfer dan holder on-chain live. Tidak ada di
  snapshot. Label Arkham (exchange, fund, market maker) tidak bisa
  dibuat dari 10 field.
- **Whale tracking / wallet analysis** (Quantum Terminal, Arkham skill):
  butuh alamat wallet dan saldo live. Tidak ada di snapshot.
- **Orderbook, harga live, dan mikrostruktur pasar** (Quantum Terminal:
  heatmap, CVD, spread/imbalance): butuh feed exchange live.
- **Pemantauan live** (Pharos: peg 15 menit, FreezeWatch, mint/burn,
  live reserves; RiskFi: de-peg alerts): butuh polling berkelanjutan.
- **Sentimen sosial / berita** (Quantum Terminal: news ticker, Fear &
  Greed): tidak ada di snapshot.
- **Data holder dan distribusi token** (Arkham skill: "top 10 holders"):
  tidak ada di snapshot; protokol pre-token bahkan belum punya token.
- **Otomatisasi eksekusi dan simulasi transaksi** (FarmDash: Alchemy
  simulation, EIP-712; Lootbot: multi-wallet automation): di luar
  lingkup radar riset dan, untuk multi-wallet, bertentangan dengan
  farm plan yang jujur.
- **Tanggal peluncuran / launch clock:** snapshot tidak memuat tanggal
  peluncuran token, sehingga tidak ada jam peluncuran yang bisa dibangun
  atau diklaim (sejalan dengan pernyataan fynix39). Odds tetap cohort
  rate, bukan prediksi waktu.

Yang *bisa* ditiru dari repo-repo di atas hanyalah pola penyajiannya:
skor komposit dengan komponen yang bisa dibuka, halaman metodologi dan
status yang terpisah, sinyal kesegaran data, audit kelengkapan, interval
yang teruji, dan verdict ekonomi yang jujur — semuanya bisa dihitung dari
10 field snapshot.

---

## 6. Sumber yang dibaca

- `https://make.fun/bounty/token-radar-01` — halaman bounty (brief,
  hadiah, deliverable). Leaderboard entry tidak termuat di teks yang
  terambil.
- `https://github.com/RAYDENFLY/quantumterminal`
- `https://github.com/gauravsonii/AURA` — README kosong, tidak memberi pola.
- `https://github.com/colekennelly1/awesome-defi-trackers`
- `https://github.com/TokenBrice/pharos-watch`
- `https://github.com/harishkotra/riskfi`
- `https://github.com/nirholas/crypto-market-data`
- `https://github.com/cipher-rc5/UnofficialArkhamAPI` — README satu kalimat.
- `https://github.com/DOGECOIN87/arkham-intelligence-claude-skill`
- `https://github.com/fajarekomulyawan/launchscope-token-radar`
- `https://github.com/Billsmokes/Token-radar`
- `https://github.com/razzaaq07/token-radar` — dibaca lewat cuplikan hasil
  pencarian (README lengkap tidak dibuka sebagai halaman).
- `https://github.com/fynix39/token-radar`
- `https://github.com/Gren01r/token-radar-01` — dibaca lewat cuplikan hasil
  pencarian.
- `https://www.farmdash.one/ai.txt` — dibaca lewat cuplikan hasil pencarian.
- Pencarian: "token launch radar github", "defi token launch tracker
  github", "token launch radar github defi protocol no token tracker",
  "\"token launch\" radar github airdrop farming tracker dashboard",
  "github airdrop hunter tracker dashboard defi protocol points farming"
  (1 Des 2026).

## 7. Yang tidak bisa diverifikasi

- **Dossier dan identitas entry Top 10:** leaderboard make.fun tidak
  memuat peringkat entry dalam teks yang bisa dibaca lewat
  `browser.open`, sehingga tidak ada repo pemenang yang bisa
  diidentifikasi dan dibaca dari leaderboard. Semua pengamatan bagian 1
  berasal dari entry kompetitor yang ditemukan lewat pencarian GitHub,
  bukan dari pemenang terverifikasi.
- **Rank/score kompetitor saat ini:** badge rank di README entry (misalnya
  LaunchScope, fynix39) adalah gambar yang tidak terbaca sebagai teks;
  tidak ada angka rank kompetitor yang bisa dikutip dari riset ini.
- **AURA dan UnofficialArkhamAPI:** README masing-masing praktis kosong
  (satu karakter "." dan satu kalimat), sehingga tidak ada pola yang bisa
  diambil dari keduanya.
- **razzaaq07, Gren01r, FarmDash:** dibaca lewat cuplikan hasil pencarian,
  bukan halaman penuh — detail di luar cuplikan tidak terverifikasi.
