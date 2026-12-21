# Flocktow · Auth dan Data Stok · Tahap 2

Next.js 16 App Router dan TypeScript strict. Login dan Data Stok memakai
Supabase uji lokal. Dashboard, Penjualan, Smart Import, Undo dan modul lain
masih memakai transaksi demo. Gunakan **akun dan data sintetis saja**.

## Menjalankan

Di Windows, jalankan dari `web/` dengan Node.js 22.23.4, pnpm 10.23.0,
Python 3.13, PostgreSQL 16 (`pg_config`, `initdb`, `pg_ctl`, `psql`) dan
Go dalam `PATH`. Saat pengujian Go 1.25.6 mengunduh toolchain yang diperlukan
Auth melalui `GOTOOLCHAIN=auto`.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start:local
```

Buka [http://127.0.0.1:3001/stok](http://127.0.0.1:3001/stok).
`start:local` mengisi konfigurasi saat proses berjalan. Tidak perlu menyalin
`.env.local`. Setiap eksekusi membuat **database sementara baru**. Refresh
browser mempertahankan sesi dan perubahan. Menghentikan proses dengan Ctrl+C
mengakhiri lingkungan beserta data uji tersebut. Jalankan hanya satu skrip
native pada satu waktu. Untuk pengembangan dengan pemuatan ulang kode,
`pnpm dev:local` dapat menggantikan build dan start jika tidak ada `next dev`
lain di direktori ini. Next.js membatasi satu server dev per direktori.

| Akun uji · kata sandi `flocktow-local-2` | Kondisi awal |
|---|---|
| `owner@example.invalid` | Flocktow Uji A: tiga SKU, 15 unit, tiga mutasi |
| `other@example.invalid` | Flocktow Uji B: katalog kosong, dapat menambah produk |
| `empty@example.invalid` | Akun tanpa bisnis, pesan kesalahan dan penulisan diblokir |

Lihat [penyiapan database dan alternatif Docker](../supabase/README.md).
Aplikasi dibatasi ke localhost. API hanya menerima `127.0.0.1` atau `localhost`
di port `54321` atau `55431` dan `sb_publishable_…`. Konfigurasi kosong,
tidak lengkap atau mengarah ke host lain menolak login. Demo Tahap 1 masih
tersedia untuk regresi melalui `pnpm dev` di port 3000: set `FLOCKTOW_MODE=demo`
dan kosongkan kedua variabel Supabase di `.env.local`. Kredensialnya
`owner@example.invalid` / `demo-flocktow`. Cookie `flocktow_stage1_demo`
hanya berlaku di mode ini; stok demo hanya dapat ditinjau.

## Cakupan dan berkas

- `src/app/`, `src/features/auth/`, `src/proxy.ts`, `src/lib/supabase/`:
  login, logout, cookie HttpOnly, penyegaran sesi, pengecekan `getUser()` per
  permintaan dan dukungan URL lama. Perubahan sesi diberitahukan ke tab lain.
  Login serta akses inventaris dari aplikasi melewati Next.js. Klien browser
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
- `src/components/`, `src/lib/`: sidebar, topbar, tema, periode, notifikasi,
  toast, dialog, drawer dan format Indonesia. `src/styles/flocktow.css`
  berasal dari `../index.html` melalui `scripts/extract-styles.mjs`.
- `src/features/dashboard/`: data sintetis, KPI, grafik SVG, pengiriman,
  platform, produk dan marketing. Tabel menggunakan TanStack Table, formulir
  campaign menggunakan React Hook Form dan Zod. Grafik mingguan dan bulanan
  dapat menampilkan periode kosong. Detail Produk Terlaris memakai katalog
  demo yang sama dengan peringkat. Slot ikon yang kosong pada acuan dipertahankan.
- `src/app/[menu]/route.ts`, `src/features/preview/legacy.ts`: lima menu lain
  membuka pratinjau HTML sementara. Penjualan, Operasional, Investasi, Keuangan dan
  Absensi memakai `../references/index.smart-import.html`. Fitur lokal HTML
  seperti Smart Import dan Undo tetap berjalan di penyimpanan demo browser.
  Migrasi modul-modul ini mengikuti Tahap 3–6.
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
dan periode. Stok Supabase tidak disimpan di `localStorage`. Kunci lama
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
