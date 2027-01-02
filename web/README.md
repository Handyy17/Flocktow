# Flocktow · Supabase Cloud · Tahap 6G.4

Next.js 16 App Router dan TypeScript strict. Development dan deployment
menggunakan **proyek Supabase Cloud yang sudah dipakai HTML inventaris**.
Login/Data Stok dapat memakai akun lama. Penjualan, Smart Import, CSV,
Riwayat dan Undo memerlukan skema Tahap 3–5 yang sesuai. Operasional (6A),
[Investasi & Aset (6B)](#investasi--aset--tahap-6b), [Absensi Admin/Owner
(6C)](#absensi-host--tahap-6c), [Keuangan (6D)](#pemasukan--pengeluaran--tahap-6d)
dan [Dashboard (6E)](#dashboard-dan-rekonsiliasi-laba--tahap-6e) memakai
React di mode Supabase. Skema hingga [Multi-Owner](#multi-owner) dan
perbaikan retry Penjualan sudah terpasang dan diaudit di Cloud. Dashboard
dan laba sidebar tujuh menu Owner mengikuti bisnis aktif. **Marketing
Campaign dan Ringkasan Marketing tetap menampilkan data contoh per akun
di browser.** Integrasi Marketing ditunda. Lihat
[login dan bahasa antarmuka 6F](#login-dan-bahasa-antarmuka--tahap-6f).

Di Cloud, [beberapa shift per Host (6G.1)](#beberapa-shift-per-host--tahap-6g1)
dan [Akun Host (6G.2)](#akun-host--tahap-6g2) sudah terpasang dan cocok dengan
auditnya. Tabel [absen mandiri (6G.3)](#absen-mandiri-dan-qr-studio--tahap-6g3)
sudah terlihat di API; audit SQL sesudahnya menunggu. [Sesi live
(6G.4)](#sesi-live-riwayat-dan-pantauan--tahap-6g4) memerlukan
[migrasi berikutnya](../supabase/cloud/README.md#16-sesi-live-dan-pantauan--tahap-6g4),
yang belum dipasang. Selama menunggu, absen Host dan Dashboard Admin tetap
bekerja; hanya bagian sesi live yang menampilkan pesan belum tersedia.

## Menjalankan

Gunakan Node.js ≥22.12 dan pnpm 10.23.0. Konfigurasi `web/.env` yang sudah
ada dapat dipakai; `.env.local` mengambil prioritas bila keduanya ada.
Pada instalasi baru salin `.env.example` ke `.env.local`, lalu isi:

```dotenv
FLOCKTOW_MODE=supabase
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=
FLOCKTOW_APP_URL=
FLOCKTOW_LOGO_FILE=IMG_1067.PNG
```

Isi `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` dengan **publishable key**. Untuk
mengelola akun Host, isi `SUPABASE_SECRET_KEY` dengan kunci `sb_secret_…` dari
proyek yang sama. Simpan hanya di server, tanpa awalan `NEXT_PUBLIC_`. Jangan
gunakan `service_role` atau legacy JWT. Tidak perlu mengganti key di HTML lama.
URL diterima dalam bentuk `https://<project-ref>.supabase.co`, tanpa path,
query atau kredensial. Key dan password tidak dimasukkan ke Git.

```sh
pnpm install --frozen-lockfile
pnpm check:cloud
pnpm dev
```

Buka `http://127.0.0.1:3000/login?next=stok`. Gunakan akun Owner melalui
form login. `check:cloud` hanya mengirim GET: pengaturan Auth, verifikasi
kunci server pada UID kosong dan uji akses anonim ke 31 objek dengan `limit=0`.
Perintah keluar dengan kode 1 bila pendaftaran mandiri masih aktif, kunci
belum terverifikasi, akses anonim terbuka atau skema belum tersedia.
Ikuti [audit dan upgrade Cloud](../supabase/cloud/README.md) sebelum
menggunakan Penjualan/Import pada bisnis asli. Pengujian transaksi memakai
akun dan bisnis sintetis terpisah di proyek yang sama.

Jika login berhasil tetapi bisnis tidak terlihat, cek **Akun aktif** lalu
pilih **Masuk ulang sebagai Owner**. Setelah login dengan akun pemilik,
aplikasi membuka kembali menu semula. [Panduan pemeriksaan akses](../supabase/cloud/README.md#login-berhasil-tetapi-bisnis-tidak-terlihat)
menjelaskan cara mencocokkan akun dan memeriksa RLS secara baca-saja.

Untuk menjalankan build: `pnpm build` lalu `pnpm start`. Docker, WSL,
PostgreSQL lokal, Python dan Go tidak diperlukan pada alur Cloud.

Jika `.next` sedang dipakai server interaktif, gunakan build terpisah.
Contoh PowerShell dari `web/`:

```powershell
$env:FLOCKTOW_BUILD_DIR = '.next-6f'
pnpm.cmd build
pnpm.cmd exec next start --hostname 127.0.0.1 --port 3003
```

Gunakan `FLOCKTOW_BUILD_DIR` yang sama saat build, typegen, tes dan menjalankan
server. Contoh di atas membuka `http://127.0.0.1:3003/login?next=stok` dengan
konfigurasi yang sudah ada, terpisah dari `pnpm dev` di port 3000. Direktori
`.next-*` diabaikan Git.

### Logo dan Material Symbols · Tahap 6A.1

Untuk memilih logo, isi `FLOCKTOW_LOGO_FILE` di `web/.env.local` atau `web/.env`.
Gunakan nama file persis seperti di [web/logo](logo/), termasuk kapitalisasi:

```dotenv
FLOCKTOW_LOGO_FILE=IMG_1067.PNG
```

Pilihan lain: `IMG_1066.PNG`, `IMG_1068.JPG.jpeg`, `IMG_1070.JPG.jpeg`.
Nilai kosong, file yang tidak ditemukan, URL dan path kembali ke `IMG_1067.PNG`.
Setelah mengganti logo, jalankan ulang server development. Untuk produksi,
build ulang dan mulai ulang server. Di Vercel, sertakan file di Git, atur
variabel tersebut pada lingkungan tujuan dan gunakan deployment baru.

Server membaca satu gambar dari direktori `logo/` (PNG, JPEG atau WebP),
memangkas margin luarnya, lalu menyimpan hasil WebP 144 × 144 di memori.
Keempat file saat ini berisi JPEG, termasuk dua yang berekstensi `.PNG`.
File sumber tetap utuh. Logo tampil di sidebar dan panel animasi login.
Pada lebar ≤960 px, panel berada di atas formulir. Favicon tetap seperti sebelumnya.

`src/components/icon.tsx` dan pratinjau HTML menggunakan 41 [Material Symbols
lokal](src/lib/branding/material-symbols.json) dengan warna `currentColor`.
Tujuh menu mengikuti kolom **Material Symbols · Rounded / Outline** pada
`references/Flocktow-Icons.html`. SVG berasal dari Google melalui Iconify
([Apache 2.0](public/material-symbols-LICENSE.txt)). Font ikon, CDN dan
permintaan gambar eksternal tidak diperlukan.

### Domain aplikasi dan deployment

`FLOCKTOW_APP_URL` kosong membatasi akses aplikasi ke loopback development.
Saat deployment, isi origin HTTPS **persis**, misalnya
`https://flocktow.vercel.app`. Host lain ditolak; tidak ada wildcard
`*.vercel.app` atau kepercayaan pada `X-Forwarded-Host` dari pemanggil.
Atur URL, publishable key dan `SUPABASE_SECRET_KEY` di lingkungan deployment
yang diizinkan. Jangan teruskan secret ke build pratinjau yang tidak tepercaya. Preview Vercel
memerlukan origin preview sendiri. Cookie sesi Cloud terpisah per project
ref, HttpOnly/SameSite=Lax dan Secure untuk aplikasi HTTPS. Impor dan logout
memeriksa origin yang sama pada HTTP lokal maupun HTTPS.

Login memakai email dan kata sandi. Owner dapat mengatur ulang sandi Host
di dashboard. OAuth dan pemulihan lewat email belum tersedia.
Selaraskan Site URL/redirect Supabase bila
alur email tersebut kelak diaktifkan. Kode modul pratinjau masih membutuhkan
HTML acuan di checkout lokal dan belum disiapkan untuk deployment seluruh
modul. [Tahap 7 · Persiapan Produksi dan Deployment](../FLOCKTOW_HANDOFF.md#tahap-7--persiapan-produksi-dan-deployment)
mencakup audit, pemisahan demo, build produksi, deployment manual di Vercel
dan pemeriksaan sesudah rilis. Data `localStorage` HTML lama adalah dummy.
Biarkan tetap di browser. Pertahankan akun, akses Owner, bisnis, transaksi,
produk, stok, riwayat mutasi, RLS dan RPC di proyek Cloud yang sama.

### Tes tanpa database lokal

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright test
```

Playwright HTML/demo menimpa konfigurasi server uji menjadi demo tanpa URL,
key atau origin Cloud. Ia tidak menghubungi database Cloud. Suite fixture
lama `test:supabase` **menolak target Cloud**; `test:local`/`test:db` adalah
alat regresi historis, tidak diperlukan untuk development berikutnya.
Jangan menjalankan fixture atau seed lama di Cloud.

Jalankan `pnpm test:expenses`, `pnpm test:assets`, `pnpm test:attendance`,
`pnpm test:accounts`, `pnpm test:finance` dan `pnpm test:dashboard` **bergantian**. Tetapkan
`FLOCKTOW_BUILD_DIR` sebelum build dan pertahankan nilainya selama tes
(`.next-6f` pada verifikasi 6G.4). Tanpa variabel ini keenam suite fixture
memakai `.next-6a` untuk kompatibilitas. `pnpm test:accounts` mencakup akun
Host, absen mandiri, Layar QR, sesi live dan Pantauan Live.
Setiap suite menjalankan aplikasi sementara di port **3212**
dan fixture HTTP di **54321**, lalu menutupnya setelah tes. `test:accounts`
juga memakai **3213** untuk menguji kondisi tanpa kunci server. Port terkait harus
kosong; server yang sudah aktif tidak digunakan ulang. Ini bukan database
lokal: Auth/REST/RPC di fixture hanya respons sintetis. Data tidak dikirim
ke Cloud. Tes visual selalu memakai logo default agar pilihan lokal tidak
mengubah hasil. `pnpm test:reference` menguji HTML asli, `pnpm exec playwright
test --project=branding` menguji acuan baru, dan `pnpm test:e2e` menguji Next.js.
`pnpm test:expenses` juga menjalankan [tes akses Owner](tests/owner-access.spec.ts):
pergantian akun tanpa bisnis ke Owner dalam tiga ukuran dan dua tema,
gangguan baca, penolakan hasil yang tidak sah di tujuh menu, akses tambahan,
pencabutan dengan formulir terbuka dan audit dari dua akun.

### Arsip: lingkungan lokal Tahap 2–5

Bagian ini mencatat reproduksi hasil lama, bukan prasyarat development.
Server eksperimen Tahap 4 di port 3001 sudah dihentikan setelah pencadangan.
Di Windows, runner lama memakai Node.js 22.23.4, pnpm 10.23.0,
Python 3.13, PostgreSQL 16 (`pg_config`, `initdb`, `pg_ctl`, `psql`) dan
Go dalam `PATH`. Saat pengujian Go 1.25.6 mengunduh toolchain yang diperlukan
Auth melalui `GOTOOLCHAIN=auto`.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start:local
```

Buka [Penjualan](http://127.0.0.1:3001/penjualan) dengan `import@example.invalid`
untuk Smart Import dan Undo, `sales-import@example.invalid` untuk CSV dengan
katalog berstok, `sales@example.invalid` untuk penjualan manual atau
[Data Stok](http://127.0.0.1:3001/stok) dengan `owner@example.invalid`.
`start:local` mengisi konfigurasi saat proses berjalan. Tidak perlu menyalin
`.env.local`. Setiap eksekusi membuat **database sementara baru**. Refresh
browser mempertahankan sesi dan perubahan. Menghentikan proses dengan Ctrl+C
mengakhiri lingkungan beserta data uji tersebut. Jika server lama masih
berjalan, pertahankan direktori build dan klasternya selama eksperimen
masih dibutuhkan. Lihat [pengujian terpisah](#verifikasi-tahap-5).
Untuk pengembangan dengan pemuatan ulang kode,
`pnpm dev:local` dapat menggantikan build dan start jika tidak ada `next dev`
lain di direktori ini. Next.js membatasi satu server dev per direktori.

| Akun uji · kata sandi `flocktow-local-2` | Kondisi awal |
|---|---|
| `owner@example.invalid` | Flocktow Uji A: tiga SKU, 15 unit, tiga mutasi |
| `other@example.invalid` | Flocktow Uji B: katalog kosong, dapat menambah produk |
| `empty@example.invalid` | Akun tanpa bisnis, pesan kesalahan dan penulisan diblokir |
| `sales@example.invalid` | Flocktow Uji Penjualan: tiga SKU, dua pesanan selesai tanggal 19 Desember 2026, saldo 9, 2 dan 0 unit |
| `import@example.invalid` | Smart Import: 12 SKU acuan, tanpa pesanan atau mutasi awal, dua toko dan 43 catatan pembanding |
| `sales-import@example.invalid` | Smart Import: dua toko berbeda, 18 SKU dengan stok dan 26 penjualan manual November 2026 |

Konfigurasi uji lokal lama tetap menerima `127.0.0.1` atau `localhost`
di port `54321` atau `55431` dan `sb_publishable_…`. Konfigurasi kosong atau
tidak lengkap menolak login. Demo Tahap 1 masih
tersedia untuk regresi melalui `pnpm dev` di port 3000: set `FLOCKTOW_MODE=demo`
dan kosongkan kedua variabel Supabase di `.env.local`. Kredensialnya
`owner@example.invalid` / `demo-flocktow`. Cookie `flocktow_stage1_demo`
hanya berlaku di mode ini; stok demo hanya dapat ditinjau.

## Verifikasi Tahap 6.0

Basis `development` di commit Tahap 5 `a921f52`. Pemeriksaan Cloud baca-saja
pada 23 Desember 2026: URL sesuai proyek HTML inventaris, Auth HTTP 200,
16 tabel/view menolak anon (401 / `42501`); `import_undos` belum tersedia
di API (404 / `PGRST205`). Saat itu belum ada migrasi Cloud yang diterapkan.

Audit skema dan ringkasan stok, prosedur upgrade kondisional, serta skrip
penyiapan bisnis sintetis ada di [supabase/cloud](../supabase/cloud/README.md).
[Audit setelah pemasangan 6B](#verifikasi-tahap-6b) mengonfirmasi saldo
inventaris dan 13 RPC. Pemilik sudah mengonfirmasi login dan tampilan stok
lama di Cloud. Lihat [status kedua Owner](#multi-owner) untuk hasil terbaru
dan pemeriksaan sesi yang masih terbuka.

| Pemeriksaan implementasi | Hasil 23 Desember 2026 |
|---|---|
| ESLint, TypeScript strict dan build produksi | Lulus |
| Unit test | 47/47, termasuk URL Cloud, origin HTTP/HTTPS, cookie sesi dan isolasi klien per permintaan |
| Playwright HTML/demo | 69/69; gambar dan toleransi acuan tetap |
| Regresi login setelah pembaruan catatan mode Cloud | 9/9 |
| Smoke browser mode Cloud tanpa login | Enam kombinasi ukuran/tema, teks mode, tanpa overflow, cookie demo ditolak, host/origin asing ditolak |
| Batas suite fixture | Konfigurasi Cloud ditolak sebelum suite berjalan (exit 1 yang diharapkan) |
| API Cloud anonim | Auth tersedia; Tahap 5 belum lengkap di API saat itu (`check:cloud` exit 1) |
| SQL Cloud dan login Owner | Menunggu hasil SQL Editor/verifikasi pengguna |

## Operasional · Tahap 6A

`/operasional` memakai modul React `src/features/expenses/`. Mode Supabase
membaca biaya bisnis aktif; mode demo tetap mengarah ke pratinjau HTML.
Halaman gagal-baca menahan tambah/edit, tanpa mengganti hasil dengan biaya
demo. Laba sidebar mengikuti periode Keuangan. Periode
**Bulan terakhir data** pada tabel Operasional memakai tanggal biaya bisnis.

- Tambah/edit/hapus biaya manual, kategori, nominal dua desimal, tanggal,
  metode dan status pembayaran. Penghapusan memerlukan konfirmasi.
- Pencarian, periode, kategori/status, pagination 10 baris, urutan halaman
  aktif, klik grafik kategori dan CSV seluruh hasil filter.
- Total/jumlah entri mengikuti filter tabel. Kategori terbesar, grafik dan
  status pembayaran mencakup seluruh biaya dalam periode terpilih.
- **Belum Dibayar** tetap masuk total beban; hanya **Lunas** masuk ringkasan
  pembayaran lunas. Form belum memiliki tanggal pelunasan terpisah: angka
  tersebut belum merupakan buku arus kas historis per tanggal pembayaran.
- Biaya iklan dibaca dari `marketplace_expenses` melalui view gabungan,
  berstatus Lunas/metode Saldo iklan. Rincian menunjukkan sumber Smart
  Import. Pembaruan/Undo mengikuti laporan asal tanpa salinan biaya manual.
  Biaya campaign pada Dashboard tidak otomatis menjadi beban atau omzet.
- Bukti pembayaran hanya preview lokal dan tidak masuk payload RPC/Storage.
  Tab kedua disegarkan saat ada perubahan; form yang sudah terbuka tetap
  memakai versi semula agar perubahan terbaru tidak tertimpa.

Migrasi tambahan `supabase/migrations/20261224000000_operating_expenses.sql`
menyiapkan tabel biaya manual, audit sebelum/sesudah, RLS Owner, view
`security_invoker` serta RPC `flocktow_save_expense`. Ia memakai UUID
permintaan tambah, versi optimistis, penghapusan bertanda (*soft delete*)
dan transaksi audit yang sama. Retry tambah identik tidak menggandakan
biaya; edit versi lama ditolak; retry hapus tidak menggandakan audit.

Pembaca dibatasi 10.000 entri gabungan dan total sen yang aman di JavaScript.
Hasil parsial, identitas rangkap, nominal atau sumber tidak valid ditolak.
RPC disiapkan untuk menolak penulisan manual yang melampaui kapasitas/total
tersebut. Impor tetap mempunyai penjagaan tersendiri; jika sumber gabungan
melewati batas, Operasional menampilkan gagal-baca hingga ditangani.

### Verifikasi Tahap 6A

24 Desember 2026, branch `development`, basis `a921f52`. Aplikasi 6.0/6A ada
di `d491f58` dan skrip Supabase di `1d7ae41`. Build tahap ini memakai `.next-6a`.

| Pemeriksaan | Hasil 24 Desember 2026 |
|---|---|
| ESLint, TypeScript strict, build produksi | Lulus |
| Vitest | 54/54; tujuh skenario baru perhitungan, validasi, sumber biaya dan CSV |
| HTML acuan Operasional | 6/6; 30 PNG pada tiga ukuran dan dua tema |
| Regresi gabungan HTML/demo | 75/75, termasuk enam skenario HTML Operasional |
| Browser Operasional / fixture HTTP | 13/13: enam skenario visual, tujuh skenario fungsional |
| Visual Operasional | 30/30 cocok; `threshold: 0`, `maxDiffPixels: 0` |
| Cloud GET baca-saja | Auth terhubung; 16 objek menolak anon; `import_undos` dan tiga objek 6A belum tersedia di API (404 / `PGRST205`, exit 1) |
| Migrasi dan pgTAP | Saat itu belum dijalankan. Hasil terbaru ada di [verifikasi 6C](#verifikasi-tahap-6c) |

Browser menguji CRUD, klik ganda, Batal/Escape/fokus, filter/periode/CSV,
lampiran lokal, respons simpan hilang dan retry UUID yang sama, konflik dua
tab, perubahan akun, sumber iklan/refresh sesudah Undo, serta data kosong,
rusak, melampaui batas dan kegagalan akses. Breakpoint form 419/420/421 px
juga diperiksa. [Bukti dan penanganan repaint](tests/ACUAN.md#tambahan-tahap-6a--operasional).

Fixture HTTP memeriksa kontrak aplikasi, **tidak menjalankan PostgreSQL,
RLS, Auth asli atau transaksi impor/Undo**. [Tes pgTAP](../supabase/tests/operating_expenses.sql)
memeriksa izin, retry, konflik, atomisitas audit, kapasitas, integrasi
impor/Undo dan pelestarian stok pada database sekali pakai.
Tipe database 6A ditulis mengikuti rancangan migrasi, belum dihasilkan ulang
dari skema terpasang. Tidak ada data transaksi Cloud yang ditulis.

Penerimaan penuh masih menunggu [transaksi pada bisnis uji Cloud](../supabase/cloud/README.md#6-operasional--tahap-6a).
Lihat [pemeriksaan terbaru](#verifikasi-tahap-6c) untuk hasil pgTAP dan audit.

Tidak ada dependensi baru atau klaster lokal baru. Hasil 53 tes Supabase
dan 249 pgTAP pada bagian Tahap 5 adalah bukti sebelumnya, tidak dijalankan
ulang terhadap Cloud.

## Verifikasi Tahap 6A.1

26 Desember 2026, Windows, basis `0f46608`. Build produksi `.next-branding`,
ESLint, TypeScript strict, 59 tes unit, 126 tes Playwright HTML/demo dan 13 tes
browser Operasional dengan fixture HTTP lulus. Uji terpisah pada build produksi
memeriksa tiga logo alternatif dan fallback dari path tidak valid pada login,
Dashboard serta Investasi. Semua menggunakan sesi sintetis.

[Acuan visual branding](tests/ACUAN.md#tahap-6a1--logo-dan-material-symbols)
terpisah dari 153 PNG lama. Belum ada verifikasi transaksi Cloud atau deployment
Vercel pada tahap itu. Lihat [status Cloud terkini](../supabase/cloud/README.md#status-penerimaan).

## Investasi & Aset · Tahap 6B

Halaman `/investasi` di mode Supabase membaca aset bisnis Owner dari server.
Untuk membuka setelah login, gunakan `/login?next=investasi`. Mode demo tetap
memakai pratinjau HTML lokal. Jika Supabase gagal dibaca, tombol tambah
dinonaktifkan dan **Coba lagi** tersedia. Hasil kosong yang sah
tetap memungkinkan pencatatan aset pertama. Halaman tidak memindahkan data
aset lama dari browser ke Cloud.

- Tombol **Tambah Aset** dan tindakan per baris mendukung pencatatan, detail,
  edit dan hapus dengan konfirmasi. Harga perolehan Rp1–Rp1 triliun, residu
  Rp0 sampai harga perolehan, masing-masing maksimal dua desimal. Umur
  manfaat 0,1–100 tahun dengan langkah 0,1 dan nilai awal 3 tahun. Jadwal
  harus selesai selambatnya tahun 9999. Nama dan lokasi wajib, maksimal
  200 karakter. Kategori dan status mengikuti HTML.
- Batas per bisnis: 10.000 aset yang belum dihapus, total harga perolehan
  dan total depresiasi tahunan masing-masing maksimal Rp70 triliun. Batas
  ini menjaga presisi hingga sen saat nilai ditampilkan di browser.
- Empat KPI mencakup semua aset **Aktif**, terlepas dari filter. Nilai buku
  saat ini dihitung pada awal hari di Jakarta. Tabel mengikuti tanggal beli;
  **Bulan terakhir data** memakai bulan pembelian terbaru bisnis. Pencarian
  mencakup kode, nama, kategori dan lokasi. Urutan kolom berlaku pada 10
  baris halaman aktif. **Ekspor CSV** menyimpan seluruh hasil filter ke
  `flocktow_aset.csv` dengan sepuluh kolom sesuai HTML.
- **Detail** menampilkan simulasi tahun ke-0 sampai akhir umur manfaat.
  Laju nominal per tahun = (harga perolehan − nilai residu) ÷ umur manfaat.
  Laju ini tetap ditampilkan sesudah akhir umur seperti pada HTML. Beban
  periode berhenti ketika nilai buku mencapai residu.
- Klik kartu **Depresiasi / Tahun** untuk membuka **Penyusutan periode**.
  Nilai buku akhir = nilai buku awal + pembelian − penyusutan. Pembelian
  masuk kas keluar investasi sekali pada tanggal beli. Hanya penyusutan
  masuk beban laba rugi. Perhitungan meliputi semua aset yang belum dihapus,
  termasuk pembelian sebelum periode dan aset **Nonaktif**. Seperti HTML,
  status tidak memiliki tanggal penghentian sehingga tidak menghapus riwayat
  atau memotong umur manfaat. Filter pencarian/kategori/status tidak mengubah
  laporan periode.

### Aturan penyusutan

[Fungsi bersama](src/features/assets/depreciation.ts) menghitung beban harian
garis lurus berdasarkan jumlah hari kalender dari tanggal beli hingga ulang
tahun akhir, dengan batas akhir eksklusif. Periode laporan mencakup kedua
tanggal. Aset yang belum dibeli tidak masuk saldo awal. Pada simulasi, nilai
buku sebelum dan tepat saat perolehan sama dengan harga beli. Pembulatan ke
sen dilakukan pada akumulasi di tiap batas periode agar periode berurutan
dapat dijumlahkan. Kartu dan tabel menampilkan rupiah bulat, sedangkan CSV
dan rincian periode mempertahankan sen.

Untuk tahun pecahan, HTML memasukkan angka desimal langsung ke `setUTCFullYear`
sehingga bagian pecahan hilang. Versi React menghitung tahun penuh lalu
mengalikan sisa pecahan dengan jumlah hari sampai ulang tahun berikutnya dan
membulatkan ke hari terdekat (setengah hari ke atas). Untuk tanggal 29 Februari,
ulang tahun pada tahun biasa jatuh 1 Maret, sesuai acuan. Umur 1,5 tahun sejak
1 Januari 2026 selesai pada 3 Juli 2027. Pratinjau HTML lama tetap utuh.

### Verifikasi Tahap 6B

26 Desember 2026, `development`, basis `d98b82b`. Tujuh contoh HTML menghasilkan
total perolehan Rp47.400.000 dan nilai buku Rp43.263.047,91 pada awal 19
Desember 2026. Untuk November, laporan dan fungsi Dashboard dengan masukan
yang sama menghasilkan beban **Rp736.062,30**. Saldo awal Rp44.440.747,59,
pembelian Rp0, saldo akhir Rp43.704.685,29. Keuangan, Dashboard dan laba
sidebar Investasi memakai fungsi penyusutan yang sama.

- ESLint, TypeScript strict, build `.next-branding` dan 71/71 tes unit lulus,
  termasuk uji penjumlahan beban bulanan dan saldo hingga sen pada Rp36 triliun.
  Regresi HTML/demo 132/132 dan browser Operasional 13/13 lulus.
- `pnpm test:assets`: 14/14 tes browser memakai Auth/REST/RPC sintetis,
  termasuk [42 gambar acuan](tests/ACUAN.md#tahap-6b--investasi--aset),
  tambah/edit/hapus, validasi, retry, dua tab, ekspor dan isolasi bisnis.
  Hasil tidak lengkap, duplikat, bisnis berbeda atau lebih dari 10.000 baris
  ditolak. Fixture membatasi respons menjadi lima baris per permintaan untuk
  menguji pengambilan beberapa halaman.
- Pemilik sudah memasang [migrasi 6B](../supabase/migrations/20261226000000_assets.sql).
  Audit setelah pemasangan menunjukkan 22/22 tabel dan view tersedia,
  13/13 fingerprint RPC cocok dan 15 nilai audit inventaris tetap sama.
  `check:cloud` versi 6B lulus. Penerimaan masih memerlukan
  [transaksi Owner di Cloud](../supabase/cloud/README.md#7-investasi--aset--tahap-6b).

## Absensi Host · Tahap 6C

Buka `/absensi` atau `/login?next=absensi`. Dashboard Admin memakai sesi
Owner bisnis aktif. [Akun Host](#akun-host--tahap-6g2) tersedia sejak 6G.2.
[Check-in mandiri dan QR](#absen-mandiri-dan-qr-studio--tahap-6g3) tersedia sejak 6G.3,
[sesi live](#sesi-live-riwayat-dan-pantauan--tahap-6g4) sejak 6G.4.
Gaji tidak dihitung. Pratinjau HTML di mode demo tetap memakai data lokal
dengan tab Mode Host disembunyikan. Fitur pencatatan manual Owner berada pada
halaman React di mode Supabase. Jadwal di bawah mengikuti perilaku sejak 6G.1.

1. **Kelola Host** → isi nama unik dalam bisnis (maksimal 100 karakter),
   platform TikTok/Shopee/Instagram, status dan satu atau beberapa shift
   berisi jam, lokasi serta hari kerja. Shift berulang pada hari terpilih
   tiap pekan. Jam mulai dan selesai harus berbeda. Tabel mingguan
   menampilkan host aktif saja. Jadwal dan daftar host menampilkan maksimal
   sepuluh baris per halaman.
2. **Catat Absensi** → pilih host aktif, tanggal mulai shift di WIB dan
   shiftnya. Satu catatan per shift per tanggal. Untuk **Sedang Bekerja** isi
   check-in; **Selesai** memerlukan check-in lalu check-out. **Belum Hadir**, **Izin**
   dan **Tidak Hadir** tidak menyimpan jam. Status ini dicatat secara manual.
3. **Koreksi** → lengkapi jam selesai atau perbaiki kehadiran dan isi alasan
   (1–500 karakter). Riwayat per catatan memuat waktu server, pelaku, alasan,
   status dan waktu sebelum/sesudah. Perubahan jadwal atau penonaktifan host
   mempertahankan jam shift pada absensi sebelumnya.
4. **Ekspor Rekap** menyertakan seluruh hasil filter periode, nama dan status
   pada semua halaman. Format mengikuti HTML: jam shift WIB, check-in/out
   berupa timestamp ISO UTC, durasi dua desimal. Sejak 6G.1 ada kolom
   **Lokasi** di akhir. Bulan terakhir mengikuti tanggal absensi terakhir bisnis.

### Waktu dan KPI

- Tanggal, hari kerja Senin–Minggu dan keterlambatan dihitung dalam WIB.
  Server Next.js memberi waktu awal. Browser memperbarui durasi berjalan
  setiap 30 detik berdasarkan waktu yang berlalu. Server Action dan PostgreSQL
  menolak tanggal atau jam kehadiran masa depan. Waktu audit berasal dari
  PostgreSQL.
- Shift 19.00–03.00 berakhir esok hari. Host boleh masuk setelah tengah
  malam sebelum akhir shift malam. Check-out paling lambat pada hari
  berikutnya, durasi selesai maksimal 24 jam. Waktu kerja satu host tidak
  boleh tumpang tindih. Selesaikan catatan terbuka melalui **Koreksi**.
- **Host Terjadwal** menghitung host aktif yang punya shift hari ini, satu kali
  per host. Jumlah shiftnya ikut tampil bila lebih banyak dari jumlah host.
  **Sedang Bekerja** mencakup semua shift terbuka, termasuk lintas tengah
  malam. **Host Terlambat** menghitung host dengan check-in lebih dari lima
  menit setelah awal shift pada hari ini, juga satu kali per host. Notifikasi
  menghitung jumlah catatan terlambatnya.
  **Total Jam Kerja** mengikuti hasil filter, termasuk waktu berjalan.

### Verifikasi Tahap 6C

26 Desember 2026, branch `development`, basis `cd3e438`. [Modul](src/features/attendance/)
membatasi pembacaan per bisnis hingga 10.000 host dan 10.000 absensi.
Jumlah, bisnis, duplikasi, kecocokan versi profil/jadwal dan format baris
diperiksa. Kegagalan baca menahan formulir tanpa mengganti sumber dengan
data demo. Tiap penyimpanan memverifikasi ulang sesi Owner, bisnis dan
masukan Zod, lalu menggunakan satu RPC dengan versi dan UUID permintaan.

- ESLint, TypeScript strict, build `.next-branding`, 84 tes unit, 138 tes
  HTML/demo, 15 tes browser Absensi, 14 Investasi, 13 Operasional dan
  [9 tes akses Owner](tests/owner-access.spec.ts) lulus.
  [36 acuan visual](tests/ACUAN.md#tahap-6c--absensi-host) meliputi daftar,
  jadwal, filter, kondisi kosong, isian host dan koreksi. Lima host dan
  40 catatan sintetis menghasilkan 315,3 jam untuk November 2026.
- [Migrasi](../supabase/migrations/20261226010000_host_attendance.sql)
  dan [104 pemeriksaan pgTAP](../supabase/tests/attendance.sql) lulus di
  PostgreSQL 17.5 dalam memori bersama 72 pemeriksaan aset dan 65 Operasional.
  PGlite 0.3.16 dan pgTAP 1.3.4 dipakai sementara tanpa menambah dependensi
  aplikasi, layanan atau klaster. `auth.uid()` serta dua Owner disimulasikan
  dalam satu koneksi. Penguncian transaksi serentak, penyegaran sesi dan
  isolasi lintas Owner di Cloud masih memerlukan uji tersendiri.
- GET baca-saja `pnpm check:cloud`: 22 objek lama menolak anon, empat tabel
  absensi menjawab 404, exit 1. Ikuti [audit dan penerimaan 6C](../supabase/cloud/README.md#8-absensi-host--tahap-6c)
  sebelum memasang migrasi. Tipe TypeScript mengikuti rancangan migrasi.

## Multi-Owner

Pengelolaan akun tetap di **Supabase → Authentication → Users → Add user**
atau gunakan akun yang sudah tersedia. Administrator memberi dan mencabut
hak Owner dengan dua UID di SQL Editor. Ikuti [langkah audit, pemasangan dan
pengelolaan akses](../supabase/cloud/README.md#9-multi-owner). Aplikasi
tidak menyediakan menu administrasi akun.

- [Pemeriksaan bisnis](src/features/inventory/queries.ts) menerima UID hasil
  `auth.getUser()` di server. Jalur Owner utama tetap bekerja pada skema
  sebelumnya. Hanya hasil kosong yang dilanjutkan ke pencarian keanggotaan
  Owner aktif, dengan pemeriksaan UID, peran dan ID bisnis yang sama dengan
  baris `businesses` hasil join. Hasil rangkap atau tidak cocok ditolak.
- Kebijakan database dan RPC memeriksa bisnis pada setiap permintaan.
  Semua Owner aktif berbagi data Supabase. Riwayat absensi menampilkan
  **Anda** atau **Owner lain**. Staging impor tetap terikat ke pengunggah;
  riwayat yang sudah tersimpan dan Undo berlaku untuk bisnis bersama.
  Satu akun hanya dapat aktif pada satu bisnis. Data demo lokal tetap
  terpisah per akun.
- 27 Desember 2026: ESLint, TypeScript strict, build `.next-branding`,
  84 tes unit dan 198 tes Playwright lulus (138 HTML/demo, 18 akses Owner,
  13 Operasional, 14 Investasi, 15 Absensi). Fixture HTTP memeriksa dua sesi
  browser terpisah, formulir lama dan GET/POST impor setelah pencabutan.
  [117 tes SQL Multi-Owner](../supabase/tests/multi_owner.sql) lulus bersama
  490 regresi pgTAP di PostgreSQL 17.5 dalam memori.
- Sesudah migrasi, `pnpm check:cloud` lulus: 27/27 objek menolak anon,
  termasuk `business_members`. [Audit SQL Editor](../supabase/cloud/README.md#1-pemeriksaan-yang-sudah-dilakukan)
  mengonfirmasi 23 policy, 14 RPC dan 4 fungsi privat sesuai. Inventaris
  tetap sama. Pengguna mengonfirmasi kedua UID lulus pemeriksaan 04.
  Stok kedua Owner cocok. Pengguna juga memeriksa seluruh menu, refresh
  dan login ulang Owner tambahan sebelum implementasi 6D. Pertahankan kedua
  akses dan lewati skrip 05 untuk pasangan ini. Verifikasi logout independen
  menunggu akses ke kedua sesi. Pengujian transaksi, pencabutan dan isolasi
  lintas bisnis menunggu bisnis sintetis terpisah yang disetujui.

## Tahap 6C.1 · Komponen UI/UX

- **Topbar** menyediakan satu tombol aksi utama per halaman dan satu tombol
  matahari/bulan untuk mengganti tema langsung. Tombol **Keluar** tetap di
  sidebar. **Pulihkan Data Contoh** ada di Pengaturan data contoh dan hanya tersedia
  saat masuk dengan akun demo.
- Gunakan `notify.success`, `notify.info`, `notify.warning` atau
  `notify.error` dari [`src/lib/notifications.ts`](src/lib/notifications.ts)
  untuk pesan singkat. Untuk operasi panjang, teruskan ID dari
  `notify.loading` ke notifikasi hasil. Satu Sonner Toaster mengikuti tema
  Flocktow; pengurutan tabel cukup menggunakan `aria-sort`.
- Gunakan [Alert](src/components/ui/alert.tsx) untuk pesan yang perlu
  tetap terlihat, seperti kesalahan akses bisnis atau isian formulir.
  [`useConfirmation`](src/components/confirm-dialog.tsx) membuka
  `AlertDialog` bersama sebelum menjalankan tindakan. Tombol Batal
  mendapat fokus awal; Escape dan Batal mengembalikan fokus. Selama
  tindakan berjalan, konfirmasi tidak dapat dijalankan ulang.
- Formulir, drawer, pratinjau Smart Import dan dampak Undo tetap memakai
  dialog yang sudah ada. Pratinjau HTML berbagi label navigasi dan aksi
  dengan React, serta memakai toast dan konfirmasi lamanya sampai modulnya
  dimigrasikan. HTML acuan tetap utuh.
- Komponen shadcn/ui menggunakan Radix UI dan Tailwind tanpa Preflight.
  [`src/styles/ui.css`](src/styles/ui.css) membaca token Flocktow dari
  `:root` dan `body.light`. Konfigurasi shadcn/ui ada di
  [`components.json`](components.json).

[Acuan Playwright tahap 6C.1](tests/ACUAN.md#tahap-6c1--komponen-uiux).

## Skill proyek dan retry Penjualan

- OpenCode mendeteksi `web-design-guidelines`, `vercel-react-best-practices`
  dari `vercel-labs/agent-skills` dan `shadcn` dari `shadcn-ui/ui` di
  [`.agents/skills`](../.agents/skills/). [`skills-lock.json`](../skills-lock.json)
  mencatat sumber dan versi upstream. Tidak ada dependensi aplikasi tambahan.
- Tahap 6F menambah delapan skill proyek dari
  [`jakubkrehel/skills`](https://github.com/jakubkrehel/skills):
  `better-interface`, `better-accessibility`, `better-layout`, `better-writing`,
  `better-typography`, `better-colors`, `better-ui`, dan `better-motion`.
  Sebelas skill proyek tercatat di lockfile. Gunakan data contoh saat
  meninjau layar dan jangan kirim data bisnis ke layanan peninjauan eksternal.
- Penyesuaian lokal [`shadcn/SKILL.md`](../.agents/skills/shadcn/SKILL.md):
  perintah otomatis `npx shadcn@latest info --json` dan izin Bash umum dihapus
  setelah [peringatan Socket](https://skills.sh/shadcn-ui/ui/shadcn/security/socket).
  Baca `components.json` lebih dulu. Tinjau perintah CLI, sumber registry dan
  perubahan berkas; contoh CLI menggunakan versi tetap `4.24.1` di proyek ini.
  Saat memperbarui skill, periksa kembali penyesuaian tersebut karena instalasi
  ulang dapat menimpa salinan lokal.
- [Migrasi retry](../supabase/migrations/20261227010000_sale_retry.sql)
  menangani dua batas unik saat membuat pesanan manual. Hanya UUID permintaan
  lengkap, bisnis, pelaku, sumber manual dan isi awal yang sama dapat memakai
  hasil lama. Lihat [bukti uji](tests/ACUAN.md#retry-penjualan-serentak) dan
  [prosedur Cloud](../supabase/cloud/README.md#10-retry-penjualan-dan-uji-transaksi).

## Pemasukan & Pengeluaran · Tahap 6D

Masuk sebagai Owner lalu buka `/keuangan`. **Arus Kas** menampilkan saldo
awal dan akhir, kas masuk/keluar, grafik harian, komposisi pengeluaran dan
mutasi. **Profitabilitas** membandingkan pendapatan dan beban dengan periode
sebelumnya yang sama panjang. Rincian laba dan sidebar memakai periode yang
sama. **Bulan terakhir data** mengikuti tanggal terakhir penjualan yang diakui,
biaya atau mutasi kas. Untuk membandingkan modul, pilih **Rentang custom**
yang sama di setiap halaman. Tanggal awal dan akhir termasuk dalam laporan.

| Sumber | Arus Kas | Profitabilitas |
|---|---|---|
| Penjualan manual / CSV Flocktow | Selesai dan lunas: penerimaan setelah diskon dan biaya platform sebagai dua mutasi terpisah bila nilainya ada. | Seluruh pesanan selesai, termasuk piutang, memakai tanggal pesanan, diskon, HPP historis dan biaya platform. |
| Shopee / TikTok Shop | Setiap pencairan neto atau penyesuaian nonnol memakai tanggal laporan dan harus cocok dengan pesanan bisnis, toko dan platform yang sama. | Aturan Smart Import: pesanan selesai serta retur dengan penghasilan. Penjualan bersih, refund, biaya efektif, potongan iklan dan HPP setelah konfirmasi unit layak jual mengikuti Penjualan. |
| Operasional | Hanya yang lunas. Iklan berasal dari `operating_expense_entries` satu kali. | Semua beban periode, termasuk tagihan belum dibayar. |
| Investasi & Aset | Harga perolehan keluar sekali pada tanggal beli. Metode **Tidak tercatat** karena skema aset tidak menyimpannya. | Hanya penyusutan periode, termasuk aset Nonaktif yang belum dihapus, sesuai laporan Investasi. |

- Saldo awal adalah total bersih mutasi sebelum periode, mulai dari Rp0.
  Saldo dapat negatif. `openingCash`, `cashExtras` dan nilai persediaan
  tidak masuk laporan. Penjualan manual/CSV dan biaya lunas mengikuti tanggal
  transaksi karena skema belum menyimpan tanggal pelunasan tersendiri.
- Laba sebelum pajak = omzet − HPP − biaya platform − operasional − penyusutan.
  Perhitungan memakai sen; tampilan dibulatkan ke rupiah. Kontribusi laba
  kotor per produk membagi omzet bersih menurut subtotal item, dengan
  pembulatan kumulatif agar totalnya cocok sampai sen terakhir.
- Cari referensi, deskripsi, kategori atau metode, lalu filter jenis dan
  kategori. Tabel mengurutkan halaman aktif (10 baris). **Ekspor Mutasi**
  mengunduh `flocktow_mutasi_kas.csv` dari seluruh hasil filter secara
  kronologis. KPI dan grafik tetap menghitung seluruh periode. Di tab
  Profitabilitas tombol ini mengekspor seluruh mutasi kas periode tersebut.
  Saat membuka CSV di spreadsheet, pilih tipe teks untuk kolom Referensi
  agar nomor panjang dan nol di depan tetap utuh.

### Pembacaan dan verifikasi 6D

[Kueri server](src/features/finance/queries.ts) memeriksa sesi, bisnis Owner
dan revisi impor. Penjualan, biaya, aset serta data marketplace dibaca
paralel, lalu akses dan revisi diperiksa kembali. Bisnis tanpa `import_settings`
tetap dapat membaca transaksi manual. Laporan tidak membaca contoh impor,
staging, katalog demo atau data HTML. Tidak ada migrasi SQL baru untuk 6D.

Rincian marketplace yang menunggu pesanan atau belum lengkap memunculkan
peringatan lintas periode. Kegagalan baca, hasil parsial/rangkap, sumber
beda bisnis, iklan yang tidak cocok atau perubahan revisi saat membaca
menutup laporan dan menonaktifkan ekspor. Batasnya 10.000 baris per sumber
dan Rp70 triliun untuk masing-masing total absolut kas dan komponen laba
termasuk nilai perolehan aset. Pembacaan beberapa sumber berlangsung lewat
permintaan terpisah. Setelah perubahan serentak, muat ulang untuk mencocokkan
angka. Sejak 6E, laporan disegarkan saat tab kembali aktif dan saat tab
Penjualan, Operasional, Investasi, Data Stok atau Absensi di browser yang
sama mengirim pemberitahuan perubahan.

Empat XLSX sintetis, 1–19 Desember 2026: kas masuk **Rp2.918.115**, keluar
**Rp2.000**, neto **Rp2.916.115**. Omzet Rp3.292.000 − HPP Rp1.936.000 −
biaya efektif Rp375.885 = **Rp980.115** sebelum operasional dan penyusutan.
Lihat [bukti otomatis dan 18 PNG](tests/ACUAN.md#tahap-6d--pemasukan--pengeluaran)
serta [penerimaan Cloud](../supabase/cloud/README.md#11-pemasukan--pengeluaran--tahap-6d).

## Dashboard dan rekonsiliasi laba · Tahap 6E

Di `/dashboard`, pilih periode lalu buka kartu **Laba Bersih** dengan klik
atau Enter. Drawer **Rekonsiliasi Laba dan Kas** menampilkan perhitungan
hingga sen. KPI dan sidebar tetap dibulatkan ke rupiah seperti di HTML.
**Lihat Keuangan** membuka Arus Kas; pilih **Profitabilitas** untuk
membandingkan beban dan hasil dengan periode sebelumnya.

- **Laba bersih sebelum pajak** = omzet − HPP historis − biaya platform
  efektif − beban operasional − penyusutan. **Saldo akhir** = saldo awal
  + kas masuk − kas keluar. Lihat [aturan 6D](#pemasukan--pengeluaran--tahap-6d)
  untuk piutang, retur, pencairan, iklan dan aset.
- Dashboard, Keuangan dan seluruh sidebar menggunakan `reportRange` dan
  `profitTotals`. **Bulan terakhir data** mengikuti tanggal terakhir pendapatan
  yang diakui, pengeluaran atau mutasi kas. Jika ketiganya kosong, gunakan
  bulan berjalan di Jakarta. Tabel masing-masing modul tetap mengikuti
  tanggal data modul tersebut. Pilih **Rentang custom** untuk membandingkan
  tanggal yang persis sama. Pencarian, filter tabel dan pagination tidak
  mengubah laba sidebar.
- Grafik membandingkan omzet dan profit kotor harian, mingguan atau bulanan.
  Pengiriman dan platform membuka Penjualan dengan filter terkait. Peringkat
  lima produk menggunakan kuantitas atau porsi omzet setelah diskon/refund.
  Rincian produk memakai katalog aktif bisnis dan maksimal delapan mutasi
  terbaru. **Edit** membuka Data Stok setelah pencocokan ID produk.
- **Marketing Campaign dan Ringkasan Marketing** tetap memakai contoh,
  periode contoh untuk **Bulan terakhir data**, serta referensi biaya contoh.
  Filter, editor, metrik dan ROAS tetap tersedia. Perubahan tersimpan di
  browser per akun. Nilai *spend* dan *attributed revenue* tidak masuk ke
  laporan bisnis. Biaya iklan dari Smart Import tetap masuk sekali melalui
  Operasional.

`ownerReport` membaca lewat sesi Owner dan memeriksa ulang akses serta
revisi impor. Halaman dan sidebar berbagi pembacaan awal selama satu render.
Sidebar menerima ringkasan harian, dasar penyusutan dan tanggal kas terakhir.
Dashboard menerima rincian yang diperlukan untuk grafik dan peringkat, tanpa
nama pelanggan, nomor pesanan atau catatan mutasi stok. Saat kembali ke tab
atau menerima pemberitahuan perubahan dari tab lain, aplikasi membaca ulang
dengan sesi tab tersebut.

Jika sumber laporan gagal, Dashboard menyediakan **Coba lagi**
dan laba sidebar menampilkan `—`. Modul lain tetap dapat dipakai bila
sumbernya sendiri tersedia. Peringatan terpisah menandai rincian pencairan
yang masih kurang atau katalog yang tidak lengkap. Batas pembacaan 6D tetap
berlaku. Tidak diperlukan migrasi SQL untuk 6E.

[Pengujian sintetis dan acuan visual](tests/ACUAN.md#tahap-6e--dashboard-dan-rekonsiliasi-laba)
· [Pemeriksaan sesi Owner Cloud](../supabase/cloud/README.md#12-dashboard-dan-rekonsiliasi-laba--tahap-6e)

## Login dan bahasa antarmuka · Tahap 6F

[Halaman masuk](src/app/%28auth%29/login/page.tsx) mengikuti
[mockup pertama](../references/Flocktow-Login-Animations1.html). Panel kiri
56% untuk Wave dan Galaxy, 59% untuk Bars sesuai mockup kedua. Posisi
formulir tetap dan lebarnya maksimal 430 px. Pada layar hingga 960 px,
semua mode memakai lebar penuh agar formulir tetap di tempat saat mode
berganti. Halaman ini selalu
gelap. Setelah masuk, aplikasi menggunakan kembali tema dan periode yang
tersimpan. Font [Inter](src/features/auth/Inter-OFL.txt) disajikan dari
proyek. Tombol **Lihat** dan **Sembunyikan** memakai ikon Material Symbols
`visibility` dan `visibility_off`. Autocomplete, pencegahan pengiriman
ganda, pengalihan menu, serta pemberitahuan antartab tetap berlaku.

- [Pemilih animasi](src/features/auth/login-visual.tsx) mulai di **Wave**.
  Saat fokus di pilihan animasi, gunakan panah kiri/kanan atau angka 1–3.
  **Auto** berganti setiap delapan detik dan berhenti jika pengguna
  memilih sendiri. **Jeda** menghentikan gerak dan hitung waktu. Tab
  tersembunyi juga menjeda keduanya. Preferensi pengurangan gerak
  menampilkan gambar diam sampai pengguna memilih Putar atau Auto.
- Sakelar **Animasi** di kanan atas panel menghentikan dan menyembunyikan
  animasi, Auto, pilihan mode dan Jeda/Putar. Saat dinyalakan kembali,
  mode terakhir muncul dengan Auto nonaktif. Isian formulir tetap ada.
  Saat halaman dimuat ulang, sakelar kembali menyala.
- [Canvas](src/features/auth/scene.ts) menggambar Wave dan Galaxy dari
  mockup pertama. Bars mengadaptasi kisi 12 × 8 dan proyeksi Grafik 3D dari
  [mockup kedua](../references/Flocktow-Login-Animations2.html). Bars
  mengikuti setiap frame browser. Gerak kursor mengikuti selang waktu
  antarframe agar responsnya konsisten pada layar 60 Hz ke atas. Warna dan
  gradien menyimulasikan pencahayaan, sehingga hasilnya bisa berbeda dari
  WebGL. Tidak ada Three.js atau CDN di login. Jika Canvas gagal,
  formulir tetap berfungsi dengan latar statis.
- Tujuh menu Owner memakai **Menu utama**, **Keluar**, **Muat ulang** atau
  **Coba lagi** sesuai konteks. Pesan konflik dan kesalahan file menjelaskan
  apa yang perlu diperiksa. Nama fitur, istilah laporan dan nama kolom
  file tetap dipertahankan. Teks [pratinjau HTML](src/features/preview/controls.ts)
  disesuaikan setelah pemeriksaan sumber dan penggantian ikon.
- **Smart Import** menyimpan riwayat marketplace setelah konfirmasi tanpa
  mengubah stok fisik. **CSV Flocktow** mengurangi stok penjualan selesai;
  Undo mengembalikannya lewat mutasi baru. Pratinjau HTML dan Marketing
  menggunakan penyimpanan browser. Lampiran Operasional hanya ditampilkan
  selama formulir terbuka. Tidak ada migrasi atau penghapusan data lama.

[Pengujian dan tinjauan antarmuka 6F](tests/ACUAN.md#tahap-6f--login-dan-bahasa-antarmuka).

## Beberapa shift per Host · Tahap 6G.1

Langkah pertama [Mode Host](../FLOCKTOW_HANDOFF.md#tahap-6g--mode-host). Satu
host bisa bekerja beberapa kali sehari, misalnya 13.00–16.00 di studio lalu
19.00–22.00 dari rumah. Setiap shift punya hari, jam, lokasi dan catatan
absensi sendiri. Pencatatan masih dilakukan Owner.

- **Kelola Host → Tambah Shift.** Maksimal 21 shift per host dan 10.000 shift
  per bisnis. Shift baru menyalin hari dan lokasi dari shift terakhir; jamnya
  perlu diisi. Shift boleh bersambung tetapi tidak boleh bertumpuk, termasuk
  shift malam dengan hari berikutnya dan Minggu malam dengan Senin. Pesan
  kesalahan menyebut nomor kedua shift.
- **Lokasi** berisi Studio atau Rumah. Di tabel hanya **Rumah** yang diberi
  tanda. Jadwal yang sudah ada menjadi Studio saat migrasi dan bisa diubah
  Owner. Absensi sebelum 6G.1 tidak memiliki lokasi, sehingga kolomnya kosong
  di CSV. Lokasi pada absensi mengikuti shift saat dicatat.
- **Catat Absensi** membuka host pertama yang shift hari ininya belum dicatat.
  Shift yang sudah dicatat tetap terlihat tetapi tidak bisa dipilih. Jam yang
  sudah dicatat pada suatu tanggal tidak dapat dicatat lagi, walaupun jadwalnya
  kemudian diubah. Gunakan **Koreksi** untuk memperbaikinya.
- **Perubahan dari tab lain.** Formulir memakai jadwal saat dibuka. Jika shift
  yang sama telanjur dicatat atau jadwalnya berubah, penyimpanan ditolak dan
  tidak dialihkan ke shift lain.
- Menyimpan **Kelola Host** mengganti seluruh jadwal host tersebut. Jadwal
  sebelumnya tersimpan di `host_attendance_changes`, dan absensi yang sudah
  ada mempertahankan jam serta lokasinya.

[Aturan bersama](src/features/attendance/time.ts) memeriksa tumpang tindih di
browser dan Server Action. [Migrasi](../supabase/migrations/20270101000000_multi_shift.sql)
memeriksanya lagi di database dalam transaksi yang sama. Gaya formulir shift
ada di `src/styles/attendance.css`; `flocktow.css` tetap sama dengan CSS HTML.
Lihat [bukti pengujian](tests/ACUAN.md#tahap-6g1--beberapa-shift-per-host) dan
[pemasangan di Cloud](../supabase/cloud/README.md#13-beberapa-shift-per-host--tahap-6g1).

## Akun Host · Tahap 6G.2

### Dari dashboard Owner

1. Buka **Absensi Host → Kelola Host → Daftar Host**. Pada baris Host aktif,
   pilih **Akun**. Masukkan email yang benar dan belum dipakai akun lain, lalu
   pilih **Buat Akun**. Owner utama dan tambahan punya wewenang yang sama.
2. Periksa nama dan email di **Data Masuk Host**. Gunakan **Salin Data Masuk**
   lalu sampaikan lewat jalur pribadi. Kata sandi sementara hanya ditampilkan
   saat itu. Tidak ada undangan email. Jika sedang memakai `localhost`, alamat
   yang disalin hanya bisa dibuka di komputer itu. Untuk HP gunakan origin
   HTTPS pratinjau yang telah disetujui.
3. Buka **Akun** lagi untuk melihat status dan waktu masuk terakhir. Jika kata
   sandi hilang, pilih **Atur Ulang Kata Sandi**. Semua sesi Host lama ditutup
   dan Host harus memilih kata sandi baru lagi. Jika status **Atur ulang belum
   selesai**, tunggu satu menit, buka kembali dialog dan ulangi bila perlu.
4. **Cabut Akses** menutup akses data lebih dulu. Profil, jadwal, absensi dan
   audit tetap tersimpan. Email bisa digunakan lagi untuk membuat akun baru.
   Jika Auth belum dapat dihubungi, aplikasi menampilkan peringatan. Sesudah
   layanan pulih, pembuatan ulang dengan email itu di bisnis yang sama dapat
   membersihkan akun lama. Jika hanya ingin menonaktifkan sementara, gunakan
   **Edit** dan ubah status Host.

Tanpa migrasi 6G.2, hanya dialog **Akun** yang belum dapat digunakan. Tanpa
kunci server, pembuatan dan reset tidak tersedia, tetapi akses database masih
bisa dicabut. Jika jawaban server hilang, periksa status akun sebelum mengulang.
Jika akun sudah tercatat dan sandi belum diterima, gunakan **Atur Ulang Kata Sandi**.

### Masuk sebagai Host

Gunakan `/login` yang sama. Akun Host diarahkan ke `/host`, termasuk saat
membuka tautan menu Owner. Pada login pertama atau sesudah reset, masukkan
kata sandi pribadi dua kali (minimal 8 karakter, maksimal 72 byte UTF-8).
Jadwal baru terbuka setelah kata sandi diganti. **Shift Hari Ini** mengikuti
WIB dari waktu server, termasuk shift kemarin yang belum selesai melewati
tengah malam. Menu **Jadwal** menampilkan jam dan lokasi setiap shift.
Halaman membaca ulang status dan jadwal saat tab kembali aktif.

Check-in dan check-out ada di [tahap 6G.3](#absen-mandiri-dan-qr-studio--tahap-6g3).
Sesi live dan riwayat pribadi ada di [tahap 6G.4](#sesi-live-riwayat-dan-pantauan--tahap-6g4).
Belum ada perhitungan gaji.

[Pengujian 6G.2](tests/ACUAN.md#tahap-6g2--akun-host) ·
[Pemasangan dan pemeriksaan akses di Cloud](../supabase/cloud/README.md#14-akun-host--tahap-6g2)

## Absen mandiri dan QR studio · Tahap 6G.3

Host check-in dan check-out sendiri di `/host`. Shift **Studio** memerlukan
pindaian QR dari layar studio, sedangkan shift **Rumah** cukup tombol. Tidak
ada GPS atau selfie.

### Layar studio (Owner)

1. Buka **Absensi Host → Kelola Host → Kelola Layar QR**. Isi **Nama Layar**
   (misalnya *Studio lantai 1*) dan email yang belum dipakai akun lain, lalu
   **Buat Layar**.
2. Di perangkat studio (tablet, komputer atau ponsel lama), masuk dengan email
   dan kata sandi dari **Data Masuk Layar**. Kata sandi hanya tampil sekali.
3. Biarkan halaman **Layar Studio** terbuka. Akun ini hanya menampilkan QR dan
   tidak bisa membuka data bisnis. Maksimal 10 layar aktif per bisnis.
4. Jika perangkat hilang atau kata sandi lupa, pilih **Cabut**, lalu buat
   layar baru.

QR berganti setiap 30 detik dan diterima paling lama 90 detik. Jika koneksi
perangkat layar terputus, kode lama disembunyikan sampai tersambung lagi.
Alamat di dalam QR mengikuti `FLOCKTOW_APP_URL`. Di `localhost`, ponsel tidak
bisa membukanya. Uji dengan ponsel memerlukan origin HTTPS.

### Check-in dan check-out (Host)

- **Studio:** scan QR dengan kamera bawaan ponsel, buka tautannya, masuk bila
  diminta, lalu tekan **Check-in** atau **Check-out**. Satu pindaian untuk satu
  tindakan.
- **Rumah:** buka `/host` lalu tekan tombol.
- **Warna status:** kuning berarti perlu scan QR dulu, hijau berarti tombol
  **Check-in** siap ditekan, ungu berarti sedang bekerja.
- Check-in dibuka 30 menit sebelum shift sampai shift selesai. Lebih dari 5
  menit setelah shift mulai ditandai terlambat. Jam dicatat dengan waktu server.
- Shift sesudah tengah malam muncul begitu check-in-nya dibuka, dengan tanda
  **Dimulai esok hari**.

### Perlu Koreksi

Check-out diterima sampai **2 jam** setelah shift selesai. Jika Host sudah
check-in di shift berikutnya, catatan lama tidak bisa ditutup lagi sesudah
shiftnya selesai. Catatan seperti itu berstatus **Perlu Koreksi**: jamnya tidak
dihitung, Host diberi tahu, dan shift berikutnya tetap bisa dimulai. Owner
mengisi jam yang benar lewat **Koreksi** beserta alasannya. Filter status
**Perlu Koreksi** menampilkan semua catatan seperti itu tanpa dibatasi periode.

Pencatatan oleh Owner mengikuti aturan yang sama: jam masuk boleh 30 menit
sebelum shift, juga sebelum tengah malam, dan catatan terbuka yang shiftnya
sudah selesai tidak menghalangi shift berikutnya.

[Pengujian 6G.3](tests/ACUAN.md#tahap-6g3--absen-mandiri-dan-qr-studio) ·
[Pemasangan dan pemeriksaan akses di Cloud](../supabase/cloud/README.md#15-absen-mandiri-dan-qr-studio--tahap-6g3)

## Sesi live, riwayat dan pantauan · Tahap 6G.4

Sesi live dicatat sendiri oleh Host dan selalu berada di dalam jam kerjanya.
Flocktow belum tersambung ke TikTok, Shopee atau Instagram, jadi sesi tidak
dimulai atau berakhir otomatis saat siaran.

### Halaman Host

`/host` punya tiga menu di bagian bawah:

- **Beranda:** shift hari ini, durasi kerja yang berjalan dan kartu **Sesi Live**.
- **Jadwal:** jadwal mingguan.
- **Riwayat:** hari kerja, jam kerja, jumlah dan durasi sesi live serta
  keterlambatan untuk bulan ini, bulan lalu, 7 hari terakhir atau tanggal
  pilihan. Ketuk satu shift untuk melihat jam dan daftar sesinya. Host hanya
  melihat datanya sendiri dan tidak bisa mengubahnya.

### Mencatat sesi live (Host)

1. Sesudah check-in, pilih platform (awalnya platform utama Host), isi catatan
   bila perlu, lalu tekan **Mulai Live**. Studio dan Rumah cukup tombol.
2. Penghitung mengikuti waktu server dan tetap berjalan walau halaman ditutup.
3. Tekan **Akhiri Live**. Catatan masih bisa diubah saat mengakhiri.

Satu shift boleh memiliki beberapa sesi, tetapi tidak bersamaan. Jika dua HP
menekan **Mulai Live** serentak, hanya satu sesi yang tercatat. Check-out baru
bisa dilakukan setelah sesi diakhiri. Waktu disimpan per menit seperti jam
kerja, jadi sesi paling cepat bisa diakhiri pada menit berikutnya.

### Pantauan Live (Owner)

Buka **Absensi Host → Pantauan Live**. Tampilan lama tetap ada di tab
**Dashboard Admin**.

- **Sedang Bekerja** menampilkan Host, lokasi, platform, status dan durasi yang
  berjalan. Selama tab ini terbuka, halaman memeriksa perubahan setiap 15 detik.
  Data dibaca ulang hanya bila ada yang berubah.
- **Riwayat Sesi Live** mengikuti periode di bagian atas dan tanggal mulai
  shift. Tersedia filter Host, platform dan status, serta **Ekspor Sesi** (CSV).
- **Detail** menampilkan catatan dan riwayat koreksi. **Koreksi Sesi**
  mengubah jam, platform atau catatan dengan alasan. Jam di luar jam kerja atau
  bertumpang tindih dengan sesi lain ditolak. Sesi yang sudah selesai tidak
  bisa dibuka lagi.

### Lupa mengakhiri

Jika absensinya **Perlu Koreksi**, sesi yang masih terbuka ikut **Perlu Koreksi**
dan durasinya belum dihitung. Shift berikutnya tetap bisa dimulai.

1. Di **Pantauan Live**, pilih status **Perlu Koreksi** dan lengkapi jam selesai
   sesinya.
2. Di **Dashboard Admin**, lengkapi check-out. Jam kerja yang tidak mencakup
   semua sesi live ditolak.

Belum ada tombol untuk menghapus sesi. Karena itu absensi yang sudah memiliki
sesi live tidak bisa diubah menjadi **Izin** atau **Tidak Hadir**.

[Pengujian 6G.4](tests/ACUAN.md#tahap-6g4--sesi-live-riwayat-dan-pantauan) ·
[Pemasangan di Cloud](../supabase/cloud/README.md#16-sesi-live-dan-pantauan--tahap-6g4)

## Cakupan dan berkas

- `src/app/`, `src/features/auth/`, `src/proxy.ts`, `src/lib/supabase/`:
  login, logout, cookie HttpOnly, penyegaran sesi, pengecekan `getUser()` per
  permintaan dan dukungan URL lama. Perubahan sesi diberitahukan ke tab lain.
  Login serta akses inventaris dan penjualan melewati Next.js. Klien browser
  terpisah, tanpa persistensi, digunakan untuk menguji izin publik Data API.
  `next.config.ts` menonaktifkan pencatatan argumen Server Functions dan cache
  respons saat kode diperbarui di mode pengembangan.
- `src/app/(dashboard)/stok/`, `src/features/inventory/`: pemuatan bisnis,
  produk dan mutasi sesuai RLS. Katalog diambil per 1.000 baris, dengan batas
  10.000 per tabel. Pencarian, filter, pengurutan per halaman, CSV, barcode USB
  (input + Enter), simulasi scan, formulir dan drawer mengikuti `../index.html`.
  Daftar menampilkan 30 mutasi terbaru, drawer menampilkan delapan per produk.
  Server memvalidasi input dengan Zod, memeriksa ulang bisnis dan ketersediaan
  katalog, mengedit kolom master atau memanggil satu RPC. Stok tidak diubah
  lewat edit master. Bila respons penyimpanan hilang, periksa riwayat sebelum
  mengulang. RPC asli tidak memiliki kunci idempotensi untuk permintaan terpisah.
- `src/app/(dashboard)/penjualan/`, `src/features/sales/`: katalog bisnis yang
  sama dengan Data Stok, daftar pesanan manual, detail, tambah, edit, pembatalan,
  status pengiriman/pembayaran, empat KPI, pencarian, filter dan ekspor CSV.
  Server membaca pesanan beserta rincian dan versi dalam satu kueri per halaman
  PostgREST. Rincian tidak lengkap, katalog gagal, atau akun tanpa bisnis
  memblokir formulir. Batas lokal: 10.000 pesanan manual/CSV dan 100 baris per
  pesanan. Filter periode, pencarian dan pagination diterapkan di browser.
- `src/features/smart-import/`, `src/workers/import.worker.ts`,
  `src/app/api/import/`: pembacaan file, pemetaan, pratinjau, rekonsiliasi,
  pengiriman per bagian dan konfirmasi. Penjualan menampilkan pesanan impor
  bersama pesanan manual, dengan filter sumber, status dan detail biaya.
  `csv.ts` dan `csv-dialog.tsx` menyediakan template, pemetaan, validasi dan
  konfirmasi CSV Flocktow dengan pemotongan stok melalui RPC transaksi.
- `src/features/import-history/`: riwayat Supabase per bisnis, 10 kelompok
  per halaman, rincian file/nomor transaksi, pratinjau dampak, konflik dan
  konfirmasi Undo. Server Actions memvalidasi Owner dan input, lalu memakai
  RPC serta bukti pembatalan persisten untuk pemulihan respons yang hilang.
- `src/components/table.tsx`, `src/lib/csv.ts`: pengurutan pada halaman aktif,
  10 baris per halaman dan ekspor seluruh hasil filter. CSV manual memakai
  kolom HTML lama: satu baris per item, diskon dan biaya tingkat pesanan
  diulangi pada setiap baris. Hitung keduanya sekali per nomor pesanan.
  Format ini tidak memuat status transaksi, sehingga ekspor hanya mencakup
  pesanan selesai. Hasil berisi transaksi marketplace memakai format laporan
  terpisah dengan toko, ID eksternal, status dan total sekali per pesanan.
- `src/components/`, `src/lib/`: sidebar, topbar, tema, periode, notifikasi,
  toast, dialog, drawer dan format Indonesia. `src/styles/flocktow.css`
  berasal dari `../index.html` melalui `scripts/extract-styles.mjs`.
- `src/features/dashboard/`: kueri bisnis, ringkasan sidebar, KPI, grafik SVG,
  pengiriman, platform, produk dan rekonsiliasi. Tabel Marketing menggunakan
  TanStack Table, formulir campaign menggunakan React Hook Form dan Zod.
  `demo.ts` memisahkan contoh Marketing dari transaksi pratinjau demo.
- `src/features/expenses/`, `src/features/assets/`, `src/features/attendance/`: kueri bisnis Owner,
  Server Actions, validasi, pencatatan, laporan dan CSV per modul.
- `src/features/attendance/account-actions.ts`, `src/lib/supabase/admin.ts`:
  pengelolaan akun Host dan layar dengan JWT Owner untuk database dan Auth Admin
  khusus server. `src/app/host/`, `src/features/host/`: penggantian kata sandi,
  jadwal, riwayat pribadi, absen mandiri dan kartu sesi live. `src/app/layar/`,
  `src/features/screen/`: halaman Layar Studio dan kode QR yang digambar di server.
- `src/features/live/`: model, koreksi dan tab Pantauan Live.
  `src/app/(dashboard)/absensi/pantauan/` hanya mengembalikan penanda perubahan
  terakhir kepada Owner, tanpa data bisnis.
- `src/app/(dashboard)/keuangan/`, `src/features/finance/`: pembacaan bisnis
  aktif, penyusunan mutasi dan laba, dua tab laporan, filter dan ekspor.
  `src/components/line-chart.tsx` dipakai bersama Dashboard.
- `src/app/[menu]/route.ts`, `src/features/preview/legacy.ts`: Operasional,
  Investasi, Keuangan dan Absensi hanya memakai HTML dalam mode demo.
  **Riwayat Import**, **CSV Flocktow** dan **Smart Import** untuk bisnis
  tanpa `import_settings` membuka `/pratinjau-impor` dengan `?buka=riwayat`,
  `?buka=csv` atau `?buka=impor`. Impor dan Undo di pratinjau HTML hanya
  memengaruhi demo lokal per akun. **Kembali ke Penjualan Supabase** membuka
  daftar bisnis. Dalam mode demo Tahap 1, `/penjualan` tetap membuka HTML
  lewat penulisan ulang URL di proxy.
- `package.json`, `pnpm-lock.yaml` dan konfigurasi di `web/` mengunci perangkat
  build dan pengujian. Lihat [bukti Tahap 0](tests/ACUAN.md) dan
  [roadmap](../FLOCKTOW_HANDOFF.md).

Pratinjau memeriksa SHA-256 berkas acuan sebelum mengambil CSS dan logika UI.
Konfigurasi proyek, klien Supabase dan CDN dikeluarkan dari respons. Kebijakan
`connect-src 'none'` memblokir permintaan data dari halaman pratinjau.
Bila referensi hilang atau berubah, rute terkait mengembalikan HTTP 503.
Biarkan kedua HTML di lokasi aslinya, di luar `public/`. Empat XLSX sintetis
ada di `../backup/example-csv/`.

Preferensi memakai `flocktow_theme` dan `flocktow_period`. Rentang tanggal,
campaign dan transaksi demo memakai prefiks `flocktow_stage2_<id>_` per akun
uji atau `flocktow_stage1_` untuk regresi demo. Reset hanya memulihkan demo
dan periode. Produk serta pesanan Supabase tidak disimpan di `localStorage`. Kunci lama
`flocktow_business_dashboard_v1_user_<id>` tidak diakses. Pengujian HTML asli
menonaktifkan jaringan dan mengganti konfigurasi dalam memori; jangan membuka
HTML asli secara langsung karena bisa menghubungi proyek aktif.

## Verifikasi Tahap 1

Pada instalasi baru, siapkan Chromium dengan `pnpm exec playwright install chromium`.
`pnpm typecheck` membuat tipe rute Next.js sebelum menjalankan `tsc --noEmit`.

```sh
pnpm exec eslint .
pnpm typecheck
pnpm exec vitest run
pnpm build
pnpm exec playwright test
```

Playwright menjalankan hasil build di `127.0.0.1:3210` dan menutupnya setelah
tes. Setiap tes menggunakan konteks browser baru. `pnpm test:reference`
memeriksa ulang HTML lama tanpa menjalankan Next.js. `pnpm test:e2e` menguji
aplikasi setelah build. Acuan Windows tersimpan di `tests/baselines/win32/`.
Jangan perbarui acuan dari aplikasi hasil migrasi.

Hasil lokal pada 21 Desember 2026, branch `development`, basis `bef2f3d`:

| Pemeriksaan | Hasil |
|---|---|
| Instalasi lockfile, ESLint, TypeScript strict, `next build` | Lulus |
| Vitest | 10/10, termasuk CSS asli, KPI dan penyusutan tiga bulan |
| Playwright Chromium | 44/44: 19 untuk HTML acuan dan 25 untuk aplikasi serta navigasi pratinjau |
| Visual | 25/25 acuan sesuai pada Windows, dua tema, tiga ukuran layar |
| Server pengembangan | Login → Dashboard → Penjualan → Dashboard berhasil |

Pengujian visual memakai `maxDiffPixels: 0`. Ambang warna `0` berlaku pada
19 gambar, termasuk seluruh halaman login dan dashboard awal. Enam keadaan
setelah interaksi memakai ambang `0.01`: login gagal, notifikasi, pengaturan,
periode kosong, tambah dan detail campaign. Pemeriksaan RGB menemukan perubahan
pembulatan hingga satu tingkat per kanal pada tepi yang digambar ulang.

Pada November 2026, 26 pesanan menghasilkan omzet Rp7.064.000, HPP Rp3.819.000,
laba kotor Rp3.245.000, dan laba bersih −Rp6.213.062. Uji tambahan memasukkan
empat XLSX sintetis lewat **parser HTML lama** setelah mengedit satu campaign.
Dashboard membaca 18 pesanan yang diakui dan omzet Rp3.292.000. Nilai laba
bersih sama di Penjualan, Data Stok, dan Dashboard. Undo mengembalikan transaksi
awal, mempertahankan edit campaign, dan menyimpan riwayat pembatalan. Periode
tetap sesuai saat halaman dimuat ulang setelah impor maupun Undo. Uji ini
tidak melibatkan transaksi server.

## Verifikasi Tahap 2

Jalankan di `web/` ketika `start:local` dan `dev:local` berhenti:

```sh
pnpm exec eslint .
pnpm typecheck
pnpm exec vitest run
pnpm build
pnpm exec playwright test
pnpm test:db
pnpm test:local
```

`test:db` menjalankan pgTAP melalui `psql`. `test:local` mengulang pgTAP
di klaster sementara baru, lalu menjalankan Playwright pada hasil build di
`127.0.0.1:3211`. Kedua perintah menghapus klaster setelah selesai.
Docker dan Podman tidak tersedia di mesin uji ini. Perintah Supabase CLI
`test db` membutuhkan kontainer untuk menjalankan tes. Pengujian lokal
memakai file SQL pgTAP yang sama. Detail versi dan pembuatan ulang tipe
ada di [supabase/README.md](../supabase/README.md).

Hasil lokal pada 22 Desember 2026, branch `development`, basis `e0f6642`,
migrasi `20261222000000_inventory.sql`:

| Pemeriksaan | Hasil |
|---|---|
| Lockfile, ESLint, TypeScript strict, `next build` | Lulus |
| Vitest | 19/19, termasuk konfigurasi lokal, validasi, pemetaan data, status dan CSV |
| Playwright HTML dan demo | 51/51: 25 tes HTML acuan dan 26 tes aplikasi |
| Playwright dengan Supabase lokal | 16/16, termasuk pemeriksaan langsung melalui Data API |
| pgTAP | 32/32, termasuk izin tabel, RLS, dua RPC dan rollback |
| Visual Chromium Windows | [43/43 acuan](tests/ACUAN.md#tambahan-tahap-2--data-stok), termasuk 18 untuk stok, dua tema dan tiga ukuran |
| `start:local` | Login → `/stok` → muat ulang berhasil di port 3001 |
| `dev:local` di salinan sementara | Login → stok masuk 3 → muat ulang: 18 unit dan empat mutasi. Email, kata sandi dan alasan mutasi tidak muncul di terminal Next.js. |

### Skenario penerimaan

- Login dari `/stok`, muat ulang, pembaruan sesi dengan waktu kedaluwarsa
  lokal yang disimulasikan, logout dan pergantian akun di dua tab. Cookie
  demo tidak memberi akses ke inventaris Supabase.
- Akses bisnis, produk, mutasi, edit master dan kedua RPC diuji dengan dua
  Owner. Form tambah milik A yang tertinggal ketika sesi berubah ke B
  ditolak tanpa menulis ke kedua bisnis. Akun tanpa bisnis hanya
  mendapat pesan kesalahan di Data Stok.
- Pembuatan produk dengan stok 9 menghasilkan satu mutasi awal. Edit nama
  dan HPP mempertahankan saldo dan riwayat. Dua submit beruntun dari formulir
  yang sama menghasilkan satu penyesuaian −4, saldo 9 → 5, dengan pelaku,
  alasan dan referensi yang benar. Pengurangan 6 ditolak tanpa perubahan.
  Stok masuk 6 menghasilkan satu mutasi 5 → 11.
- Pada uji terpisah, dua permintaan bersamaan masing-masing mengurangi 4
  dari 5 unit. Satu berhasil, satu ditolak, saldo akhir 1 dan satu mutasi
  penyesuaian tercatat.
- Saat pembacaan produk mengembalikan HTTP 503 dengan Auth dan RPC tetap
  tersedia, formulir lama ditutup dan penambahan produk dinonaktifkan.
  Setelah koneksi pulih, **Coba Refresh Supabase** memuat kembali 15 unit
  dan tiga mutasi awal.

### Batas pengujian dan pemulihan

Hanya stack lokal dengan akun sintetis yang diuji. Belum ada verifikasi
Supabase hosted, konfigurasi Docker, pemindaian perangkat fisik atau rilis.
Pemindaian barcode diuji dengan masukan keyboard dan Enter. Kedua HTML,
SQL arsip, empat XLSX, CSS aplikasi dan data pengguna tetap di tempatnya.
Untuk mengakhiri uji, hentikan proses lokal. Untuk meninjau Tahap 1, jalankan
mode demo atau gunakan salinan Git `e0f6642` terpisah. Tidak ada perubahan
database produksi yang perlu dipulihkan.

## Verifikasi Tahap 3

Basis `development` di `eccb1f9`, 22 Desember 2026. Gunakan salinan terpisah
dari sumber kerja beserta `../supabase/`, `../index.html`, `../references/`
dan `../backup/example-csv/` bila ada `start:local` yang masih dipakai.
Jangan salin `.env.local`, `.next` atau `node_modules`. Jalankan dari `web/`
dengan Chromium Playwright sudah terpasang:

```sh
pnpm install --frozen-lockfile
pnpm exec eslint .
pnpm typecheck
pnpm exec vitest run
pnpm build
pnpm exec playwright test
pnpm test:db --alternate
pnpm test:local --alternate
```

Opsi `--alternate` memilih port lokal `54321`–`54324`. Jalankan kedua
perintah tersebut bergantian. Masing-masing membuat klaster kosong, memuat
migrasi inventaris lalu `20261222010000_sales.sql` dan seed, serta menghapus
klaster saat selesai. Playwright memakai `3210` untuk demo dan `3211` untuk
aplikasi Supabase. Pada pengujian Windows, instalasi offline memakai store
pnpm yang sudah terisi. Next.js mengabaikan `package-lock.json` di direktori
home di luar salinan uji.

### Penjualan manual

- Di `sales@example.invalid`, pilih **Bulan terakhir data** atau rentang
  yang mencakup 19 Desember 2026. Daftar awal berisi dua pesanan, omzet
  Rp139.000, HPP Rp128.000, laba kotor Rp11.000 dan margin 7,9%. Periode
  terbaru Penjualan mengikuti pesanan bisnis. Dashboard dan laba sidebar
  memakai periode Keuangan. Tanggal custom dibagi per akun.
- Pilihan standar **Semua status** mengikuti daftar pesanan selesai di HTML.
  Gunakan **Draft** atau **Batal** untuk membuka riwayat tersebut secara
  terpisah. Kedua status ini tidak menambah omzet atau HPP. Pembatalan
  bersifat final. Profit kotor adalah subtotal dikurangi diskon dan HPP;
  biaya platform ditampilkan terpisah. Perhitungan memakai satuan 0,01 rupiah.
- Contoh uji dua SKU: saldo 9 dan 2. Permintaan 2 dan 3 unit ditolak seluruhnya.
  Menyimpan 2 dan 1 unit mengubah saldo menjadi 7 dan 1. Edit SKU pertama
  menjadi 3 unit mengubah saldo menjadi 6 dan 1. Pembatalan memulihkan 9 dan 2.
  Perubahan HPP master Rp32.000 → Rp37.000 hanya berlaku pada baris baru.
- Satu formulir tambah memakai satu UUID permintaan. Jika respons hilang,
  ulangi isi yang sama tanpa menutup formulir atau periksa daftar dan mutasi
  sebelum membuka formulir baru. Edit dan pembatalan yang berkonflik dengan
  perubahan di tab lain ditolak. Muat ulang dan periksa versi terkini.
- Impor empat XLSX dan Undo di pratinjau memeriksa 24 pesanan dan laba
  Rp980.115. Pengujian membandingkan pesanan, item, produk dan mutasi
  Supabase sebelum impor, sesudah impor dan sesudah Undo. Parser masih
  berasal dari HTML Smart Import pada pengujian Tahap 3.

### Hasil dan pemulihan Tahap 3

| Pemeriksaan | Hasil lokal |
|---|---|
| Instalasi dengan lockfile, ESLint, TypeScript strict, `next build` | Lulus |
| Vitest | 25/25, termasuk enam tes perhitungan, validasi, periode dan CSV Penjualan |
| Playwright HTML dan demo | 57/57: 31 skenario HTML dan 26 skenario aplikasi |
| Playwright Supabase lokal | 36/36: 16 Auth/inventaris dan 20 Penjualan |
| pgTAP | 86/86: 32 inventaris dan 54 penjualan, lulus juga pada klaster kedua |
| Chromium Windows | [59/59 acuan](tests/ACUAN.md#tambahan-tahap-3--penjualan), termasuk 16 Penjualan, dua tema dan tiga ukuran |

Uji integrasi mencakup respons HTTP 503 setelah transaksi berhasil, submit
ganda, edit dan pembatalan bersamaan, dua keranjang dengan urutan SKU
berlawanan, penolakan akses lintas Owner, pergantian akun, tab lama,
produk nonaktif serta kegagalan pembacaan katalog. Uji visual memerlukan
kecocokan dengan ambang warna nol untuk seluruh tampilan awal dan halaman
penuh. Perbedaan pembulatan Chromium dan batas pengulangan dicatat di
[acuan visual](tests/ACUAN.md#perbandingan-chromium-windows).

Pengujian hanya memakai akun sintetis, Auth dan PostgREST lokal serta
PostgreSQL sementara di Windows. Supabase hosted, Docker, scanner fisik,
migrasi pengguna dan deployment belum diuji. Untuk meninjau Tahap 2, gunakan
salinan Git `eccb1f9` dan klaster kosong terpisah dengan migrasi dan seed
dari revisi tersebut. Jangan memakai ulang klaster eksperimen atau menurunkan
versi skema yang menyimpan data. Tidak ada perubahan produksi untuk dipulihkan.

## Verifikasi Tahap 4

### Mencoba Smart Import

1. Masuk sebagai `import@example.invalid`. Di **Penjualan → Smart Import**,
   pilih empat XLSX dari [backup/example-csv](../backup/example-csv/).
   **Lihat simulasi impor** memakai dua pesanan contoh dan menonaktifkan
   konfirmasi. Simulasi dan pratinjau file tidak menulis ke database.
2. Periksa lima lembar aktif dari sepuluh: `Pesanan`, `Income`, `Adjustment`,
   `OrderSKUList` dan `Order details`. Periksa toko, kolom, SKU dan HPP.
   Untuk SKU baru pilih produk aktif atau isi HPP per unit. Produk baru
   dimulai dengan stok nol. Simpan ID panjang dan SKU sebagai teks di Excel.
3. Periksa 24 pesanan baru, 18 diakui dan 19 rincian keuangan. Konfirmasikan
   hanya di lingkungan uji. Hasil filter **Smart Import** menunjukkan
   penjualan Rp3.292.000, HPP Rp1.936.000, laba kotor Rp1.356.000 dan margin
   41,2%. Ringkasan setelah biaya menunjukkan laba **Rp980.115** sebelum
   operasional dan penyusutan. Refund Rp205.000 sudah diperhitungkan;
   admin Rp253.645 termasuk dalam biaya efektif Rp375.885. Dana neto
   Rp2.916.115 mencakup koreksi ongkir −Rp2.000.
4. Pilih ulang empat file yang sama: **Tidak ada perubahan**. Untuk urutan
   terbalik, gunakan klaster uji kosong dan masukkan dua file penghasilan
   dahulu. Sebanyak 18 referensi menunggu pesanan, lalu seluruhnya cocok
   saat dua file pesanan dimasukkan. Stok dan riwayat mutasi tetap.

### Batas dan penanganan kegagalan

- SheetJS CE 0.20.3 dipasang dari arsip resmi yang dikunci di `pnpm-lock.yaml`.
  Worker membaca XLSX/CSV di browser. Batas 24 MiB per file, 50 file,
  10.000 catatan per impor dan 100 baris per pesanan. Batas pembaca lokal
  10.000 per tabel laporan, pesanan marketplace atau katalog. Pecah ekspor
  besar menurut periode dan gunakan satu ekspor lengkap per pesanan.
- Sesudah konfirmasi, `POST /api/import` menerima data ternormalisasi per
  bagian bernomor (maksimal 40 catatan dan sekitar 320 KiB per bagian dari
  UI). File asli tetap di browser. Server memeriksa asal, input Zod,
  pengguna dan bisnis. Server Action hanya mengirim identitas bisnis,
  sesi dan revisi ke RPC transaksi. Lihat [skema dan RLS](../supabase/README.md).
- Jika koneksi terputus, ulangi konfirmasi pada dialog yang sama. Setelah
  respons konfirmasi hilang, aplikasi memeriksa `GET /api/import` untuk
  sesi tersebut. Jika katalog atau revisi berubah, muat ulang Penjualan
  dan tinjau ulang file. Staging yang belum lengkap tidak membuat pesanan.
- HPP lama mengikuti baris transaksi. **Simpan koreksi HPP** di detail
  pesanan hanya untuk unit retur yang layak jual. Koreksi dan impor
  historis tidak mengubah stok. Pengiriman, pembayaran, edit dan batal
  manual dinonaktifkan untuk riwayat marketplace.
- Pada hasil Tahap 4, Riwayat Import dan Undo masih berada di HTML demo.
  [Tahap 5](#verifikasi-tahap-5) menambahkan jalur database pada bisnis yang
  memiliki `import_settings`. Dashboard, kas dan Operasional di antarmuka
  masih memakai demo hingga pemindahan laporan pada Tahap 6.

### Hasil dan pemulihan Tahap 4

Basis `development` di `cea2809`, 22 Desember 2026. Migrasi tambahan
`20261222020000_smart_import.sql`. Uji memakai salinan build terpisah,
Chromium Windows dan klaster PostgreSQL 16.10 sementara. Jalankan dari
`web/` dengan Chromium Playwright terpasang:

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm exec vitest run
pnpm build
pnpm exec playwright test
pnpm test:db --alternate
pnpm test:local --alternate
```

Jalankan dua perintah terakhir bergantian. Keduanya menggunakan port
`54321`–`54324`. Jika server interaktif masih dipakai, ikuti petunjuk
[salinan terpisah](#verifikasi-tahap-3).

| Pemeriksaan | Hasil lokal |
|---|---|
| Instalasi dengan lockfile, ESLint, TypeScript strict, `next build` | Lulus |
| Vitest | 34/34, termasuk 9 Smart Import: 43 catatan acuan, dua urutan impor, desimal, ID, batas 24 MiB dan berkas rusak |
| Playwright HTML dan demo | 63/63: 37 skenario HTML dan 26 aplikasi demo |
| Playwright Supabase | 48/48: 12 Smart Import, 16 Auth/inventaris dan 20 Penjualan |
| pgTAP | 156/156: 32 inventaris, 54 penjualan dan 70 Smart Import |
| Visual Chromium Windows | [81/81 acuan](tests/ACUAN.md#tambahan-tahap-4--smart-import), termasuk 22 gambar impor dari HTML asli |

Pemeriksaan migrasi terpisah pada database berisi seed `cea2809`: 10/10.
Seluruh nilai lama di `businesses`, `products`, `stock_movements`,
`sales_orders` dan `sales_order_items` tetap sama. Dua pesanan manual
tetap tersedia. Bisnis lama tidak otomatis memperoleh akses tulis impor.

Pengujian mencakup bagian hilang dan berulang, koneksi terputus di bagian
kedua, HTTP 503 setelah commit, dua konfirmasi serentak, katalog atau
revisi berubah, masa berlaku sesi, isolasi Owner dan toko, serta pemisahan
iklan dari data contoh dalam satu sesi. Uji bisnis November membandingkan
18 produk, seluruh mutasi dan 26 pesanan manual beserta item sebelum dan
sesudah impor empat XLSX. Semuanya tetap sama.

Untuk kembali meninjau Tahap 3, pakai salinan Git `cea2809` dan klaster
kosong terpisah dengan migrasi dan seed dari revisi itu. Jangan menimpa
klaster yang masih dipakai atau menghapus riwayat impor. Belum ada uji
Supabase hosted, Docker, ekspor asli penjual atau scanner fisik. Tidak
ada deployment, pemindahan data pengguna atau perubahan produksi.

## Verifikasi Tahap 5

### Mencoba Riwayat dan Undo

1. Pada klaster uji Tahap 5, masuk sebagai `import@example.invalid` dan
   impor empat XLSX sesuai [langkah Smart Import](#mencoba-smart-import).
   Buka **Penjualan → Riwayat Import**. Kelompok **Data contoh Desember 2026**
   memuat 24 pesanan, 19 rincian keuangan, empat file dan 24 nomor transaksi.
2. Pilih **Undo Import** untuk membaca dampaknya. **Batal** kembali ke
   riwayat tanpa perubahan. **Konfirmasi Undo** menghapus pesanan/laporan
   kelompok tersebut dan menyimpan status **Dibatalkan**. Stok fisik tetap.
   Riwayat tersedia setelah reload dan login melalui sesi browser lain.
3. Jika impor berikutnya memperbarui pesanan/laporan sama, batalkan yang
   terbaru dahulu. Impor independen dapat dibatalkan terpisah. Jika transaksi
   berubah, dihapus atau dikoreksi manual, Undo ditahan dengan pesan konflik.
4. Untuk file campuran, hanya catatan yang cocok persis dengan contoh
   terpercaya masuk kelompok dummy. Transaksi lain dan iklan berada dalam
   kelompok terpisah, meski nama file sumber mencakup seluruh sesi.

Undo memulihkan HPP dan rincian transaksi dari snapshot sebelum pembaruan,
bukan harga modal katalog terbaru. SKU baru yang sudah diubah, dipakai,
diisi stok atau masih diperlukan untuk memulihkan impor aktif lain tetap
disimpan. Riwayat pembatalan mencatat SKU yang dipertahankan.

### Mencoba CSV Flocktow

1. Masuk sebagai `sales-import@example.invalid`. Pilih **Smart Import →
   CSV Flocktow → Unduh Template CSV**, lalu gunakan SKU aktif yang berstok
   seperti `FLK-1002`. Format ini membuat penjualan selesai dan memotong stok.
2. Pilih satu CSV UTF-8 maksimal **4 MiB**. Petakan tujuh kolom wajib:
   No Order, Tanggal, Customer, Platform, SKU, Qty dan Harga Unit. Tanggal
   dapat berupa `YYYY-MM-DD` atau `DD/MM/YYYY`; nominal memakai angka tanpa
   pemisah ribuan, dengan titik desimal bila diperlukan.
3. Setiap baris adalah satu item. Nomor order yang sama digabung; tanggal,
   identitas, platform, status, diskon dan biaya harus konsisten. Diskon dan
   biaya dihitung sekali per order. SKU dan nomor panjang tetap teks.
   Tinjau lima baris awal, jumlah order dan seluruh kesalahan sebelum simpan.
4. Konfirmasi memeriksa ulang katalog, HPP, stok gabungan dan nomor unik di
   server. Satu baris gagal membatalkan seluruh impor. Impor ulang nomor yang
   masih tersedia ditolak. Retry sesi yang sama tidak memotong stok lagi.
5. Untuk membatalkan, buka **Riwayat Import → CSV Flocktow → Undo Import**.
   Pesanan dihapus dan stok dikembalikan lewat mutasi `sale_cancel` baru,
   sebesar kuantitas CSV tersebut. Stok masuk atau penyesuaian lain tetap.
   Edit/status/batal melalui kontrol penjualan manual tidak tersedia untuk CSV.

Batas lokal: 10.000 order per impor, 100 item per order, dan 10.000
pesanan manual/CSV atau mutasi per bisnis. Saat menerima CSV, database juga
memperhitungkan mutasi kompensasi untuk CSV aktif. Jika mutasi susulan
menghabiskan batas pembaca, Undo ditahan sebelum ada perubahan; jangan
menghapus buku mutasi untuk melewati batas. Perlu perluasan pembaca dan
validasi kapasitas sebelum memakai volume lebih besar.

### Konflik, koneksi terputus dan pemulihan

- Dampak Undo dibaca ulang saat konfirmasi. Perubahan revisi impor atau
  daftar SKU yang dapat dihapus mengharuskan pratinjau baru. Buka kembali
  Riwayat Import dan periksa dampaknya. Klik ganda dan pembatalan serentak
  menghasilkan satu efek dan satu bukti Undo per kelompok.
- Bila respons hilang sesudah commit, aplikasi memeriksa status sesi untuk
  impor dan bukti kelompok untuk Undo. Jika status belum dapat dipastikan,
  periksa Riwayat Import sebelum mengulang. Tab yang ditutup ketika staging
  belum lengkap tidak membuat transaksi bisnis; sesi kedaluwarsa mengikuti
  aturan satu jam pada [Smart Import](#batas-dan-penanganan-kegagalan).
- Migrasi mempertahankan riwayat Tahap 4 dan hanya mengizinkan Undo bila
  snapshot/versinya cukup untuk memverifikasi keadaan saat ini. Data lama
  browser tidak dimigrasikan otomatis. Petunjuk pemasangan ada di
  [pembaruan skema](../supabase/README.md#memperbarui-skema).

### Hasil dan pemulihan Tahap 5

Basis `development` di `26d9829`, 22 Desember 2026, dengan migrasi tambahan
`20261222030000_import_history.sql`. Pengujian memakai PostgreSQL 16.10,
Supabase Auth/PostgREST lokal dan Chromium Windows. Salinan build Tahap 5
terpisah dari server eksperimen Tahap 4 di port 3001.

Perintah dari `web/`, pada salinan dengan dependensi terkunci dan Chromium:

```sh
pnpm lint
pnpm typecheck
pnpm exec vitest run
pnpm build
pnpm exec playwright test
pnpm test:db --alternate
pnpm test:local --alternate
```

Jalankan kedua perintah stack native bergantian pada port `54321`–`54324`.
`test:local` menjalankan pgTAP lagi pada klaster baru, lalu seluruh browser
suite Supabase tanpa filter. Semua klaster otomatis dibersihkan setelah tes.

| Pemeriksaan | Hasil lokal |
|---|---|
| ESLint, TypeScript strict termasuk `tsc --noEmit --incremental false`, `next build` | Lulus |
| Vitest | 40/40, termasuk enam tes CSV dan model Riwayat |
| Playwright HTML dan demo | 69/69: 43 skenario HTML dan 26 demo |
| Playwright Supabase | 53/53: 17 impor/riwayat, 16 Auth/inventaris dan 20 Penjualan |
| pgTAP | 249/249: 93 riwayat/Undo/CSV, 70 Smart Import, 54 penjualan dan 32 inventaris; lulus pada dua klaster baru |
| Visual Chromium Windows | [123/123 acuan](tests/ACUAN.md#tambahan-tahap-5--riwayat-undo-dan-csv), termasuk 42 tambahan dari HTML asli; toleransi tetap |

Simulasi upgrade tambahan lulus **27/27** pada klaster sementara berisi
skema/fixture dari `26d9829`, 43 catatan acuan empat XLSX, pembaruan pesanan
dan impor penghasilan terpisah sebelum migrasi. Seluruh nilai lama pada 13 tabel/view
tetap sama. Sesudah upgrade, Undo berantai memulihkan omzet serta pencairan,
dan laporan lama yang pesanan atau itemnya diedit tanpa menaikkan versi
tetap terlindungi. Pemeriksaan ini dijalankan terpisah dari 249 tes pgTAP.

Uji lintas sesi menutup tab awal, login ulang pada konteks terpisah
dengan viewport seluler dan storage/cookie independen, lalu membatalkan
empat XLSX. Uji campuran mempertahankan pesanan manual yang sudah diedit,
produk, mutasi, pesanan noncontoh dan iklan. Uji CSV memasukkan dua order
dengan tiga item (empat unit), menambah stok lima unit, lalu mengirim dua
Undo serentak: hanya satu berhasil menulis dan saldo akhir bertambah lima
dari kondisi awal. Ada pula pagination, tab lama, pergantian Owner,
staging terputus, kehilangan respons, rollback audit, dan pemulihan
keranjang dengan SKU nonaktif yang HPP katalognya sudah berubah.

Empat XLSX tetap menghasilkan 24 pesanan unik, 18 diakui, 19 rincian,
penjualan Rp3.292.000, HPP Rp1.936.000, biaya efektif Rp375.885,
dana neto Rp2.916.115 dan laba **Rp980.115** sebelum operasional/penyusutan.

Untuk meninjau Tahap 4, gunakan salinan Git `26d9829` dengan migrasi dan seed
revisi itu pada klaster kosong terpisah. Pertahankan skema/audit Tahap 5 jika
sudah berisi data; jangan menurunkan skema atau menimpa klaster eksperimen.
Belum diuji pada Supabase hosted, Docker, perangkat seluler/scanner fisik,
ekspor asli penjual, migrasi data pengguna atau deployment. Tahap berikutnya
adalah **Tahap 6: modul lain dan rekonsiliasi Dashboard/Keuangan**.
