# Tahap 0 · Acuan migrasi Flocktow

**Verifikasi Tahap 6.0 · 23 Desember 2026:** setelah penambahan konfigurasi
Cloud, 69/69 tes HTML/demo kembali lulus. HTML, CSS, 123 PNG dan toleransi
acuan tidak diubah. Server suite memakai konfigurasi demo eksplisit meski
checkout memiliki `.env` Cloud. Pengujian database Tahap 5 di bawah adalah
bukti historis; suite fixture tidak dijalankan terhadap Cloud bersama.
Pada mode Cloud, catatan login di area `.auth-note` menjelaskan bahwa Data
Stok memakai Cloud sementara Dashboard/modul pendukung masih demo. Struktur
dan CSS login sama; teks mode demo untuk perbandingan HTML tetap tersedia.

Audit lokal, `development` pada `bef2f3d`. Tidak ada AGENTS.md, paket Next.js,
migrasi Supabase CLI, atau tes otomatis di repo awal. Ketiga HTML tetap di luar
`public/`. Berkas inventaris asli sudah dilacak Git di root, sehingga tidak perlu
menggandakan konfigurasi Supabase dalam salinan lain.

| Sumber | Pemakaian |
|---|---|
| `../../index.html` | 144.956 byte, cocok dengan SHA-256 inventaris di handoff. Acuan login, kerangka, dashboard, dan stok. |
| `../../backup/index.html` | Versi awal dengan stok dan CSV lokal. |
| `../../references/index.smart-import.html` | 215.713 byte, cocok dengan SHA-256 Smart Import v2. Acuan Penjualan, HPP, pencairan, retur, riwayat, dan Undo. |
| `../../backup/example-csv/` | Empat XLSX sintetis bagian 8. Keempat file dan HTML Smart Import sudah dilacak Git di `e0f6642`. |
| `../../backup/sql/` | Tiga tabel, empat policy Owner, dua RPC inventaris. Bootstrap mengandung identitas pemilik. Hanya ditelaah sebagai teks. |

`README.txt` dan `PANDUAN.md` menggambarkan versi lebih awal. HTML utama sudah
memakai Supabase untuk login dan stok. Dashboard dan penjualan masih mengambil
produk demo lokal. Tidak ada RPC penjualan dalam SQL. Kondisi server belum
diverifikasi. Ketiga HTML berbagi `flocktow_business_dashboard_v1_user_<id>`
pada origin yang sama. Entri pengguna bisa mencampur data nyata dengan demo.
Isi profil pengguna tidak diperiksa, disalin, direset, atau dianggap data uji.

## Reproduksi

Sebelum memindahkan CSS, rekam HTML inventaris di Chromium 149 Playwright
1.61.0, Windows, skala 1, `id-ID`, `Asia/Jakarta`, 19 Desember 2026 pukul 12.00.
`reference.spec.ts` memeriksa sidik HTML setelah normalisasi CRLF, membuang
konfigurasi dan CDN dari respons di memori, lalu menyediakan pengguna sintetis
dan katalog server kosong. Semua permintaan lain diblokir. Tidak ada server
yang menyajikan root repo.

- 19 tes referensi lulus saat dijalankan ulang dengan `pnpm test:reference`.
- 25 PNG dalam `baselines/win32/`: login, dashboard di area pandang dan halaman
  penuh, masing-masing pada 1440×900, 1024×768, 390×844 dengan dua tema.
  Termasuk login gagal, menu seluler, pengaturan, notifikasi, periode kosong,
  form tambah dan detail campaign. Uji juga batas 1330, 1080, 850, 760, 420 px.
- November 2026: 26 pesanan, omzet Rp7.064.000, laba kotor Rp3.245.000,
  laba bersih −Rp6.213.062. Font dan ikon mengikuti hasil render sumber,
  termasuk ruang kosong pada beberapa SVG yang hanya berisi teks path.
- Temuan: grafik mingguan/bulanan gagal pada rentang kosong. Detail Produk
  Terlaris memakai ID lokal untuk mencari produk Supabase. Catat penanganannya
  secara terpisah dari perbandingan piksel.
- Pemeriksaan terpisah HTML Smart Import dalam konteks Chromium sementara:
  4 XLSX, 5 dari 10 lembar, 24 pesanan, 18 diakui, laba Rp980.115. Setelah
  Undo, pesanan, produk, mutasi, dan pengeluaran sama dengan kondisi awal,
  riwayat pembatalan tersimpan. Pengujian ini hanya mencakup HTML lama.

Tes biasa tidak boleh menulis acuan. Untuk platform baru, jalankan sekali
`pnpm exec playwright test --project=reference --update-snapshots=changed`
hanya jika direktori acuan platform tersebut belum ada. Periksa gambarnya,
lalu ulangi tanpa opsi pembaruan. Jangan menimpa acuan dari hasil Next.js.

## Tambahan Tahap 2 · Data Stok

Sebelum memindahkan Data Stok, `reference.spec.ts` merekam 18 gambar
`stok-*.png` dari HTML inventaris yang sama. `stock-screens.ts` memberi
respons sintetis untuk tiga SKU dan tiga mutasi hanya pada HTML acuan.
KPI: tiga SKU aktif, 15 unit, Rp480.000, dua SKU menipis/habis. Halaman
Next.js mengambil data pembanding langsung dari PostgreSQL melalui
Supabase Auth dan PostgREST lokal, berdasarkan `../../supabase/seed.sql`.

Enam kombinasi ukuran dan tema masing-masing memiliki gambar area pandang
dan halaman penuh. Di 1440×900 tema gelap terdapat enam gambar tambahan:
detail, edit, mutasi, tambah, hasil scan dan tabel kosong. Pointer dipindah
ke pojok sebelum masuk ke halaman stok agar tombol yang sebelumnya berada
di bawah pointer saat login tidak mengubah hasil render.

Total 43 PNG di Windows. `maxDiffPixels` tetap `0`. Ambang warna `0` dipakai
untuk seluruh area pandang awal, seluruh halaman penuh dan dialog stok.
Pada tabel stok kosong sesudah pencarian, ambang `0.01` mengakomodasi
pembulatan warna satu tingkat di tepi elemen. Bersama enam keadaan interaktif
Tahap 1, ada tujuh gambar dengan ambang `0.01` dan 36 dengan ambang `0`.
Tidak ada gambar acuan yang dibuat ulang dari Next.js.

`pnpm test:reference` memeriksa 25 skenario HTML. Setelah `pnpm build`,
`pnpm test:e2e` membandingkan login serta dashboard dan `pnpm test:local`
membandingkan Data Stok dengan data Supabase lokal. Tes menunggu pemuatan
selesai dan memeriksa hanya ada satu judul sebelum membandingkan tampilan.

## Tambahan Tahap 3 · Penjualan

`reference.spec.ts` memeriksa SHA-256 `../../references/index.smart-import.html`
dan mengganti klien jaringan dalam memori. Sebelum implementasi React,
`sales-screens.ts` merekam 16 gambar `penjualan-*.png` dari HTML ini:
enam area pandang, enam halaman penuh, drawer detail, edit, tambah, serta
tabel kosong sesudah pencarian. Ukuran, waktu, bahasa, tema dan skala
mengikuti Tahap 0. Pengujian juga mencakup lebar tepat di sekitar 1330,
1080, 760 dan 420 px, modal 1000 px, drawer 550 px, fokus dan Escape.

Pilih **Hari ini**, 19 Desember 2026 waktu Jakarta. Dua pesanan sintetis
menghasilkan omzet Rp139.000, HPP Rp128.000, laba kotor Rp11.000 dan margin
7,9%. Biaya platform Rp11.000 membuat kontribusi bersih kedua order nol
sehingga laba demo di sidebar bisa dibandingkan. HTML membaca fixture lokal
dan Next.js membaca bisnis `sales@example.invalid` dari `seed.sql` melalui
Supabase uji. Pengujian visual dijalankan sebelum tes yang mengubah fixture.

### Perbandingan Chromium Windows

- Total 59 PNG. `maxDiffPixels: 0` untuk semua gambar, ambang warna `0`
  untuk 51 gambar termasuk seluruh area pandang awal dan halaman penuh.
  Delapan keadaan interaktif memakai `0.01`: tujuh dari tahap sebelumnya
  dan `penjualan-kosong` (teramati delapan piksel di sudut panel dengan
  perbedaan satu tingkat RGB setelah input pencarian).
- Pada HTML asli, hasil potong halaman penuh dan gambar area pandang
  juga bisa berbeda satu tingkat warna: stok 1024, penjualan 1024 dan 390
  dalam kedua tema. Di Next.js perbedaan tepi setelah render parsial
  mencapai dua tingkat, termasuk di sekitar topbar Penjualan.
- `screens.ts` membatasi pemuatan ulang ke pengujian Supabase untuk area
  pandang awal Penjualan dan stok 1024. Playwright mencatat `repaint` pada
  setiap pengulangan dan memberi waktu maksimal 12 detik untuk memperoleh
  kecocokan pada ambang nol. Halaman penuh diuji sesudahnya pada kunjungan
  yang sama. Pengulangan ini tidak mencakup HTML acuan, dialog, interaksi,
  atau transaksi. Tidak ada CSS yang diganti, area yang disembunyikan, atau
  PNG yang dihasilkan dari Next.js untuk acuan.
- Pemeriksaan berulang terpisah: 24/24 skenario HTML stok dan penjualan
  (dua putaran) serta 48/48 skenario visual Supabase (empat putaran).
  Dalam pengujian lengkap terakhir, `stok-1024-dark` dan `penjualan-390-dark`
  memerlukan pemuatan ulang. Selisih awal masing-masing maksimal satu dan
  dua tingkat RGB. Keduanya kemudian lulus dengan ambang warna `0`.
  Jalankan `pnpm test:reference` untuk memeriksa semua 31 skenario HTML.
  [Panduan pengujian Tahap 3](../README.md#verifikasi-tahap-3).

## Tambahan Tahap 4 · Smart Import

`reference.spec.ts` menjalankan HTML Smart Import yang sidik berkasnya
telah diperiksa. `import-screens.ts` memeriksa SHA-256 keempat XLSX dan
menggunakan alur yang sama untuk HTML dan Next.js. Sebelum implementasi
React, 22 PNG `impor-*.png` direkam dari HTML asli:

- Area pilih file, modal setelah memuat 10 lembar dan empat kartu hasil
  untuk 1440×900, 1024×768 dan 390×844, tema gelap dan terang.
- Pada 1440×900 gelap: pemetaan kolom, validasi saat ID dilepas, pilihan
  produk dan HPP untuk SKU baru `00098`, lalu footer siap konfirmasi.
  Perilaku responsif tambahan diperiksa pada lebar 619, 620 dan 621 px.

Tepi modal memperlihatkan sebagian tabel dan avatar di bawahnya. HTML
menggunakan 26 pesanan November dari `demoData()`; Next.js menggunakan
`sales-import@example.invalid` dengan inisial yang sama dan data sintetis
dari `../../supabase/fixtures/november.sql`. Omzet awal Rp7.064.000, HPP
Rp3.819.000 dan laba kotor Rp3.245.000. Akun `import@example.invalid`
terpisah dipakai untuk pengujian rekonsiliasi dari kondisi kosong.

Pemberitahuan lokasi penyimpanan menjelaskan Supabase uji pada versi
React dan penyimpanan browser pada HTML. Perbandingan awal mencakup area
pilih file. Modal sesudah pemuatan diperiksa utuh di area pandang. Tidak
ada penggantian gambar acuan dengan hasil Next.js atau perubahan toleransi.
Total 81 PNG: 73 memakai ambang warna `0`, termasuk seluruh gambar impor,
dan delapan keadaan interaktif lama memakai `0.01`. `maxDiffPixels: 0`
untuk semua gambar. [Cara menjalankan](../README.md#verifikasi-tahap-4).

## Tambahan Tahap 5 · Riwayat, Undo dan CSV

`history-screens.ts` menjalankan alur yang sama pada HTML Smart Import asli
dan komponen React dengan Supabase lokal. Sidik HTML tetap diperiksa oleh
`reference.spec.ts`; sumbernya tidak diedit. Sebanyak **42 PNG** tambahan
direkam dari HTML, tujuh keadaan pada setiap kombinasi tiga ukuran dan
dua tema:

| Nama PNG | Area yang dibandingkan |
|---|---|
| `riwayat-kosong-*` | Panel kosong beserta ikon dan teks |
| `csv-kolom-*` | Grid pemetaan sebelas kolom CSV |
| `riwayat-aktif-*` | Kartu impor aktif, ringkasan, file/nomor dan tombol Undo |
| `undo-dampak-*` | Isi dialog dampak sebelum konfirmasi |
| `undo-konflik-*` | Isi dialog konflik karena ada impor terkait lebih baru |
| `undo-konfirmasi-*` | Footer Batal/Konfirmasi Undo untuk pemulihan pesanan |
| `riwayat-batal-*` | Kartu dengan status dan waktu pembatalan |

Fixture memakai pesanan `HIST-01`, harga Rp50.000 lalu diperbarui menjadi
Rp60.000. Undo pertama memulihkan Rp50.000; Undo kedua menghapus pesanan
tersebut dan mengembalikan 26 pesanan manual November. CSV memakai
`FLK-1002` yang berstok pada kedua sumber. Supabase membaca bisnis
`sales-import@example.invalid`. Enam pemeriksaan riwayat kosong dijalankan
sebelum satu skenario persisten yang membandingkan seluruh ukuran/tema
pada setiap langkah, lalu dilanjutkan impor empat XLSX. Urutan ini menjaga
jumlah kartu dan kondisi awal sesuai HTML.

Waktu commit berasal dari PostgreSQL. Khusus perbandingan visual,
`fixedHistoryClock` menstabilkan **format tampilan tanggal/jam riwayat**
menjadi 19 Desember 2026 pukul 12.00 Jakarta. Ia tidak mengubah waktu
database, revisi, isi RPC, logika konflik atau kedaluwarsa sesi. Tes
integrasi lain memakai cap waktu sebenarnya. Teks lokasi penyimpanan
Supabase pada header dan penjelasan transaksi CSV berada di luar area
potong yang dibandingkan; interaksi dialog tetap diuji melalui browser.

Total **123 PNG**: 115 memakai ambang warna `0`, delapan keadaan lama
memakai `0.01`; `maxDiffPixels: 0` untuk seluruh gambar. Semua gambar
tambahan memakai ambang `0`. Tidak ada pelonggaran toleransi atau
penggantian acuan dengan hasil React. CSS asli tetap digunakan.

Pada validasi Tahap 5, 69/69 skenario HTML/demo dan 53/53 skenario Supabase
lulus. Riwayat juga diuji tepat pada lebar 539, 540 dan 541 px, beserta
Batal, Escape, pemulihan fokus, rincian file/nomor, pagination dan konfirmasi
ganda. [Hasil lengkap dan cara menjalankan](../README.md#verifikasi-tahap-5).

## Tambahan Tahap 6A · Operasional

24 Desember 2026: **30 PNG baru** dihasilkan hanya dari HTML Smart Import
yang fingerprint-nya diverifikasi oleh `reference.spec.ts`. Sumber HTML
asli dan 123 PNG tahap sebelumnya tetap. Data 30 pengeluaran sintetis
September–November 2026 sama dengan fixture HTTP aplikasi; akun sintetis
`sales@example.invalid`, bulan terakhir November, jam dan zona Jakarta tetap.

| Keadaan | Nama PNG | Kombinasi |
|---|---|---:|
| Area pandang awal | `operasional-*` | 6 |
| Halaman penuh | `operasional-full-*` | 6 |
| Form tambah | `operasional-tambah-*` | 6 |
| Pencarian tanpa hasil | `operasional-kosong-*` | 6 |
| Kategori Gaji Karyawan | `operasional-filter-*` | 6 |

Total keseluruhan **153 PNG**: 145 memakai ambang warna `0`, delapan
keadaan lama tetap `0.01`. Semua memakai `maxDiffPixels: 0`.

Normalisasi HTML terbatas pada satu kalimat catatan: menghapus kata
“demo” dari “laba rugi demo”, sesuai teks modul biaya. Data, label lain,
CSS, font, tata letak dan nominal tidak diubah. Normalisasi dijalankan
sesudah render terakhir filter HTML; tidak diterapkan pada React.

`expense-screens.ts` memakai langkah pengambilan sama pada kedua sumber:

1. Render seluruh dokumen dengan screenshot pemanasan sebelum membandingkan
   viewport. Pemeriksaan RGB menemukan selisih satu tingkat pada sudut kartu
   dari paint parsial pertama; potongan full-page HTML identik dengan React.
2. Sesudah filter, tunggu pemulihan fokus dari debounce HTML. Fokuskan kontrol
   yang sama, tunggu gulir halus berhenti, lalu kembali ke atas secara instan
   dan tunggu posisi stabil sebelum screenshot halaman penuh. Ini mencegah
   posisi header/sidebar melekat berbeda akibat autoscroll browser.

Tidak ada masker, penghilangan area atau perubahan toleransi. Pengambilan
awal yang belum stabil untuk 30 acuan baru direkam ulang **dari HTML saja**
setelah penyebab selisih ditinjau. Hasil final: 6/6 skenario HTML, 13/13
skenario aplikasi, 30/30 gambar Operasional cocok pada 1440×900, 1024×768 dan
390×844, gelap/terang. Regresi gabungan HTML/demo lulus 75/75. Bukti ini
memverifikasi UI dengan fixture HTTP; uji database dan akun Cloud belum dilakukan.

## Tahap 6A.1 · Logo dan Material Symbols

26 Desember 2026, Windows. Sebelum perubahan, 49 skenario `reference` lulus
terhadap 153 PNG HTML lama. Direktori [win32/branding](baselines/win32/branding/)
menampung 153 acuan terpisah dengan kombinasi data, waktu, browser, ukuran dan
tema yang sama. Seluruh PNG lama tetap utuh. Sebanyak 38 potongan yang tidak
menampilkan logo atau ikon tetap identik secara piksel di kedua set.

`reference.spec.ts` memeriksa sidik HTML sumber untuk kedua proyek. Proyek
`branding` menerapkan perubahan tampilan di memori: logo default `IMG_1067.PNG`,
ikon SVG lokal, dan logo di atas formulir login pada lebar ≤850 px. Pembuat
acuan memakai HTML. Proyek `next`, `supabase` dan suite Operasional membaca
acuan branding. Pengaturan perbandingan tetap `maxDiffPixels: 0`, ambang warna
`0` pada 145 gambar dan `0.01` pada delapan keadaan interaktif lama.

| Pemeriksaan | Hasil |
|---|---:|
| HTML asli, proyek `reference` | 49/49 |
| HTML dengan branding, proyek `branding` | 49/49 |
| Next.js demo, proyek `next` | 28/28 |
| Next.js Operasional, fixture HTTP | 13/13 |

`pnpm exec playwright test` menjalankan tiga proyek pertama. Jalankan
`pnpm test:expenses` terpisah dengan `FLOCKTOW_BUILD_DIR` yang sama saat build.
Tes Next.js membandingkan 25 gambar login/Dashboard dan 30 gambar Operasional
pada 1440×900, 1024×768, 390×844 dalam dua tema. Dua tes tambahan memeriksa
perpindahan logo di batas 850 px, menu seluler, ikon tujuh menu, logout dan
isolasi lima halaman pratinjau. Pengujian melarang permintaan eksternal.

98 acuan Stok, Penjualan, Smart Import, Riwayat dan Undo diperiksa pada HTML.
Perbandingan terhadap halaman React dengan fixture database Tahap 2–5 belum
dijalankan ulang. Suite klaster sekali pakai tetap dilarang pada Cloud bersama.

## Tahap 6B · Investasi & Aset

26 Desember 2026, Chromium Windows. [Langkah pengambilan](asset-screens.ts)
sama untuk HTML dengan branding dan halaman React `/investasi` dengan
[tujuh aset sintetis](fixtures/asset-examples.ts). Waktu tetap 19 Desember
2026 pukul 12.00 WIB, rentang pembelian 1 April–30 November 2026. KPI:
**Rp47.400.000**, **Rp8.961.667**, **7** dan **Rp43.263.048**.

| Keadaan | Nama PNG | Kombinasi |
|---|---|---:|
| Tampilan awal | `investasi-{lebar}-{tema}` | 6 |
| Halaman penuh | `investasi-full-*` | 6 |
| Form tambah | `investasi-tambah-*` | 6 |
| Detail dan simulasi penyusutan | `investasi-detail-*` | 6 |
| Pencarian tanpa hasil | `investasi-kosong-*` | 6 |
| Kategori Elektronik | `investasi-filter-*` | 6 |
| Form edit | `investasi-edit-*` | 6 |

Seluruh **42 PNG** cocok pada 1440×900, 1024×768 dan 390×844, gelap/terang,
dengan `threshold: 0` dan `maxDiffPixels: 0`. [Acuan branding](baselines/win32/branding/)
sekarang berisi 195 PNG; 153 gambar HTML lama di direktori induk tetap utuh.

Saat filter atau detail berubah, pengambilan ulang HTML memperlihatkan selisih
beberapa piksel pada tepi membulat. Untuk skenario aset saja, kedua suite
menjalankan Chromium dengan `--disable-partial-raster`. Sebelum membandingkan
hasil filter, tes menetapkan fokus yang sama, mengembalikan posisi gulir dan
merender halaman penuh. Gambar yang terpengaruh direkam ulang dari HTML.
Tidak ada area yang ditutupi atau toleransi yang dinaikkan.

Jalankan `pnpm exec playwright test --project=branding --grep "HTML investasi"`
untuk memeriksa acuan. Dengan direktori build yang sama, `pnpm test:assets`
memeriksa React terhadap acuan tersebut dan alur interaksi (14/14 lulus).
Drawer **Penyusutan periode** merupakan tambahan di React. Tes memeriksa
empat nilai laporan dan lebar drawer pada enam kombinasi ukuran/tema. Regresi
gabungan HTML/demo lulus 132/132, Operasional 13/13. Fixture HTTP
menguji aplikasi; akses Owner dan transaksi database memerlukan verifikasi
[tersendiri di Cloud](../../supabase/cloud/README.md#7-investasi--aset--tahap-6b).

## Tahap 6C · Absensi Host

26 Desember 2026, Chromium Windows, acuan HTML Smart Import dengan branding
lokal. [Tes HTML](reference.spec.ts) memverifikasi sidik sumber dan mengubah
hanya salinan di browser: tab Mode Host disembunyikan, penanda demo diganti
tombol **Catat Absensi**, filter menampilkan nama host, dan teks pendamping
menjelaskan alur Owner. HTML asli dan acuan lama tetap utuh.

Lima host dan 40 absensi sintetis mengikuti contoh November, termasuk shift
16.00–00.00 dan 19.00–03.00. Pada 19 Desember 2026 pukul 12.00 WIB, minggu
yang ditampilkan adalah 14–20 Desember, dan KPI periode terakhir **5, 0, 0,
315.3 jam**. [Langkah pengambilan](attendance-screens.ts) sama untuk HTML dan
React. Tanggal server Next.js dikunci khusus pada [fixture](fixtures/attendance-clock.mjs).

| Nama | Isi | PNG |
|---|---|---:|
| `absensi-{lebar}-{tema}` | Tampilan awal Dashboard Admin | 6 |
| `absensi-full-*` | Seluruh halaman termasuk jadwal mingguan | 6 |
| `absensi-host-*` | Lima isian asli Kelola Host & Shift | 6 |
| `absensi-filter-*` | Filter Nabila, delapan catatan | 6 |
| `absensi-kosong-*` | Nabila dan status Izin, hasil kosong | 6 |
| `absensi-koreksi-*` | Koreksi beserta riwayat kosong | 6 |

**36/36 PNG** cocok persis pada 1440×900, 1024×768 dan 390×844 dalam
tema gelap/terang. Folder [branding](baselines/win32/branding/) kini memuat
231 PNG. Chromium memakai `--disable-partial-raster`, `threshold: 0` dan
`maxDiffPixels: 0` tanpa masker. Pada cuplikan lima isian host saja, dialog
diposisikan di atas pada kedua sumber. Penambahan pemilih hari di bawah
isian mengubah tinggi modal dan letak subpiksel input jam saat dialog
dipusatkan. Hanya enam cuplikan ini yang direkam ulang dari HTML. Catatan
koreksi pada React menggunakan satu simpul teks agar spasi dan perenderan
huruf sama. Pemilih hari dan formulir catat manual diuji secara fungsional.

Jalankan `pnpm exec playwright test --project=branding --grep "HTML absensi"`
untuk acuan dan `pnpm test:attendance` untuk aplikasi dengan fixture HTTP.
Suite aplikasi lulus 15/15: enam skenario visual dan sembilan skenario
interaksi, termasuk nama sepanjang 100 karakter di ponsel, daftar lebih
dari sepuluh host, jam perangkat yang keliru, koreksi dari dua tab,
pengulangan setelah respons hilang dan fokus keyboard saat simpan ditolak.
Kedua suite tidak menulis ke Supabase Cloud.

## Tahap 6C.1 · Komponen UI/UX

[Acuan React 6C.1](baselines/win32/branding/ui-6c1/) dipisahkan dari gambar
HTML asli dan branding sebelumnya. Periksa topbar, sidebar, dan halaman
yang kehilangan tombol duplikat pada Chromium Windows, 1440×900, 1024×768,
dan 390×844, tema gelap dan terang. `konfirmasi-*` merekam dialog reset
demo; `toast-*` merekam hasil reset pada enam kombinasi itu. Cuplikan
komponen yang tidak terpengaruh, seperti formulir host dan tampilan login
awal, masih memakai acuan sebelumnya. Cuplikan dialog Smart Import,
Riwayat Import, dan Undo dari fixture SQL memakai acuan React 6C.1 untuk
menjaga gambar acuan HTML tetap utuh.

Skenario browser juga memeriksa fokus awal Batal, fokus kembali saat
Escape, konfirmasi Penjualan dari formulir yang tetap terbuka, penghapusan
sekali saat permintaan masih berjalan, tema lintas React/HTML, serta
penolakan reset dari UI akun Supabase. Jalankan `pnpm exec playwright test`
dan `pnpm test:expenses`, `pnpm test:assets`, `pnpm test:attendance`
bergantian dengan direktori build yang sama. `pnpm test:local` menjalankan
regresi Inventaris, Penjualan dan Impor pada klaster sekali pakai yang sudah
disiapkan dan menggunakan build standar `.next`; rangkaian tes ini tidak
menggunakan Supabase Cloud.

Build produksi `.next-ui` lulus **138/138** Playwright HTML/demo (49 acuan,
61 branding, 28 Next.js), **32/32** Operasional/Owner, **14/14** Investasi
dan **15/15** Absensi. Di klaster uji, **607/607** pgTAP dan **53/53**
Playwright Inventaris, Penjualan, dan Impor lulus pada putaran akhir.
Putaran akhir tidak memperbarui gambar acuan.

Regresi klaster uji juga menemukan kegagalan sporadis pada dua panggilan
`flocktow_create_sale` identik yang dikirim bersamaan. Salah satu panggilan
dapat menerima `23505` pada nomor pesanan, walau keduanya diharapkan
mengembalikan ID pesanan yang sama. Skenario ini memanggil RPC langsung;
[definisi SQL Penjualan](../../supabase/migrations/20261222010000_sales.sql#L167-L182)
belum diubah di 6C.1. Skenario lulus pada putaran akhir dan pada lima
pengulangan terarah berikutnya.

## Retry Penjualan serentak

27 Desember 2026, PostgreSQL 16.10 dan PostgREST 16.8 pada klaster sekali
pakai. Setiap putaran mengirim dua RPC bersamaan dari akun yang sama, dengan
satu UUID baru, isi identik dan satu unit produk. Sebelum migrasi, **63/300**
pasangan gagal dengan `23505` pada `sales_orders_business_id_order_number_key`.
Terdapat 300 mutasi. Sesudah [migrasi tambahan](../../supabase/migrations/20261227010000_sale_retry.sql),
**1.000/1.000** pasangan mengembalikan ID sama, dengan 1.000 mutasi −1 dan
saldo akhir nol dari stok awal 1.000. Pengukuran ini menggunakan klien HTTP
sementara di luar repositori.

Regresi permanen [Playwright](sales.supabase.ts) mengulang 32 pasangan
bergantian antara dua Owner. Pasangan terakhir memakai UUID sama dari dua
akun: hanya pembuat yang berhasil. Kedua akun memeriksa pesanan dan saldo;
tes juga mencocokkan pelaku mutasi. [pgTAP](../../supabase/tests/sales.sql)
memastikan UUID berbeda dengan awalan 16 digit heksadesimal sama tetap
ditolak tanpa pesanan atau mutasi tambahan. Semua fixture ini khusus klaster
sekali pakai. [Penerimaan Cloud](../../supabase/cloud/README.md#10-retry-penjualan-dan-uji-transaksi)
dicatat terpisah.

Putaran akhir memakai build `.next-ui` dari 6C.1: 609 pgTAP, 54 Playwright
Inventaris/Penjualan/Impor dan 61 Playwright dengan fixture HTTP (32
Operasional/Owner, 14 Investasi, 15 Absensi) lulus tanpa pembaruan acuan.
ESLint dan TypeScript lulus. Skrip Cloud 03–06 diuji terpisah pada klaster
sekali pakai: 06 lulus dua kali untuk akun tambahan sementara dan dua kali
untuk Owner yang sudah aktif. Pemeriksaan setelah rollback memastikan
status akses semula dan tidak ada produk uji tersisa di bisnis sintetis.
Pada simulasi upgrade setelah pemuatan data uji, audit 01 hanya berubah
pada `definition_lf` milik `write_sale` dan 15/15 nilai audit 02 identik.
Migrasi menolak pemasangan ulang. Skrip 06 menolak bisnis selain bisnis uji
03 dan akun tambahan yang aktif di bisnis lain.

## Tahap 6D · Pemasukan & Pengeluaran

Verifikasi 27 Desember 2026, Chromium Windows, `id-ID`, `Asia/Jakarta`.
Jam browser ditetapkan pada 19 Desember 2026 pukul 12.00 WIB.
[Tes HTML](reference.spec.ts) memeriksa sidik
`references/index.smart-import.html` dan merender salinan terisolasi dengan
branding Flocktow. Masukan laporan November: [satu penjualan](fixtures/finance-example.ts)
Rp50.000 dengan HPP Rp25.000, [30 biaya](fixtures/expense-examples.ts)
September–November dan [tujuh aset](fixtures/asset-examples.ts). Saldo dasar
Rp0, tanpa mutasi tambahan. Dua keterangan KPI kas di salinan HTML disesuaikan
dengan sumber pembayaran dan pengeluaran yang tersedia. Berkas asli tetap utuh.

| [Acuan](baselines/win32/branding/finance/) | Area perbandingan | PNG |
|---|---|---:|
| `kas-{lebar}-{tema}` | Tab, empat KPI kas, kedua grafik dan komposisi kas keluar | 6 |
| `mutasi-*` | Tabel dan pagination sepuluh mutasi | 6 |
| `laba-*` | Seluruh isi Profitabilitas, termasuk rincian dan insight | 6 |

**18/18 PNG** cocok dengan React pada 1440×900, 1024×768 dan 390×844,
tema gelap dan terang, `threshold: 0`, `maxDiffPixels: 0`.
[Prosedur yang sama](finance-screens.ts) pada kedua sumber memakai
`--disable-partial-raster` dan membuat topbar statis saat mengambil cuplikan
agar tidak menutupi isi. Topbar dan sidebar di luar area gambar. Pada panel
mutasi, judul, toolbar filter dan catatan disembunyikan selama perbandingan
tabel. Tes interaksi memeriksa filter, ekspor, laba sidebar dan
perubahan tata letak di sekitar 1330, 1080 dan 760 px serta pada 420 dan 390 px.

- **November:** saldo awal −Rp60.875.000 + kas masuk Rp50.000 − kas keluar
  Rp7.700.000 = saldo akhir −Rp68.525.000. Biaya periode Rp8.575.000 termasuk
  tagihan belum lunas. Penyusutan Rp736.062,30, laba bersih −Rp9.286.062,30
  (tampilan −Rp9.286.062). Pembelian aset hanya memengaruhi kas saat dibeli.
- **1–19 Desember:** [uji empat XLSX](unit/import.test.ts) menghasilkan 24
  pesanan, 18 diakui dan 19 rincian. Omzet Rp3.292.000, HPP Rp1.936.000,
  biaya efektif Rp375.885, laba Rp980.115 sebelum operasional dan penyusutan.
  [Tes browser](finance.spec.ts) memakai salinan hasil normalisasi sintetis
  yang sama: 18 mutasi nonnol, masuk Rp2.918.115, keluar Rp2.000, neto
  Rp2.916.115. Respons setelah Undo disimulasikan di fixture HTTP.
- [Tes unit Keuangan](unit/finance.test.ts) juga memeriksa saldo antarbulan,
  piutang, retur, dua toko, beberapa pencairan, penyesuaian, iklan, alokasi
  per produk, presisi satu sen pada Rp36 triliun dan penolakan total berlebih.
  Fixture browser memeriksa dua sesi Owner, pencabutan, impor berubah,
  hasil parsial, bisnis tanpa pengaturan impor, kegagalan baca, penyegaran
  saat fokus kembali dan ketiadaan RPC dari Keuangan.

Build produksi `.next-6d`, ESLint, `pnpm typecheck` dan **96/96 Vitest**
lulus. **217/217 Playwright** lulus: 144 HTML/demo (49 acuan, 67 branding,
28 Next.js) serta 73 dengan fixture HTTP (12 Keuangan, 32 Operasional/Owner,
14 Investasi, 15 Absensi). Regresi tidak mengubah gambar acuan.

Dari `web/`, gunakan [direktori build terpisah](../README.md#tes-tanpa-database-lokal).
Jalankan `pnpm exec playwright test --project=branding --grep "HTML keuangan"`
untuk acuan dan `pnpm test:finance` untuk React. Pengujian HTTP memakai data
sintetis. [Penerimaan sesi dan transaksi di Cloud](../../supabase/cloud/README.md#11-pemasukan--pengeluaran--tahap-6d)
dicatat terpisah.

## Tahap 6E · Dashboard dan rekonsiliasi laba

Verifikasi 27 Desember 2026 di Chromium Windows, `id-ID`, `Asia/Jakarta`.
Jam browser: 19 Desember 2026 pukul 12.00 WIB. Sebelum mengubah Dashboard,
[tes HTML](reference.spec.ts) merekam salinan terisolasi dari `index.html`
dengan branding Flocktow, transaksi sintetis November yang sama dengan 6D
dan contoh Marketing bawaan. Label **Mode Demo** dihapus hanya dari kartu
laba pada salinan HTML. Berkas asli dan gambar 6C.1 tetap utuh.

| [Acuan Dashboard](baselines/win32/branding/dashboard/) | Area perbandingan | PNG |
|---|---|---:|
| `bisnis-{lebar}-{tema}` | Isi Dashboard, termasuk KPI, grafik, pengiriman, kanal, peringkat dan Marketing | 6 |
| `sidebar-{lebar}-{tema}` | Kartu laba, tanggal dan keterangan pajak; menu dibuka di ponsel | 6 |

**12/12 PNG** cocok pada 1440×900, 1024×768 dan 390×844 dalam tema gelap
dan terang. [Prosedur bersama](dashboard-screens.ts) memakai
`--disable-partial-raster`, `threshold: 0`, `maxDiffPixels: 0` dan topbar
statis saat merekam isi halaman. Tidak ada area yang dikecualikan di dalam
kedua cuplikan. Tombol **Laba Bersih** diuji dengan keyboard, termasuk
Escape, pengembalian fokus dan lebar drawer.

### Regresi menu Owner

[Pembanding](screens.ts) memakai **136 PNG 6C.1**: 30 Operasional, 42
Investasi, 30 Absensi, 18 Data Stok dan 16 Penjualan. Kartu laba demo dan
titik notifikasi lama dikecualikan dari perbandingan gambar ini. Tes memeriksa
langsung nilai laba bisnis, hilangnya label demo dan ada/tidaknya titik
notifikasi. Pada dialog, pengecualian mencakup efek blur latar hingga 6 px
dan bagian kartu yang terlihat di sudut membulat. Isi dialog tetap diperiksa.
Enam cuplikan formulir host dan 18 cuplikan Keuangan memakai acuan terpisah.

`maxDiffPixels: 0` tetap berlaku. Ambang warna tetap `0`, kecuali dua
keadaan lama `stok-kosong` dan `penjualan-kosong` yang memakai `0.01`.
Saat Chromium merender sebagian tepi kartu, nilai kanal RGB dapat berbeda
1–2 tingkat. Tes tampilan awal Stok dan Penjualan dapat memuat ulang halaman
untuk memeriksa kembali dengan ambang yang sama. Pengulangan ini tidak
berlaku pada dialog atau gambar halaman penuh.

### Perhitungan yang dicocokkan

- **November 2026:** 1 pesanan, omzet Rp50.000 − HPP Rp25.000 = profit
  kotor Rp25.000. Biaya platform Rp0, operasional Rp8.575.000 dan penyusutan
  Rp736.062,30 menghasilkan laba **−Rp9.286.062,30**. Kas awal −Rp60.875.000
  + masuk Rp50.000 − keluar Rp7.700.000 = saldo akhir **−Rp68.525.000**.
  Drawer menampilkan pecahan rupiah; KPI dan sidebar membulatkan ke rupiah.
- [Pembatalan di tab Penjualan](owner-access.spec.ts): Escape mempertahankan
  formulir dan tidak mengirim RPC. Konfirmasi mengirim satu RPC sintetis.
  Laba di sidebar dan Dashboard menjadi −Rp9.311.062. Saldo akhir di drawer
  yang masih terbuka berubah menjadi −Rp68.575.000. Keuangan tidak lagi
  memuat pembayaran pesanan itu.
- **1–19 Desember 2026:** [empat XLSX](unit/import.test.ts) menghasilkan 24
  pesanan unik, 18 diakui dan 19 rincian keuangan. Omzet Rp3.292.000 − HPP
  Rp1.936.000 = profit kotor Rp1.356.000. Setelah biaya efektif Rp375.885,
  laba **Rp980.115** sebelum operasional dan penyusutan. Kas masuk Rp2.918.115
  − keluar Rp2.000 = **Rp2.916.115**. [Tes browser](dashboard.spec.ts)
  menggunakan hasil normalisasi sintetis dan mencocokkan Dashboard,
  peringkat, filter Penjualan, sidebar dan Keuangan.
- [Tes unit](unit/finance.test.ts) membandingkan hasil hingga sen untuk
  lima pilihan periode, termasuk bulan dengan pencairan saja, tagihan,
  penjualan belum lunas, diskon, retur, unit layak jual dan dua toko.
  Pencarian serta filter tabel tidak mengubah laba bisnis pada periode itu.

### Isolasi dan reproduksi

Tes browser memeriksa angka dan tanggal di tujuh menu Owner, penggunaan
bersama pembacaan awal per render, dua akun sintetis, pencabutan akses,
data asing, batas pembacaan dan perubahan revisi impor. Laporan gagal
menampilkan `—`; bisnis kosong menampilkan Rp0. Perubahan Marketing
Campaign bertahan setelah pemuatan ulang hanya untuk akun yang mengubahnya.
Ringkasan Marketing tetap memakai data contoh dan tidak mengubah laba atau
kas. Suite Dashboard memeriksa bahwa aplikasi tidak memanggil RPC tulis.

Build produksi `.next-6e`, ESLint, `pnpm typecheck`, `tsc --noEmit` dan
**100/100 Vitest** lulus. **247/247 Playwright** lulus:

| Suite | Lulus |
|---|---:|
| HTML asli, branding dan Next.js demo | 150/150 |
| Dashboard, termasuk regresi Stok dan Penjualan | 24/24 |
| Keuangan | 12/12 |
| Operasional dan akses Owner | 32/32 |
| Investasi | 14/14 |
| Absensi | 15/15 |

Pemeriksaan terpisah pada halaman login mode Cloud lulus 6/6 kombinasi
ukuran/tema. Cookie demo tetap diarahkan ke login. `pnpm check:cloud`
memeriksa proyek dan Auth dengan GET; 27/27 objek menolak akses anonim
(HTTP 401). Suite klaster sementara `test:supabase` dan pgTAP tidak
dijalankan ulang untuk 6E. Tidak ada perubahan SQL atau penulisan ke Cloud.

Dari `web/`, ikuti [petunjuk build terpisah](../README.md#tes-tanpa-database-lokal).
Gunakan `pnpm exec playwright test --project=branding --grep "HTML dashboard bisnis"`
untuk acuan dan `pnpm test:dashboard` untuk React. Auth dan transaksi pada
pengujian ini memakai fixture HTTP. [Penerimaan Cloud 6E](../../supabase/cloud/README.md#12-dashboard-dan-rekonsiliasi-laba--tahap-6e)
tetap terpisah.

## Tahap 6F · Login dan bahasa antarmuka

### Acuan dan cara mengulang

Sebelum penggantian, login lama dan kedua HTML animasi direkam pada
1440 × 900, 1024 × 768 dan 390 × 844. Sumber desain:
[Wave, Galaxy dan formulir](../../references/Flocktow-Login-Animations1.html)
serta [Grafik 3D untuk Bars](../../references/Flocktow-Login-Animations2.html).
HTML dan PNG tahap sebelumnya dipertahankan. Proyeksi Bars memakai Canvas
2D dengan gradasi, sehingga pencahayaan berbeda dari WebGL pada mockup.

Di `web/`, tetapkan `FLOCKTOW_BUILD_DIR=.next-6f` untuk build dan semua
suite. Pada Windows dengan memori terbatas, `CIRCLE_NODE_TOTAL=3` membatasi
build Next.js ini menjadi dua pekerja. Jalankan satu suite pada satu waktu.

```sh
pnpm lint
pnpm exec tsc --noEmit
pnpm exec vitest run --maxWorkers=2
pnpm build
pnpm exec playwright test --project=reference --project=branding --workers=1
pnpm exec playwright test --project=next --workers=1
pnpm test:dashboard
pnpm test:finance
pnpm test:expenses
pnpm test:assets
pnpm test:attendance
pnpm check:cloud
```

[73 PNG 6F](baselines/win32/branding/ui-6f/) terpisah dari acuan lama:
13 login, 6 isi Dashboard bisnis, 30 Dashboard demo beserta interaksi,
18 Stok dan 6 formulir Operasional. Animasi memakai urutan partikel tetap
dan `reducedMotion: "reduce"` saat direkam. Login gelap pada kedua
preferensi tema. Wave diperiksa di enam kombinasi ukuran dan tema;
Bars serta Galaxy diperiksa di tiga ukuran. Tes gerak terpisah memakai
jam Playwright. Perbedaan Dashboard bisnis dari 6E dimulai pada Ringkasan
Marketing. Di Stok, keterangan dan tombol yang lebih pendek mengurangi
tinggi halaman pada tablet dan ponsel. Operasional memperjelas bahwa
bukti pembayaran hanya dipratinjau.

[Pembanding](screens.ts) tetap memakai ambang sebelumnya. Pada PNG 6C.1
yang masih digunakan untuk Penjualan, Operasional, Investasi dan Absensi,
area teks lama `Workspace` diperiksa lewat label **Menu utama** dan PNG
Dashboard 6F. Kartu laba demo dan titik notifikasi lama tetap diperiksa
terpisah seperti 6E. Kartu laba bisnis tetap memakai PNG HTML yang sama.

### Tinjauan `/better-interface`

Lingkup: alur masuk hingga keluar, panel animasi dan kondisi gagal pada
Next.js 16, React, CSS Flocktow, ikon lokal dan Alert bersama. Pada tujuh
menu Owner, pemeriksaan berfokus pada teks, keterangan penyimpanan, dampak
impor serta perubahan visual terkait. Pedoman: [AGENTS.md](../AGENTS.md)
dan [handoff bagian 6](../../FLOCKTOW_HANDOFF.md#6-uiux-yang-harus-dipertahankan).

| Bidang | Bukti | Hasil |
|---|---|---|
| Aksesibilitas | `login.e2e.ts`, `login-form.tsx`, fokus Tab dan panah, nama kontrol, status/alert, sandi panjang | 1 diperbaiki |
| Tata letak | `login.css`, 839/840/841 dan 320 px, ukuran efektif 640 × 400 pada skala 2, `bisnis-390-dark.png` | 1 diperbaiki |
| Bahasa | `actions.ts` autentikasi, `owner-access.spec.ts`, `preview.e2e.ts`, `unit/messages.test.ts` | 2 diperbaiki |
| Tipografi | Inter lokal, judul dan label pada 1440, 1024, 390 dan 320 px | Tanpa temuan tambahan |
| Warna | `chrome.css`, `login.css`, rasio kontras teks dan batas isian | 1 diperbaiki |
| Tampilan kontrol | `branding.e2e.ts`, gambar login, ikon sandi berpasangan | Tanpa temuan tambahan |
| Gerak | `login-visual.tsx`, `scene.ts`, preferensi gerak, jeda, tab tersembunyi, kegagalan Canvas | Tanpa temuan tambahan |

| Prioritas | Bidang | Lokasi di `web/src` | Sebelum | Sesudah | Dampak |
|---|---|---|---|---|---|
| Tinggi | Bahasa | `features/smart-import/dialog.tsx:59`, `csv-dialog.tsx:88` | Tujuan disebut “Supabase uji” | Tujuan bisnis dan efek stok dijelaskan sebelum konfirmasi | Mencegah salah sangka bahwa transaksi hanya simulasi |
| Tinggi | Aksesibilitas | `features/auth/login-visual.tsx:117` | Saat dijeda, Otomatis dibedakan lewat warna dan garis waktu | Ikon centang saat aktif, ditambah `aria-pressed` | Status tetap terlihat tanpa gerakan atau persepsi warna |
| Tinggi | Warna | `styles/chrome.css:1` | Label menu `#777983`: 4,43:1 pada gelap dan 4,33:1 pada terang | `var(--muted)`: 7,50:1 dan 4,61:1 | Memenuhi 4,5:1 untuk teks kecil |
| Tinggi | Bahasa | `features/auth/actions.ts:10`, `features/sales/messages.ts:24` | Pesan autentikasi dan layanan bisa muncul mentah | Tindakan pemulihan dan konflik bisnis yang dikenali | Pengguna tahu apa yang harus diperiksa sebelum mencoba lagi |
| Sedang | Tata letak | `features/dashboard/marketing.tsx:185` | Teks terjepit di sisi tombol pada 390 px | Tombol pindah ke baris berikutnya, keterangan selebar panel | Keterangan data contoh terbaca sebelum mengubah campaign |

Periksa dengan Tab hingga Wave → panah kiri → 2 → Auto → Jeda → Putar. Saat tab
disembunyikan lewat simulasi `visibilitychange`, waktu pergantian berhenti.
Lakukan juga pengiriman ganda, kesalahan akun, pembatalan keluar dan
pengalihan kembali ke menu. Tes skala 2 menyimulasikan dimensi CSS dan
rasio piksel pada zoom 200%; zoom manual dan pembaca layar fisik belum
diverifikasi. Batas isian login terhadap latarnya 3,49:1, placeholder
6,64:1 dan tulisan tombol utama 15,49:1.

### Hasil 6F

Build produksi `.next-6f`, ESLint, TypeScript dan **102/102 Vitest** lulus.
**250/250 Playwright** lulus pada build tersebut, dihitung per suite:

| Suite | Lulus |
|---|---:|
| HTML asli dan branding | 122/122 |
| Next.js demo | 31/31 |
| Dashboard, Stok dan Penjualan | 24/24 |
| Keuangan | 12/12 |
| Operasional dan akses Owner | 32/32 |
| Investasi | 14/14 |
| Absensi | 15/15 |

Saat pengujian dua Owner, satu percobaan tidak menampilkan laporan kembali
setelah klik **Coba lagi**. Tes Keuangan kini menunggu React memuat tema
sebelum klik dan memeriksa respons pemuatan ulang serta saldo akhir.
Seluruh suite Keuangan lulus setelah penyesuaian ini. Skenario tersebut
juga lulus 3/3 pengulangan terpisah (`--repeat-each=3 --grep "Kedua Owner berbagi angka"`).

Empat XLSX tetap menghasilkan 24 pesanan unik, 18 diakui, 19 rincian
keuangan, penjualan bersih Rp3.292.000 dan laba Rp980.115 sebelum beban
operasional dan penyusutan. Pratinjau diuji sampai Undo. Pada fixture
Owner, pemilihan XLSX rusak menampilkan petunjuk ekspor ulang; CSV yang
sesuai siap dikonfirmasi dan bisa ditutup tanpa menyimpan.

Pemeriksaan terpisah pada `/dashboard` tanpa sesi, dengan cookie demo,
selalu kembali ke `/login` di mode Cloud. Uji 1440 × 900, 1024 × 768,
390 × 844 dan 320 × 568 dengan kedua preferensi tema lulus **8/8**.
Di 320 px, sembilan kontrol dapat dijangkau dengan Tab dan menampilkan
fokus. Mengaktifkan pengurangan gerak saat Otomatis berjalan menjeda
animasi dan mematikan Otomatis. `pnpm check:cloud` hanya melakukan GET:
proyek sesuai, Auth dapat dihubungi, 27/27 objek menolak anonim (401).
Tidak ada penulisan atau perubahan skema Cloud. Sesi Owner nyata, logout
Owner utama, isolasi lintas bisnis dan transaksi di bisnis sintetis terpisah
belum diuji di Cloud. `test:supabase` dan pgTAP tidak dijalankan.

**Verdik `/better-interface`: Approve** untuk lingkup di atas. Kelima
temuan sudah diperbaiki. Penerimaan Cloud dan persetujuan rilis terpisah.

### Revisi Bars · Tahap 6F

Bars mengikuti setiap `requestAnimationFrame`. Satu pengukuran di Chromium
pada 1440 × 900 mencatat 120 gambar untuk 120 frame selama sekitar dua
detik pada 60 Hz. [Tes login](login.e2e.ts) memasok waktu frame 60, 90,
120 dan 144 Hz untuk memeriksa penjadwalan. Angka di atas 60 Hz merupakan
simulasi, bukan pengukuran kinerja GPU pada monitor berkecepatan tinggi.

Lebar panel mengikuti [Grafik 3D](../../references/Flocktow-Login-Animations2.html):
59% termasuk garis pembatas 1 px, lalu 100% hingga 960 px. Pengukuran
lebar tangkapan Canvas di Chromium cocok pada 1920, 1440, 1024, 900,
390 dan 320 px. Tinggi tetap mengikuti area animasi login 6F.
`login-Bars-3d-*.png` menjadi tiga pembanding baru; gambar awal tetap
tersimpan. Tes juga memeriksa posisi formulir sebelum dan sesudah beralih
ke Bars pada delapan lebar layar, termasuk 960 dan 961 px.

### Sakelar animasi login

`login-switch-*.png` mencakup tampilan awal dan pesan gagal masuk dengan
label **Auto** dan sakelar **Animasi**. Tes keyboard memakai Spasi dan Enter
untuk mematikan dan menyalakan animasi. Saat mati, sakelar menjadi satu-satunya
kontrol di panel animasi dan Tab langsung menuju alamat email. Tes juga memeriksa
bahwa mode terakhir bisa ditampilkan kembali, Auto kembali nonaktif, isian
tetap ada, dan pengguna bisa masuk dengan animasi dimatikan.

Build produksi `.next-6f`, ESLint, TypeScript, **102/102 Vitest** dan
**34/34 Playwright Next.js demo** lulus. Pada pemeriksaan terpisah di
Chromium, Bars menggambar delapan kali dalam delapan frame saat aktif
dan nol kali setelah dimatikan. Hasilnya sama pada lebar 320, 360, 380,
381, 390, 900, 960, 961, 1024 dan 1440 px.

## Tahap 6G.1 · Beberapa shift per Host

1 Januari 2027, Chromium Windows, build `.next-6f`. [30 PNG](baselines/win32/branding/ui-6g/)
direkam dari React pada 1440 × 900, 1024 × 768 dan 390 × 844 dalam tema
gelap dan terang. PNG tahap sebelumnya tidak ditimpa.

| Nama | Isi | PNG |
|---|---|---:|
| `absensi-host-*` | Kelola Host dengan satu shift | 6 |
| `absensi-koreksi-*` | Koreksi; keterangannya kini memuat jam shift | 6 |
| `absensi-shift-*` | Seluruh halaman dengan dua shift sehari dan tanda **Rumah** | 6 |
| `absensi-shift-catat-*` | Catat Absensi dengan pilihan shift | 6 |
| `absensi-shift-host-*` | Kelola Host dengan dua shift | 6 |

Dua kelompok pertama sengaja berbeda dari HTML karena isi formulirnya
berubah. PNG HTML dengan nama yang sama tetap menguji HTML acuan. Tampilan
awal, halaman penuh, filter dan hasil kosong masih dibandingkan dengan PNG
6C.1, sehingga bisnis dengan satu shift per host terlihat sama seperti
sebelumnya. Pada formulir dua shift, tinggi layar ditambah menjadi 1.300 px
agar seluruh isian masuk dalam satu gambar.

[Tes browser](attendance.spec.ts) juga memeriksa penolakan shift bertumpuk,
penomoran ulang dan fokus keyboard setelah shift dihapus, dua catatan pada
hari yang sama, pilihan yang sudah dicatat, kolom lokasi di CSV, serta dua tab
yang mencatat shift yang sama atau memakai jadwal lama. Fixture hanya
mengembalikan kolom yang diminta, sehingga kolom yang lupa dibaca akan
menggagalkan tes.

### Hasil 6G.1

Build produksi, ESLint, TypeScript dan **106/106 Vitest** lulus.
**261/261 Playwright** lulus pada build tersebut, dihitung per suite:

| Suite | Lulus |
|---|---:|
| HTML asli dan branding | 122/122 |
| Next.js demo | 34/34 |
| Dashboard, Stok dan Penjualan | 24/24 |
| Keuangan | 12/12 |
| Operasional dan akses Owner | 32/32 |
| Investasi | 14/14 |
| Absensi | 23/23 |

**Tes yang belum stabil: `stok-390-light`.** Tes ini lulus pada putaran akhir,
tetapi gagal satu kali pada putaran sebelumnya. Diulang terpisah 10 kali,
5 lulus dan 5 gagal dengan selisih 3 piksel di tepi sudut. Commit `1747f5c`,
sebelum 6G.1, juga gagal 2 dari 10 dengan selisih yang sama. Halaman Data Stok
tidak berubah pada tahap ini. Saat gagal, memuat ulang halaman tidak membantu;
menjalankan ulang tesnya bisa langsung lulus. Gambar acuan dan ambangnya
tidak diubah. Periksa apakah selisihnya tetap sebatas tepi sudut sebelum
menganggapnya sebagai gejala yang sama.

Semua tes browser memakai fixture HTTP. [Hasil pgTAP dan simulasi upgrade](../../supabase/README.md#isi-skema-dan-data-uji)
dicatat terpisah. `pnpm check:cloud` hanya melakukan GET: proyek sesuai, Auth
dapat dihubungi dan 27/27 objek menolak anonim (401). Tidak ada penulisan
atau migrasi di Cloud pada tahap ini.

## Tahap 6G.2 · Akun Host

1 Januari 2027, Chromium Windows, build produksi `.next-6f`. [24 PNG](baselines/win32/branding/ui-6g2/)
memakai 1440 × 900, 1024 × 768 dan 390 × 844, masing-masing dalam tema gelap
dan terang. Jam server pada fixture: Sabtu 19 Desember 2026, pukul 12.00 WIB.

| Nama | Isi | PNG |
|---|---|---:|
| `akun-buat-*` | Dialog Owner sebelum membuat akun | 6 |
| `akun-status-*` | Status menunggu sandi baru, atur ulang dan cabut akses | 6 |
| `host-sandi-*` | Ganti sandi wajib di `/host` | 6 |
| `host-jadwal-*` | Dua shift hari ini, Studio dan Rumah, serta jadwal mingguan | 6 |

Data masuk hanya diperiksa saat tes berjalan. Kata sandi yang dibagikan
tidak direkam dalam PNG. Tes mengonfirmasi bahwa sandi tidak tersimpan di
penyimpanan browser aplikasi dan tidak muncul lagi saat dialog dibuka ulang.

### Pengujian otomatis

- Build, TypeScript, ESLint dan **126/126 Vitest** lulus. [Model Host](unit/host.test.ts)
  dan [aksi akun](unit/host-actions.test.ts) mencakup validasi, pergantian hari
  WIB, sesi yang berubah, kegagalan, konflik dan pengulangan permintaan.
- **282/282 Playwright utama** lulus: 122 HTML/branding, 34 demo, 24 Dashboard,
  12 Keuangan, 32 Operasional/Owner, 14 Investasi, 23 Absensi dan 21 Akun Host.
  [Tes akun](accounts.spec.ts) memakai [fixture HTTP](fixtures/accounts-api.mjs).
  Periksa juga navigasi lintas peran, tema dan logout antartab, fokus keyboard,
  formulir POST tanpa JavaScript, dua Owner, konfirmasi dari dialog lama,
  koneksi putus sebelum dan sesudah simpan, serta aplikasi tanpa migrasi atau
  tanpa kunci server. Dua server memakai kunci tiruan dan nilai kosong secara
  eksplisit agar Next.js tidak memakai kunci Cloud dari `.env.local`.
- Dari `web/`, tetapkan `$env:FLOCKTOW_BUILD_DIR='.next-6f'` sebelum `pnpm build`,
  lalu `pnpm test:accounts`. Kosongkan port 3212, 3213 dan 54321 lebih dulu.
  Jalankan suite lain bergantian sesuai [panduan](../README.md#tes-tanpa-database-lokal).

### Pemeriksaan dengan layanan asli pada data sintetis

Pengujian tambahan sekali pakai memakai PostgreSQL 16.10, Supabase Auth
v2.200.0 dan PostgREST v16.8. Alat uji sementara di luar repositori meniru
penerusan kunci oleh gateway dan memutus jawaban HTTP pada langkah tertentu.
Semua alamat layanan berada di loopback. Tes ini terpisah dari 282 skenario
di atas dan tidak memerlukan perubahan pada proyek Cloud.

1. Tiga Host aktif pada dua bisnis, masing-masing punya jadwal dan catatan.
   Data API hanya mengembalikan profil, shift dan catatan sendiri. Ke-25 tabel
   dan view lainnya tertutup. RPC pengelolaan akun, absensi dan stok menolak
   sesi Host. Akses data tertutup sebelum sandi diganti, saat profil nonaktif,
   saat akun diblokir dan sesudah pencabutan. [Skrip 08](../../supabase/cloud/08_host_access_readonly.sql)
   memberikan status yang sesuai untuk semua keadaan itu.
2. Dua sesi Owner menyimpan shift yang sama bersamaan: satu catatan diterima,
   satu ditolak (`23505`). Shift kedua tersimpan dengan lokasi berbeda.
   Empat penautan akun serentak pada satu Host menghasilkan satu akun aktif.
3. Dari browser pada build produksi, pembuatan akun tidak mengambil alih email
   Owner. Pengulangan setelah respons hilang tidak menggandakan penautan.
   Reset oleh dua Owner menghasilkan satu sandi sementara dan menutup sesi
   lama. Saat Auth berubah dan konfirmasi database terputus, Host kehilangan
   akses sampai pemulihan. Pencabutan menutup data meski penghapusan Auth
   tertunda. Email bisa digunakan lagi dan jadwal tetap utuh. Pada alur web,
   seluruh permintaan dengan kunci server menuju Auth Admin.

[Simulasi migrasi dan 872 pemeriksaan pgTAP](../../supabase/README.md#isi-skema-dan-data-uji)
memakai data sintetis. Pemeriksaan Cloud terbatas pada GET. Proyek lama dan
kunci server cocok, pendaftaran mandiri nonaktif, 27 objek lama menolak anon,
`host_accounts` masih 404. [Penerimaan Cloud](../../supabase/cloud/README.md#14-akun-host--tahap-6g2)
memerlukan pemasangan manual dan bisnis uji terpisah yang disetujui.

### Regresi arsip Tahap 2–5

**54/54 Playwright** serta **872/872 pgTAP** lulus pada putaran akhir
`python -B -X utf8 scripts/native-supabase.py test --alternate`, memakai build
`.next-6f`. Suite arsip ini khusus klaster uji sekali pakai, terpisah dari
suite utama. Runner meneruskan direktori build dan mengosongkan kunci serta
origin Cloud. Saat layanan terganggu, tes Stok dan Penjualan memilih tombol
**Coba lagi** berdasarkan peran agar tidak tertukar dengan teks peringatan.

Tujuh skenario visual semula berbeda dari acuan. Build terpisah dari commit
`1747f5c` (sebelum 6G) menghasilkan perbedaan yang sama. Pada perbandingan
pertama, 12 tangkapan yang gagal di kedua build identik piksel demi piksel.
Sesudah layar Riwayat kosong lolos, terlihat pula pergeseran satu piksel pada
tinggi pilihan kolom CSV di HP. [14 pembanding terpisah](baselines/win32/branding/ui-6f-supabase/)
mencakup enam potongan Riwayat 390 px, dua CSV 390 px, dua konfirmasi Undo
1024 px dan empat tampilan Stok 1440/390 px. Semuanya diperiksa dengan build
sebelum 6G. [Pemilihan gambar](screens.ts) hanya berlaku untuk proyek `supabase`.
PNG lama tetap utuh, `threshold` dan `maxDiffPixels` tetap nol untuk tampilan
tersebut. Tepi lengkung Stok 390 px masih bisa berbeda satu tingkat RGB
antartangkapan pada build lama. Lihat [catatan 6G.1](#hasil-6g1).

## Tahap 6G.3 · Absen mandiri dan QR studio

2 Januari 2027, Chromium Windows, build produksi `.next-6f`.
[42 PNG](baselines/win32/branding/ui-6g3/) memakai 1440 × 900, 1024 × 768 dan
390 × 844, masing-masing dalam tema gelap dan terang. Jam server pada fixture:
Sabtu 19 Desember 2026, pukul 12.00 WIB.

| Nama | Isi | PNG |
|---|---|---:|
| `host-absen-*` | `/host` sesudah memindai QR, dengan shift Studio dan Rumah | 6 |
| `host-bekerja-*` | `/host` sesudah check-in Studio, menunggu scan untuk check-out | 6 |
| `host-jadwal-*` | Jadwal Host yang kini memuat keadaan absen | 6 |
| `layar-qr-*` | Layar Studio | 6 |
| `layar-kelola-*` | Dialog Owner **Layar QR Studio** | 6 |
| `koreksi-absensi-*` | Absensi dengan filter **Perlu Koreksi** | 6 |
| `koreksi-form-*` | Koreksi untuk check-out yang belum tercatat | 6 |

`host-jadwal-*` menjadi pembanding baru karena halaman Host berubah. PNG 6G.2
dengan nama yang sama tidak diubah.

### Hasil 6G.3

- Build, TypeScript, ESLint dan **145/145 Vitest** lulus.
- **294/294 Playwright utama** lulus pada build tersebut: 122 HTML/branding,
  34 demo, 24 Dashboard, 12 Keuangan, 32 Operasional/Owner, 14 Investasi,
  23 Absensi dan 33 Akun Host. Suite terakhir berisi 21 skenario
  [akun](accounts.spec.ts) dan 12 skenario
  [absen mandiri](host-punch.spec.ts). Jalankan dengan `pnpm test:accounts`.
- **54/54 Playwright arsip** dan **991/991 pgTAP** lulus lewat
  `scripts/native-supabase.py test --alternate`. Percobaan pertama berhenti
  sesudah pgTAP karena PostgREST tidak menyala; percobaan ulang lulus penuh.

**Tes yang pernah gagal sekali:** `Dua Owner mengatur ulang bersamaan`. Owner
tetap di halaman login dengan isian kosong. Tes ini lulus 10/10 saat diulang
terpisah dan lulus lagi pada putaran penuh berikutnya. Dugaan: tombol diklik
sebelum halaman siap. Penyebabnya belum dibuktikan.

### Pemeriksaan 6G.3 dengan layanan asli pada data sintetis

Susunannya sama dengan 6G.2: PostgreSQL 16.10, Supabase Auth v2.200.0,
PostgREST v16.8 dan build produksi, semuanya di loopback. Terpisah dari 294
skenario di atas.

1. Owner membuat layar dari dashboard. QR di `/layar` sama dengan kode yang
   dihitung database. Akun layar tidak bisa membaca data atau menjalankan RPC
   Owner dan Host. [Skrip 09](../../supabase/cloud/09_screen_access_readonly.sql)
   memberi `LAYAR_QR_OK`.
2. Dua sesi Host yang sama menekan **Check-in** bersamaan: satu catatan dan
   satu baris audit. Sesi lainnya mendapat **Shift ini sudah dicatat.**
3. Check-out ditolak tanpa kode, dengan kode bisnis lain, kode yang tampil
   96 detik sebelumnya, kode dari tiga pergantian lalu, kode masa depan dan
   kode yang diubah. QR di layar sudah berganti.
4. Jawaban check-out yang hilang diulang. Hasilnya sama, dengan satu baris
   audit.
5. Shift Rumah tanpa kode: lima permintaan serentak menghasilkan satu catatan.
6. Check-out yang terlupa tampil bagi Host, muncul sebagai **Perlu Koreksi**
   bagi Owner, lalu dilengkapi.
7. Pencabutan layar menutup kode, sesi dan halamannya. Skrip 09 memberi
   `AKSES_DICABUT_OK`, dan login Auth dihapus lunak.

Pemeriksaan ini menemukan satu bug. KPI menghitung catatan lama yang perlu
dikoreksi, tetapi filter **Perlu Koreksi** kosong karena dibatasi periode.
Filter tersebut kini menampilkan semua tanggal, dijaga
[unit test](unit/attendance.test.ts). Kunci server hanya dipakai untuk
permintaan Auth Admin.

[pgTAP dan simulasi upgrade](../../supabase/README.md#isi-skema-dan-data-uji)
dicatat terpisah. **Belum diuji:** pemindaian dengan kamera ponsel. Tes membaca
QR dari gambar di halaman, sedangkan ponsel memerlukan origin HTTPS (6G.5).
Pemeriksaan Cloud hanya GET; saat itu migrasi 6G.3 belum dipasang.

## Tahap 6G.4 · Sesi live, riwayat dan pantauan

2 Januari 2027, Chromium Windows, build produksi `.next-6f`.
[96 PNG](baselines/win32/branding/ui-6g4/) memakai 1440 × 900, 1024 × 768 dan
390 × 844, masing-masing dalam tema gelap dan terang. Jam server pada fixture
tetap Sabtu 19 Desember 2026, pukul 12.00 WIB.

| Nama | Isi | PNG |
|---|---|---:|
| `host-live-*` | Beranda Host dengan sesi live yang sedang berjalan | 6 |
| `host-riwayat-*` | Riwayat Host: ringkasan dan daftar shift | 6 |
| `pantauan-*` | Tab Owner **Pantauan Live** | 6 |
| `pantauan-detail-*` | Detail sesi dengan riwayat koreksi | 6 |
| `pantauan-koreksi-*` | Formulir **Koreksi Sesi** | 6 |
| `host-absen-*`, `host-bekerja-*`, `host-jadwal-*` | Halaman Host dengan menu bawah dan kartu Sesi Live | 18 |
| `absensi-koreksi-*`, `absensi-shift-*`, `absensi-shift-catat-*`, `koreksi-absensi-*`, `koreksi-form-*` | Absensi dengan dua tab Owner | 30 |
| `akun-buat-*`, `akun-status-*`, `layar-kelola-*` | Dialog yang menampilkan halaman Absensi di belakangnya | 18 |

Halaman pada dua baris terakhir berubah karena tab baru. PNG tahap sebelumnya
tidak diubah dan ambang perbandingan tetap. Pembanding 6C.1 menutup area tab
Absensi. Gambar Host memakai jendela setinggi halaman supaya menu bawah tidak
menutupi isi, dan jam browser dihentikan supaya penghitung tidak bergerak.
[Pemilihan gambar](screens.ts).

### Hasil 6G.4

- Build, TypeScript, ESLint dan **161/161 Vitest** lulus.
- **309/309 Playwright utama** lulus pada build tersebut: 122 HTML/branding,
  34 demo, 24 Dashboard, 12 Keuangan, 32 Operasional/Owner, 14 Investasi,
  23 Absensi dan 48 Akun Host. Suite terakhir bertambah 15 skenario
  [sesi live](live-session.spec.ts).
- **54/54 Playwright arsip** dan **1103/1103 pgTAP** lulus lewat
  `scripts/native-supabase.py test --alternate`.

Skenario browser mencakup pemuatan ulang saat live, jawaban yang hilang, dua HP
serentak, lupa mengakhiri, koreksi yang bentrok atau di luar jam kerja, periode
riwayat, CSV, penolakan stempel untuk selain Owner, serta keadaan ketika
migrasi 6G.4 belum terpasang.

### Pemeriksaan 6G.4 dengan layanan asli pada data sintetis

Susunannya sama dengan 6G.3 dan terpisah dari 309 skenario di atas.

1. Dua HP dengan akun Host yang sama menekan **Mulai Live** bersamaan: satu
   sesi. Lima permintaan serentak lewat API juga menghasilkan satu sesi.
2. Host lain, Owner dan pemanggil tanpa login tidak bisa memulai atau mengakhiri
   sesi Host tersebut. Penulisan langsung ke tabel ditolak.
   [Skrip 08](../../supabase/cloud/08_host_access_readonly.sql) memberi
   `HOST_PRIBADI_OK`.
3. Mengakhiri sesi pada menit yang sama dan check-out saat live ditolak.
   Jawaban yang hilang diulang tanpa sesi ganda.
4. **Mulai Live** dan check-out dikirim bersamaan sepuluh kali. Selalu satu yang
   diterima, dan tidak pernah ada sesi terbuka pada shift yang sudah selesai.
5. Pantauan Live menampilkan sesi baru dengan sendirinya dalam 15,2 detik.
6. Sesi yang lupa diakhiri dilengkapi Owner. Absensinya ditolak sampai sesi
   selesai dan tercakup dalam jam kerja.
7. Dua koreksi serentak: satu diterima, satu ditolak. Semua sesi tetap di dalam
   jam kerja.
8. Riwayat Host hanya berisi datanya sendiri, tanpa alasan koreksi Owner.

Alur absen mandiri 6G.3 diulang dengan layanan yang sama dan tetap lulus.

**Belum diuji:** kamera dan layar terkunci pada ponsel sungguhan (6G.5), serta
migrasi 6G.4 di Cloud. Pemeriksaan Cloud hanya GET.
