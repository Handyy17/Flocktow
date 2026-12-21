# Tahap 0 · Acuan migrasi Flocktow

Audit lokal, `development` pada `bef2f3d`. Tidak ada AGENTS.md, paket Next.js,
migrasi Supabase CLI, atau tes otomatis di repo awal. Ketiga HTML tetap di luar
`public/`. Berkas inventaris asli sudah dilacak Git di root, sehingga tidak perlu
menggandakan konfigurasi Supabase dalam salinan lain.

| Sumber | Pemakaian |
|---|---|
| `../../index.html` | 144.956 byte, cocok dengan SHA-256 inventaris di handoff. Acuan login, kerangka, dashboard, dan stok. |
| `../../backup/index.html` | Versi awal dengan stok dan CSV lokal. |
| `../../references/index.smart-import.html` | 215.713 byte, cocok dengan SHA-256 Smart Import v2. Acuan Penjualan, HPP, pencairan, retur, riwayat, dan Undo. |
| `../../backup/example-csv/` | Empat XLSX sintetis bagian 8. HTML Smart Import dan empat contoh ini belum dilacak saat audit. |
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
