# Kenapa comps muda sulit dinilai? — Riset diagnostik (1 Des 2026)

> Riset, BUKAN kandidat ship. Model yang di-ship tidak berubah. Semua angka di
> bawah dihitung dari 10 field snapshot tersegel (`as_of 2026-11-14`, 90 comps)
> dengan model yang di-ship (`log10(FDV) = 3,194 + 0,498 × log10(TVL)` + growth +
> seasoning). Reproduksi: `node scripts/young-comps-diagnosis.ts --input <snapshot.json>`.
>
> Koreksi pertama terhadap framing v6: **"comps muda sulit dinilai" itu tidak
> tepat.** Yang sulit adalah dua subkelompok spesifik — comps **<1 tahun** (n=10)
> dan comps **tanpa tanggal listing** (n=22). Comps 1–2 tahun justru termasuk
> yang paling mudah difit. Detailnya di bawah.

## Ringkasan eksekutif

| Hipotesis | Verdict | Satu baris bukti |
|---|---|---|
| H1 — TVL muda bergerak liar | **GUGUR** | TVL muda justru LEBIH tenang: \|change_7d\| median 6,1% vs 10,5% (tua); semua korelasi residual ≈ 0 |
| H2 — FDV muda digerakkan hype (bias + sebaran) | **DIDUKUNG SEBAGIAN** | Bias sistematis +0,34 log (×2,18, t=2,52) — token muda diperdagangkan DI ATAS nilai TVL-implisit; sebaran meledak hanya di <1y (SD rasio 1,14 vs 0,75) |
| H3 — Heteroskedastisitas | **CAMPURAN** | Varians meledak di <1y (SD residu 0,94) dan unknown (0,89); 1–2y punya SD TERENDAH (0,53). Bukan fenomena "muda" secara umum |
| H4 — Campuran kategori/chain | **GUGUR** | RWA muda justru bagus; reweighting kategori tidak stabil (cakupan 37%); term chain×muda KALAH telak di gate |
| H5 — Umur tak diketahui mengotori analisis | **DIDUKUNG** | Unknown adalah kelompok TERBURUK (fold median ×5,11, mean \|err\| 0,75) dan BERBEDA dari muda maupun tua; memasukkannya ke "tua" menghapus gap muda-vs-tua |
| H6 — Outlier & leverage | **DIDUKUNG KUAT** | 3 comps muda memegang 55% jumlah kuadrat residu muda; buang top-1 (bitway-earn, ×164) saja sudah menutup gap mean |
| H7 — Ada fitur yang menjelaskan residu? | **TIDAK ADA** | Satu-satunya screen adalah artefak mekanis (log mcap) dan chain×muda (gagal gate). 28 kandidat kalah vs 0 menang |

## 0. Gap yang sebenarnya (diukur ulang, out-of-sample 5-fold)

| Band umur | n | Fold median miss | Fold mean \|err\| (log) | Within-3x | Resid SD (in-sample) |
|---|---|---|---|---|---|
| <1y | 10 | **×7,05** | 0,788 | 40% | **0,944** |
| 1–2y | 17 | ×2,29 | 0,479 | 71% | 0,534 |
| 2–3y | 12 | ×2,01 | 0,596 | 58% | 0,719 |
| 3y+ | 29 | ×2,92 | 0,498 | 52% | 0,596 |
| unknown | 22 | ×5,11 | **0,754** | 41% | 0,886 |
| muda (<2y) | 27 | ×2,32 | 0,594 | — | 0,699 |
| tua (umur diketahui) | 41 | ×2,83 | 0,527 | — | 0,658 |

Dua hal yang membalik framing v6:

1. **Median fold muda LEBIH BAIK dari tua** (×2,32 vs ×2,83). Gap mean muda-vs-tua
   hanya +0,067 log — kecil, dan §6 menunjukkan gap itu sepenuhnya didorong outlier.
2. **Yang memburuk di time-split adalah test-set yang berisi <1y**, bukan "muda"
   secara umum: median miss ×2,23 (test 2024-01, umur rata-rata ~2 th) → ×6,80
   (test 2025-10, semua <1,1 th). Comps 1–2y (fold median ×2,29, SD 0,534)
   adalah kelompok yang paling mudah difit kedua setelah RWA.

## H1. TVL tidak stabil? — GUGUR

TVL comps muda justru lebih tenang daripada tua:

| Band | change_7d median | IQR | SD | \|chg\| median | % \|chg\|>20% |
|---|---|---|---|---|---|
| muda (<2y) | −6,1% | [−10,6, −0,5] | 8,7 | 6,1% | 4% |
| tua (diketahui) | −10,5% | [−13,8, −4,1] | 7,6 | 10,5% | 7% |
| unknown | −9,1% | [−11,2, −6,3] | 4,7 | 8,7% | 0% |
| <1y | −9,8% | [−14,4, −0,6] | 12,4 | 8,8% | 10% |

Korelasi residu dengan `change_7d` praktis nol di semua kelompok (|rho| ≤ 0,12):
residu vs change_7d rho=0,014 (semua), −0,074 (muda), −0,055 (<1y); |residu| vs
|change_7d| rho=−0,121 (semua), 0,116 (muda), −0,042 (<1y). Satu pola yang
kelihatan — tersil |change_7d| muda punya median |r| 0,32 / 0,30 / **0,75** —
tidak selamat sebagai model: term |change_7d| dan |change_7d|×muda diuji sebagai
sensitivitas post-hoc dan KALAH (fold ×3,12 / ×2,98 vs baseline ×2,92;
time-2024 ×2,50 / ×2,48 vs ×2,23). Satu-satunya pengecualian: |chg|×muda
memenangi median time-split 2025-10 (×5,49 vs ×6,80) sambil kalah fold DAN
time-2024 — pola artefak median yang sama seperti yang ditolak di v6, pada
median 10 comps. **Tidak ada sinyal TVL di sini.** (Catatan: growth term di
model yang di-ship sudah memakai `change_7d`, jadi korelasi residu ≈ 0 adalah
yang diharapkan bila bentuk growth sudah benar.)

Keingintahuan yang dicatat tapi bukan temuan: pada comps unknown, |r| vs
|change_7d| berkorelasi NEGATIF (rho=−0,557, t=−3,27, n=22) — arah yang
berlawanan dengan intuisi. Dengan 13 pasangan korelasi yang dipindai, satu
|t|>3 bisa muncul karena kebetulan; tidak ada teori yang mendukungnya, jadi
ini dicatat sebagai artefak yang mungkin, bukan sinyal.

## H2. FDV digerakkan hype? — DIDUKUNG SEBAGIAN (efek nyata utama)

r > 0 berarti token diperdagangkan DI ATAS nilai TVL-implisit (model
under-prediksi). Ada bias sistematis positif pada comps muda:

| Band | Mean residu bertanda (log) | Bias (×) | SE | t | Median bertanda | % r>+0,5 | % r<−0,5 |
|---|---|---|---|---|---|---|---|
| <1y | +0,431 | ×2,70 | 0,298 | 1,45 | +0,177 | 40% | 20% |
| 1–2y | +0,285 | ×1,93 | 0,130 | 2,20 | +0,275 | 24% | 6% |
| 2–3y | −0,299 | ×0,50 | 0,208 | −1,44 | −0,176 | 8% | 33% |
| 3y+ | +0,145 | ×1,40 | 0,111 | 1,31 | +0,044 | 31% | 7% |
| unknown | −0,166 | ×0,68 | 0,189 | −0,88 | −0,249 | 32% | 36% |
| **muda (<2y)** | **+0,339** | **×2,18** | 0,135 | **2,52** | +0,252 | 30% | 11% |
| tua (diketahui) | +0,015 | ×1,03 | 0,103 | 0,14 | +0,039 | 24% | 15% |

Selisih level muda−tua adalah **+0,324 log** (two-sample t≈1,9 — sama dengan
t=1,85 dari uji Chow v6). Jadi token muda secara sistematis diperdagangkan
~2,2× di atas nilai yang disiratkan TVL-nya. Tapi pola per band TIDAK monoton:
<1y +0,43, 1–2y +0,29, lalu 2–3y **−0,30** (t=−1,44, n=12), lalu 3y+ +0,15.
"Premi muda yang meluruh dengan umur" tidak cocok dengan data — ada penurunan
di 2–3y yang tidak signifikan secara statistik tapi cukup besar untuk
meragukan cerita peluruhan yang rapi.

Sebaran rasio mcap/TVL (log10) juga mendukung: SD <1y **1,136** (rasio varians
2,31 vs tua-diketahui), muda keseluruhan 0,853 vs tua 0,747 (rasio 1,30).
Ledakan sebaran adalah fenomena **<1y**, bukan "muda" secara umum.

**Kenapa bias ini tidak bisa di-ship** (dan kenapa ini bukan bug): seasoning
linear di model yang di-ship hanya merentang 0,097 unit log total (faktor
0,80–1,00) dan arahnya MENURUNKAN prediksi untuk comps muda — berlawanan
dengan residu positif. Seasoning itu dibenarkan oleh logika pra-token (muda =
belum matang = nilai ekspektasi lebih rendah), bukan oleh harga comps; kedua
hal itu bukan kuantitas yang sama. Menghapus seasoning hanya menggeser prediksi
muda naik ~0,05–0,10 log — jauh dari +0,34 yang dibutuhkan — dan varian
seasoning (hazard) sudah kalah di v3, sementara intercept rezim muda sudah
kalah di v5/v6. Intinya: premi level +0,32 itu nyata, tapi kecil dibanding
noise (SD residu 0,70; rasio sinyal-terhadap-noise ~0,5) dan diestimasi dari
n≤27 — itulah kenapa koreksinya tidak pernah menang out-of-sample.

## H3. Heteroskedastisitas — CAMPURAN

Varians residu meledak di <1y (SD 0,944) dan unknown (0,886), tapi 1–2y punya
SD TERENDAH dari semua band (0,534). Tidak ada gradien umur pada |r|
(rho=−0,036, n=68). Berdasarkan TVL: tersil TVL rendah/tengah punya SD lebih
tinggi (0,83 / 0,81) daripada tersil tinggi (0,60), tapi sel umur×TVL
menunjukkan pola itu didorong comps TUA (tua×TVL-rendah SD 0,775 vs muda×
TVL-rendah 0,393). Korelasi |r| vs logTVL lemah (rho=−0,176). Kesimpulan:
heteroskedastisitas itu nyata tapi terlokalisasi di <1y + unknown — bukan
sifat umum comps muda, dan bukan sesuatu yang bisa diperbaiki dengan satu
term varians, karena varians itu sendiri tidak berkorelasi dengan field apa
pun yang tersedia (§7).

## H4. Campuran kategori/chain — GUGUR

Comps muda terkonsentrasi di Basis Trading (7 — SEMUANYA muda, tidak ada
pembanding tua), RWA (6), Lending (3). Tapi:

- **RWA muda justru bagus**: median |r| 0,268 (n=6) vs RWA tua 0,215 (n=3).
- **Basis Trading** punya mean residu +0,548 (SE 0,306, t≈1,8 — tidak
  signifikan); premi muda sebagian tinggal di sini, tapi n=7.
- **Lending muda** median |r| 1,051 (n=3) vs Lending tua 0,253 (n=8) — mencolok
  tapi n=3; dua dari tiga itu adalah outlier §6 (flying-tulip-lend, cap).
- Standardisasi (young median |r| dibobot ulang ke campuran kategori tua)
  TIDAK STABIL: hanya 37% bobot tua tercakup kategori dengan ≥2 comps muda,
  dan hasilnya (0,661 vs 0,314 tanpa bobot) didominasi 3 comps Lending muda.
  Ini bukan bukti untuk atau melawan mix — analisisnya kekurangan daya.
- Chain: muda median 1 chain vs tua 2 chain; median |r| 1 chain 0,590 vs 4+
  chain 0,417 (semua comps); di dalam muda: 1 chain 0,598 (n=16) vs 4+ chain
  0,248 (n=8). Ada gradien, tapi term chain×muda (dua bentuk) KALAH TELAK di
  gate (fold ×3,11 / ×3,15; time-2024 ×2,48; time-2025-10 ×8,91 / ×7,81).

## H5. Umur tak diketahui — DIDUKUNG (kontaminan, dan kelompok terburuk)

22 comps tanpa `listed_at` bukan "tua" — mereka populasi yang berbeda dan
paling sulit:

| | Unknown (n=22) | Muda (n=27) | Tua diketahui (n=41) |
|---|---|---|---|
| Fold median miss | **×5,11** | ×2,32 | ×2,83 |
| Fold mean \|err\| | **0,754** | 0,594 | 0,527 |
| Resid SD | 0,886 | 0,699 | 0,658 |
| Mean residu bertanda | −0,166 | +0,339 | +0,015 |
| Median log-ratio mcap/TVL | −0,99 (terendah) | −0,39 | −0,65 |
| Median chain | 4 (terbanyak) | 1 | 2 |
| \|change_7d\| median | 8,7% | 6,1% | 10,5% |
| Median logTVL | 7,17 | 7,63 | 7,32 |

Bias mereka NEGATIF (diperdagangkan DI BAWAH nilai TVL-implisit) — kebalikan
dari muda. Dugaan: listing lama/tidak jelas di CoinGecko, multi-chain,
rasio mcap/TVL rendah. Yang terpenting, mereka **mengotori perbandingan
umur**: gap mean fold muda-vs-tua adalah +0,067 log bila "tua" hanya yang
umurnya diketahui, tapi **−0,013 (hilang)** bila unknown digabung ke "tua"
— seperti yang dilakukan analisis v5/v6 secara default. Setiap perbandingan
umur harus memisahkan unknown. Model yang di-ship memperlakukan unknown
sebagai rezim tua (seasoning 0,9); data tidak mendukung perlakuan itu sebagai
"mirip tua" — unknown lebih buruk dari keduanya.

## H6. Outlier & leverage — DIDUKUNG KUAT (mekanisme gap mean)

Tiga comps muda memegang **55%** jumlah kuadrat residu muda (top-1: 31%,
top-5: 70%; bandingkan top-3 tua-diketahui: 37%). Membuang mereka:

| | Median \|r\| muda | SD residu muda | Fold mean \|err\| muda |
|---|---|---|---|
| Semua (n=27) | 0,314 | 0,699 | 0,594 |
| Tanpa top-1 (n=26) | 0,307 | 0,602 | **0,529** (≈ tua 0,527) |
| Tanpa top-3 (n=24) | 0,298 | 0,528 | **0,459** (< tua 0,527) |
| Tanpa top-5 (n=22) | 0,288 | 0,466 | 0,402 |

**Gap mean muda-vs-tua ditutup oleh SATU comps.** Delapan residu muda
terbesar (semua kecuali satu positif — token diperdagangkan jauh DI ATAS
nilai TVL-implisit):

| slug | umur | kategori | chain | chg | logTVL | r | miss |
|---|---|---|---|---|---|---|---|
| bitway-earn | 0,68 th | Basis Trading | 1 | −0% | 7,52 | +2,215 | ×164 |
| anvil | 1,62 th | Collateral Management | 1 | −9% | 7,12 | +1,545 | ×35 |
| zama | 0,53 th | Privacy | 1 | −17% | 7,96 | +1,167 | ×15 |
| flying-tulip-lend | 0,80 th | Lending | 3 | −10% | 7,00 | +1,144 | ×14 |
| chutes | 0,78 th | Decentralized AI | 1 | −10% | 7,61 | +1,056 | ×11 |
| cap | 1,25 th | Lending | 1 | −12% | 8,20 | +1,051 | ×11 |
| falcon-finance | 1,12 th | Basis Trading | 1 | −6% | 9,19 | +0,815 | ×6,5 |
| grove-finance | 0,64 th | Onchain Capital Allocator | 5 | −1% | 9,04 | −0,810 | ×6,5 |

Tujuh dari delapan adalah residu positif ekstrem — listing hype dengan
FDV 6–164× nilai TVL-implisit. Tidak ada efek leverage (|r| vs jarak logTVL
dari mean: rho=0,011); rentang logTVL muda sama dengan tua (6,70–9,19 vs
6,71–9,69); hanya 3 muda di desil TVL terbawah. Catatan: `xsy`, pembunuh
kemenangan fold rezim di v6, di sini biasa saja (r=+0,432, foldErr 0,472).

## H7. Apakah ada fitur yang menjelaskan residu? — TIDAK ADA

Screening (aturan a priori: |Spearman rho| ≥ 0,25 pada residu bertanda):

| Fitur | Pearson r | Spearman rho | n |
|---|---|---|---|
| log mcap | 0,905 | 0,858 | 90 |
| chain count (muda saja) | −0,149 | **−0,316** | 27 |
| logTVL (muda saja) | −0,188 | −0,239 | 27 |
| change_7d | 0,011 | 0,014 | 90 |
| \|change_7d\| | −0,015 | −0,020 | 90 |
| \|change_7d\| vs \|r\| | −0,114 | −0,121 | 90 |
| logTVL | 0,008 | −0,001 | 90 |
| chain count | −0,074 | −0,163 | 90 |
| umur (diketahui saja) | −0,095 | −0,106 | 68 |
| umur vs \|r\| | −0,106 | −0,036 | 68 |

Dua catatan tentang yang lolos screen:

- **log mcap (rho=0,858) adalah artefak mekanis**, bukan sinyal: residu
  didefinisikan sebagai `y − prediksi` dengan `y = log mcap`, jadi residu
  berkorelasi dengan hasilnya sendiri menurut konstruksi. Memakainya sebagai
  fitur adalah kebocoran (leakage) — memakai hal yang diprediksi untuk
  memprediksinya. Dikecualikan; tidak diuji.
- **chain count (muda saja, rho=−0,316)** adalah satu-satunya sinyal yang
  sah — dan bentuk interaksinya (chain×muda, dua bentuk) KALAH TELAK di
  gate: fold ×3,11 / ×3,15 (baseline ×2,92), time-2024 ×2,48 (baseline
  ×2,23), time-2025-10 ×8,91 / ×7,81 (baseline ×6,80). Term chain global
  tidak diuji ulang: v4 sudah menguji kedua bentuk HHI dan keduanya kalah.

Mean residu kategori (n≥5) juga tidak signifikan: Basis Trading +0,548
(SE 0,306), Lending −0,342 (SE 0,235), RWA +0,151 (SE 0,088), Dexs +0,136
(SE 0,250), Yield +0,003 (SE 0,219) — tidak ada yang melewati |t|>2.

**Papan skor kandidat model: 28 kalah vs 0 menang** (26 dari v3–v6 + 2
chain×muda di sini). Dua cek sensitivitas post-hoc |change_7d| juga kalah
dan dihitung terpisah, bukan sebagai kandidat.

## Kuantifikasi: apa yang menjelaskan gap muda-vs-tua?

Gap yang dijelaskan ada dua, dan keduanya kecil kecuali di <1y:

1. **Gap fold (muda vs tua-diketahui): mean +0,067 log; median −0,087 log
   (median muda LEBIH RENDAH).** Gap mean ini 100% dijelaskan outlier:
   buang top-1 menutupnya, buang top-3 membalikkannya. Volatilitas TVL
   menjelaskan ~1% varians |residu| muda (R²=0,011). Campuran kategori:
   tidak dapat diukur secara andal (cakupan reweighting 37%). Level TVL:
   tidak — muda justru punya TVL median LEBIH BESAR (logTVL 7,63 vs 7,32)
   dan di sel TVL yang cocok muda sama baik atau lebih baik, kecuali
   tersil tengah tempat 3 outlier yang sama duduk.
2. **Gap time-split (×2,23 → ×6,80): didorong <1y + unknown.** Di <1y,
   level (+0,43) DAN sebaran (SD 0,94) meledak bersamaan; di unknown,
   sebaran (SD 0,89, fold ×5,11) mendominasi dengan bias berlawanan arah.
   Tidak ada term tunggal yang bisa memperbaiki keduanya sekaligus, karena
   keduanya adalah varians, bukan bias yang bisa digeser — dan varians itu
   tidak berkorelasi dengan field apa pun yang tersedia.

Ringkasan kontribusi (perkiraan jujur, bukan penjumlahan yang rapi —
faktor-faktor ini tumpang tindih):

| Faktor | Bagian dari gap yang dijelaskan |
|---|---|
| Outlier hype (3–7 comps muda, r +0,8 s.d. +2,2) | ~100% gap MEAN fold muda-vs-tua; ~0% gap median (tidak ada gap median) |
| Premi level muda (+0,32 log) | Nyata tapi tak bisa di-ship: sinyal/noise ~0,5, n≤27; koreksinya kalah di v5/v6 |
| Ledakan varians <1y (SD 0,94) | Sebagian besar gap time-split 2025-10; tidak ada fitur yang memprediksi varians ini |
| Unknown sebagai kelompok terburuk | Menghapus gap fold bila digabung ke "tua"; kelompok tersendiri, bukan "tua" |
| Volatilitas TVL (change_7d) | ~1% — tidak ada |
| Campuran kategori/chain | Tidak terukur / kalah di gate — tidak ada |
| Level TVL | Tidak ada — muda punya TVL lebih besar |

## Rekomendasi jujur

**Tidak ada jalan model yang layak untuk v7 dari 10 field ini.** Tiga
kendala mengikat:

1. Premi muda itu nyata (+0,32 log) tapi kecil dibanding noise (SD 0,70)
   dan diestimasi dari n≤27 — setiap koreksi yang dicoba (rezim, seasoning,
   offset kategori) kalah out-of-sample.
2. Miss ekstrem adalah 3–7 listing hype individual, bukan pola yang bisa
   dipelajari — term apa pun yang menyesuaikan diri dengan mereka adalah
   overfitting menurut definisi.
3. Data yang bisa memperbaiki ini — riwayat listing, float/suplai beredar,
   konsentrasi holder, aksi harga awal — **tidak ada di 10 field snapshot**.
   <1y (n=10) dan unknown (n=22) tidak punya cukup pengamatan untuk
   mengestimasi apa pun yang andal tentang mereka dari dalam snapshot.

Satu-satunya arah non-model yang jujur: menampilkan ketidakpastian, bukan
berpura-pura menghilangkannya — mis. interval prediksi yang dikalibrasi
(conformal dari residu fold) yang melebar untuk <1y dan unknown, sehingga
seorang hunter melihat "kisaran nilai" bukan satu angka palsu-presisi. Itu
keputusan produk untuk user, bukan tuas judge: modelnya tidak berubah, dan
pengalaman v5 menunjukkan polish seperti itu tidak menggerakkan judge.

**Rekomendasi: berhenti menggali model. Tetap di v4 sebagai entry yang
dihitung.** Sisa 6 slot submit dan waktu sampai 14 Des 2026 lebih baik tidak
dihabiskan untuk polish tanpa perbaikan model yang terbukti — seluruh bukti
v3–v6 (28 kalah, 0 menang) menunjuk ke arah yang sama.
