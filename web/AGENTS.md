# Flocktow — panduan kerja OpenCode

Gunakan bahasa Indonesia untuk komunikasi dan teks antarmuka. Gunakan IDR, format `id-ID`, dan zona waktu bisnis `Asia/Jakarta`. Pertahankan UI/UX Flocktow dan integritas data penjualan, keuangan, serta stok di setiap perubahan.

## Mulai setiap sesi

1. Baca [FLOCKTOW_HANDOFF.md](../FLOCKTOW_HANDOFF.md), terutama bagian yang terkait dengan tugas. Bagian 1–3 menjelaskan sumber dan aturan bisnis, 4–5 arsitektur, 6 UI/UX, 7 roadmap, dan 8–9 pengujian. Prompt sesi pertama hanya untuk memulai proyek.
2. Periksa `git status --short`, instruksi tambahan di direktori terkait, paket aplikasi, skrip, migrasi, dan tes yang tersedia. Jaga perubahan pengguna. Bedakan fitur yang sudah berjalan dari rancangan dalam dokumen.
3. Ikuti tugas terbaru pengguna. Jika diminta melanjutkan migrasi, temukan tahap terakhir yang terbukti lulus dan kerjakan langkah berikutnya. Mulai dari tahap 0 jika belum ada bukti. Jangan mengulang pekerjaan yang sudah terverifikasi.
4. Jelaskan singkat lingkup perubahan dan cara mengujinya. Batasi perubahan pada tugas tersebut. Jika ada referensi yang hilang, laporkan dampaknya dan lanjutkan bagian yang dapat diverifikasi.

## Acuan saat migrasi

| Sumber | Gunakan untuk |
| --- | --- |
| `references/index.inventory.html` dari `Flocktow.zip` | Login, kerangka dashboard, Data Stok, integrasi Supabase dan RPC inventaris. |
| `references/index.smart-import.html` dari sesi ChatGPT | Penjualan, detail pesanan, pemetaan Excel, Riwayat Import, Undo, dan perhitungan keuangan. |

Nama salinan dapat berbeda. Cocokkan fungsi dan identitas berkas melalui handoff bagian 1. Pertahankan kedua sumber di luar `public/`. Jangan menimpa satu versi dengan versi lain. Bandingkan keduanya memakai profil browser atau origin terpisah karena kunci penyimpanan lokalnya sama.

## Arsitektur

- Gunakan Next.js 16 App Router, React, TypeScript `strict`, dan pnpm. Pertahankan `pnpm-lock.yaml`. Susun satu aplikasi berdasarkan fitur. Ikuti lokasi paket yang ada, termasuk jika berada di `web/`.
- Jaga halaman dan layout di `src/app/` tetap ringkas. Letakkan kueri, aksi, validasi, dan logika bisnis di `src/features/<fitur>/`. Gunakan `src/components/` untuk komponen bersama dan `src/lib/supabase/` untuk klien database. Pisahkan fungsi hitung dari DOM agar dapat diuji.
- Baca data awal langsung dari Server Components melalui kueri fitur. Batasi `"use client"` pada interaksi browser. Gunakan Server Actions untuk perintah UI dan Route Handlers untuk HTTP, termasuk pengiriman bagian impor. Validasi ulang input di server dengan Zod.
- Gunakan React Hook Form, TanStack Table, Recharts, dan Lucide React sesuai kebutuhan. Gunakan TanStack Query saat perlu menyegarkan data klien. Hindari mengambil data awal dua kali.

## Pertahankan tampilan dan interaksi

- Rekam tampilan acuan sebelum mengubah komponen. Pertahankan CSS `:root`, `body.light`, aksen lime `#C4FF39`, Inter, kepadatan tabel, urutan menu, KPI, sidebar, topbar, drawer, serta modal. Terapkan Tailwind CSS dan shadcn/ui bertahap. Periksa efek reset CSS. Perubahan desain memerlukan arahan pengguna.
- Jaga perilaku filter periode, pencarian, pagination, tema, navigasi kembali, fokus keyboard, Escape, Batal, dan konfirmasi. Pertahankan tombol Smart Import serta Riwayat Import di Penjualan.
- Uji komponen yang berubah dalam tema gelap dan terang pada 1440×900, 1024×768, dan 390×844. Ikuti breakpoint bagian 6. Bandingkan dengan Playwright `toHaveScreenshot()` menggunakan data, periode, font, dan browser yang sama. Selidiki perbedaan sebelum memperbarui gambar acuan.

## Supabase dan batas akses

- Keputusan Tahap 6.0: development dan deployment memakai **proyek Supabase Cloud lama yang sama**. Docker, WSL dan Supabase/PostgreSQL lokal tidak diperlukan. Ikuti [panduan Cloud](../supabase/cloud/README.md); pertahankan instalasi/server eksperimen yang masih digunakan. Data uji transaksi berada pada akun/bisnis terpisah di proyek yang sama.
- Gunakan `@supabase/ssr` dan `@supabase/supabase-js`, klien server per permintaan, serta `src/proxy.ts` untuk penyegaran sesi. Periksa identitas dan hak atas bisnis aktif pada setiap aksi, endpoint privat, dan RPC. Jangan percaya `business_id` dari browser tanpa verifikasi.
- Terapkan RLS untuk data bisnis, staging, dan riwayat. Batasi izin eksekusi RPC. Pisahkan cache per akun dan bisnis. Jangan mengekspos secret, token toko, data pelanggan, atau `service_role` dalam bundle klien, log, Git, maupun tangkapan layar.
- Simpan perubahan skema sebagai migrasi tambahan di `supabase/migrations/`. Uji secara lokal atau di lingkungan uji. Pastikan target benar sebelum menulis. Jangan menjalankan migrasi, mengubah data, atau melakukan deployment produksi tanpa persetujuan eksplisit pemilik.
- Gunakan satu sumber tulis per modul. Jika katalog Supabase gagal dimuat, tampilkan kesalahan dan cegah penyimpanan dengan produk demo. Jangan otomatis memindahkan atau menghapus data `localStorage`.

## Aturan transaksi yang wajib dijaga

| Operasi | Perilaku |
| --- | --- |
| Penjualan manual dan CSV Flocktow | Kurangi stok satu kali untuk transaksi selesai. Pembatalan mengompensasi mutasi terkait satu kali. Pertahankan mutasi lain. Gunakan RPC penjualan, jangan menyamarkan penjualan sebagai penyesuaian. |
| Smart Import Shopee dan TikTok Shop | Impor historis dan Undo tidak mengubah stok fisik. Simpan ID pesanan dan SKU sebagai teks. Bedakan bisnis, toko, platform, dan nomor pesanan. Dukung penghasilan yang tiba lebih dulu dan beberapa pencairan per pesanan. |
| Omzet dan kas marketplace | Akui pesanan selesai dan retur yang sudah memiliki laporan penghasilan. Pesanan batal atau masih diproses tidak menambah omzet. Gunakan tanggal pesanan untuk penjualan dan tanggal pencairan atau penyesuaian untuk arus kas. |
| HPP, refund, dan biaya | Simpan HPP unit saat transaksi. Koreksi HPP retur hanya setelah unit layak jual dikonfirmasi. Jika penjualan bersih dari laporan penghasilan lengkap, gunakan angka itu. Jangan menghitung refund atau biaya dua kali. |
| Konfirmasi dan Undo | Jalankan setiap operasi dalam satu transaksi PostgreSQL. Simpan riwayat perubahan dan versi baris. Periksa konflik ulang sebelum menulis. Pulihkan hanya data terkait, pertahankan edit manual, dan batalkan impor yang bergantung pada transaksi sama dari yang terbaru. |

Untuk Excel, gunakan SheetJS CE di Web Worker dengan batas 24 MB per file. Pratinjau dan simulasi tidak menulis transaksi. Setelah konfirmasi, kirim data bertahap ke staging dan validasi kelengkapannya. Impor ulang identik, klik ganda, atau retry tidak boleh menggandakan efek. Pisahkan data uji yang terverifikasi. Jangan menghapus berdasarkan bulan, nama file, atau awalan ID saja.

## Verifikasi dan penutupan sesi

Gunakan skrip yang tersedia di paket terkait. Jalankan pemeriksaan yang relevan dengan perubahan. Untuk migrasi aplikasi, periksa juga build. Unit test dan HTML/demo Playwright tidak membutuhkan database. `pnpm check:cloud` hanya GET baca-saja; audit skema melalui SQL Editor. Tes database/fixture lama khusus klaster sekali pakai, jangan dijalankan pada Cloud bersama. Pengujian transaksi Cloud harus memakai bisnis uji yang sudah disiapkan, bukan bisnis pemilik.

```sh
pnpm exec eslint .
pnpm exec tsc --noEmit
pnpm exec vitest run
pnpm build
pnpm exec playwright test
pnpm check:cloud
```

- **Impor dan keuangan.** Uji empat XLSX sesuai bagian 8 dengan HPP acuan. Harapkan 24 pesanan unik, 18 diakui, 19 rincian keuangan, penjualan bersih Rp3.292.000, dan laba setelah HPP serta biaya marketplace Rp980.115 sebelum biaya operasional dan penyusutan. Uji urutan terbalik, duplikasi, konflik, dan Undo untuk data campuran.
- **Database.** Uji tanpa login, Owner A, dan Owner B. Pastikan akses lintas bisnis ditolak, kegagalan tidak meninggalkan transaksi parsial, dan dua sesi tidak menggandakan stok atau pembayaran.
- **Kontinuitas.** Tinjau `git diff` dan `git status --short`. Laporkan berkas berubah, tes yang benar-benar dijalankan, hasil, bagian yang belum teruji, dan langkah berikutnya. Jika tahap migrasi selesai, perbarui checklist bagian 7 di handoff beserta bukti singkat. Jangan centang tahap yang belum memenuhi kriteria.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
