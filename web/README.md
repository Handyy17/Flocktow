# Flocktow · Demo lokal Tahap 1

Login dan dashboard sudah berjalan di Next.js 16 App Router dengan TypeScript
strict. Gunakan **akun dan data sintetis saja**. Teks antarmuka lama masih
menyebut Supabase. Pada tahap ini seluruh pemeriksaan login berlangsung di
server lokal dan variabel `.env.example` dibiarkan kosong.

## Menjalankan

Jalankan dari `web/` dengan Node.js 22.23.4 dan pnpm 10.23.0:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Buka [http://127.0.0.1:3000](http://127.0.0.1:3000).

| Akun demo | Nilai |
|---|---|
| Email | `owner@example.invalid` |
| Password | `demo-flocktow` |

Server hanya mendengarkan di `127.0.0.1`. Cookie `flocktow_stage1_demo`
menandai sesi demo di browser. Siapa pun yang dapat menjalankan aplikasi ini
dapat membuat sesi tersebut. Jangan gunakan untuk mengotorisasi data bisnis
atau menerbitkan aplikasi ini ke internet.

## Cakupan dan berkas

- `src/app/`, `src/features/auth/`: halaman login dan logout, validasi,
  perlindungan rute demo, dukungan URL lama seperti `/#penjualan`.
- `src/components/`, `src/lib/`: sidebar, topbar, tema, periode, notifikasi,
  toast, dialog, drawer dan format Indonesia. `src/styles/flocktow.css`
  berasal dari `../index.html` melalui `scripts/extract-styles.mjs`.
- `src/features/dashboard/`: data sintetis, KPI, grafik SVG, pengiriman,
  platform, produk dan marketing. Tabel menggunakan TanStack Table, formulir
  campaign menggunakan React Hook Form dan Zod. Grafik mingguan dan bulanan
  dapat menampilkan periode kosong. Detail Produk Terlaris memakai katalog
  demo yang sama dengan peringkat. Slot ikon yang kosong pada acuan dipertahankan.
- `src/app/[menu]/route.ts`, `src/features/preview/legacy.ts`: enam menu lain
  membuka pratinjau HTML sementara. Data Stok memakai `../index.html` dengan
  katalog sintetis baca-saja. Penjualan, Operasional, Investasi, Keuangan dan
  Absensi memakai `../references/index.smart-import.html`. Fitur lokal HTML
  seperti Smart Import dan Undo tetap berjalan di penyimpanan demo browser.
  Migrasi modul-modul ini mengikuti Tahap 2–6.
- `package.json`, `pnpm-lock.yaml` dan konfigurasi di `web/` mengunci perangkat
  build dan pengujian. Lihat [bukti Tahap 0](tests/ACUAN.md) dan
  [roadmap](../FLOCKTOW_HANDOFF.md).

Pratinjau memeriksa SHA-256 berkas acuan sebelum mengambil CSS dan logika UI.
Konfigurasi proyek, klien Supabase dan CDN dikeluarkan dari respons. Kebijakan
`connect-src 'none'` memblokir permintaan data dari halaman pratinjau.
Bila referensi hilang atau berubah, rute terkait mengembalikan HTTP 503.
Biarkan kedua HTML di lokasi aslinya, di luar `public/`. Saat audit, HTML Smart
Import dan empat XLSX di `../backup/example-csv/` masih belum dilacak Git.
Sediakan berkas tersebut juga saat menguji di salinan repo lain.

Preferensi memakai `flocktow_theme` dan `flocktow_period`. Rentang tanggal,
campaign dan transaksi lokal memakai `flocktow_stage1_dates`,
`flocktow_stage1_campaigns` dan `flocktow_stage1_demo_data`. Tombol reset di
demo ini menghapus perubahan demo dan mengembalikan periode awal. Data lama
per akun tetap terpisah. Gunakan profil browser khusus untuk membandingkan
versi lama; membuka HTML asli secara langsung dapat menghubungi Supabase.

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

**Tahap terakhir yang lulus: 1.** Belum ada koneksi database, migrasi SQL,
pengujian RLS atau pgTAP. Supabase CLI dan Docker belum tersedia di PATH.
Pekerjaan pertama Tahap 2 adalah menyiapkan Supabase lokal atau proyek uji
terpisah dan memverifikasi sesi Auth dengan akun uji sebelum menghubungkan stok.
