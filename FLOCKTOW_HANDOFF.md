# Flocktow — panduan migrasi Next.js + Supabase untuk OpenCode

**21 Desember 2026 · Bahasa Indonesia · IDR · Asia/Jakarta**

**Keputusan proyek** — Gunakan Next.js 16 App Router, TypeScript strict, dan Supabase. Pertahankan tampilan dan alur kerja Flocktow. Mulai dari login serta Data Stok, lanjutkan ke Penjualan, Smart Import, Riwayat Import, dan Undo Import. Impor Excel Shopee dan TikTok Shop tetap menjadi prioritas.

**Status per 22 Desember 2026** — Tahap 0–5 lulus di lingkungan lokal. Login, Data Stok, Penjualan manual serta Smart Import, CSV Flocktow, Riwayat Import dan Undo pada dua bisnis sintetis memakai Supabase uji. Dua HTML asli tetap terpisah: inventaris di root, Smart Import dan Undo lokal di `references/`. Lihat [hasil uji](web/README.md#verifikasi-tahap-5) dan [cara memperbarui skema uji](supabase/README.md#memperbarui-skema). Tidak ada akses ke produksi.

**Keputusan infrastruktur · 23 Desember 2026** — Development localhost dan deployment memakai **proyek Supabase Cloud lama yang sama** dengan HTML inventaris. Docker, WSL dan Supabase/PostgreSQL lokal bukan prasyarat. Gunakan akun/bisnis sintetis terpisah pada proyek itu untuk uji transaksi. Ikuti [audit dan peralihan Cloud](supabase/cloud/README.md). Jangan menjalankan seed, reset atau bootstrap Owner lama di proyek bersama.

**Titik lanjut · 27 Desember 2026** — Aplikasi 6.0/6A ada di `d491f58`, skrip Supabase di `1d7ae41`, aset logo di `0f46608`, [branding 6A.1](web/README.md#verifikasi-tahap-6a1) di `b1a1f22`, [Investasi & Aset](web/src/features/assets/) di `cd3e438`, [Absensi Admin/Owner](web/README.md#absensi-host--tahap-6c) di `978368a`, favicon di `a37195e`, komponen bersama 6C.1 di `df355aa` dan [Keuangan 6D](web/README.md#pemasukan--pengeluaran--tahap-6d) di `9fb2bb9`. [Dashboard 6E](web/README.md#dashboard-dan-rekonsiliasi-laba--tahap-6e) dan laba sidebar tujuh menu Owner memakai perhitungan Keuangan. Buka **Dashboard → Laba Bersih** untuk rincian laba dan kas. **Marketing Campaign dan Ringkasan Marketing tetap memakai data dummy lokal** sesuai arahan pengguna. Mode Host dikerjakan bertahap pada [Tahap 6G](#tahap-6g--mode-host).

**Penerimaan Cloud.** [Audit SQL Editor 27 Desember](supabase/cloud/README.md#1-pemeriksaan-yang-sudah-dilakukan) setelah `sale_retry` cocok: hanya definisi privat `write_sale` berubah dibanding `df355aa`. Seluruh 15 nilai inventaris identik dan GET menolak anon pada 27/27 objek. Jangan mengulang migrasi 6C, Multi-Owner atau `sale_retry`. Pengguna melaporkan hasil 04: `AKSES_OK` untuk Owner utama dan `AKSES_OWNER_TAMBAHAN_OK` untuk Owner tambahan. Stok cocok, semua menu saat itu bisa dibuka, refresh dan login ulang Owner tambahan berhasil. Pertahankan kedua akses dan lewati 05. Pengguna hanya memegang akun tambahan; independensi logout Owner utama belum diuji. Pengembangan dapat dilanjutkan. Audit 02 mencatat satu bisnis. Tunggu bisnis sintetis terpisah untuk [skrip 06 dan uji transaksi](supabase/cloud/README.md#10-retry-penjualan-dan-uji-transaksi).

**Data lama dan rilis.** Pengguna mengonfirmasi data `localStorage` HTML lama adalah dummy. Biarkan tetap di browser. Pertahankan HTML dan empat XLSX sebagai acuan. Akun, keanggotaan, transaksi, produk, saldo stok, mutasi, RLS dan RPC tetap di proyek Cloud yang sama. Pengguna menangani commit, push, administrasi Cloud dan deployment secara manual.

**Akses Owner.** Pemilik sudah mengonfirmasi stok lama tampil di `/stok` dengan akun `businesses.owner_id`. Pertahankan Owner utama. [Multi-Owner](supabase/cloud/README.md#9-multi-owner) memakai akun baru atau yang sudah ada di **Supabase → Authentication → Users** serta [skrip 05](supabase/cloud/05_manage_owner.sql) di SQL Editor administrator dengan UID utama dan UID tambahan. Login tidak memberi akses otomatis. Satu akun aktif di satu bisnis, tanpa menu Kelola Owner. Gunakan `ownerBusiness()` di Next.js dan `flocktow_private.owner_business()` pada RLS/RPC modul baru; pelaku tetap `auth.uid()`. [Audit 04](supabase/cloud/04_owner_access_readonly.sql) dapat memeriksa UID tertentu. Skrip 03 khusus penyiapan bisnis uji terpisah.

**Pembaruan 6F.** [Login dan bahasa antarmuka](web/README.md#login-dan-bahasa-antarmuka--tahap-6f) mengikuti dua mockup login. Wave, Bars dan Galaxy memakai Canvas lokal. Marketing Campaign dan Ringkasan Marketing menyebutkan penyimpanan data contoh di browser. Alur transaksi, akses Owner dan skema Cloud tetap sama. Tahap 7 menunggu arahan pengguna.

**Pembaruan 6G · 2 Januari 2027.** Pengguna menyetujui [aturan dan urutan Mode Host](#tahap-6g--mode-host), memasang [6G.1](web/README.md#beberapa-shift-per-host--tahap-6g1) dan mengisi `SUPABASE_SECRET_KEY` di `web/.env.local`. Jangan mengulang `multi_shift` atau meminta kunci lewat chat. Audit sesudah 6G.1 sesuai: 277 kolom, definisi RPC `d8e3b02b…`, 07 belum berisi data Host dan 02 tanpa selisih saldo. [Akun Host 6G.2](web/README.md#akun-host--tahap-6g2) dan [absen mandiri 6G.3](web/README.md#absen-mandiri-dan-qr-studio--tahap-6g3) lulus uji sintetis. [Sesi live 6G.4](web/README.md#sesi-live-riwayat-dan-pantauan--tahap-6g4) juga lulus uji sintetis. Di Cloud, audit sesudah 6G.2 cocok dan `studio_screens` sudah menolak anon di API, jadi tabel 6G.3 ada. Jangan mengulang migrasi 6G.1–6G.3. Audit SQL sesudah 6G.3 belum diterima. **Migrasi 6G.4 belum dipasang.** Cocokkan [audit 6G.3](supabase/cloud/README.md#15-absen-mandiri-dan-qr-studio--tahap-6g3), lalu pengguna memasang [6G.4](supabase/cloud/README.md#16-sesi-live-dan-pantauan--tahap-6g4). Pekerjaan berikutnya: 6G.5, uji nyata dari HP.

## 1. Mulai di OpenCode

Taruh dokumen ini di root proyek. Pastikan OpenCode dapat membaca sumber di disk. Simpan kedua HTML dengan nama berbeda, di luar `public/`. Gunakan kode di repo yang lebih baru bila tersedia. Pertahankan perubahan lokal milik pengguna.

### Prompt sesi pertama

> Baca FLOCKTOW_HANDOFF.md dan instruksi repo. Jalankan pemeriksaan tahap 0, identifikasi dua sumber HTML, lalu laporkan apa yang sudah tersedia dan apa yang belum. Kerjakan tahap 1 secara lokal untuk bagian yang referensinya tersedia. Gunakan Next.js 16 App Router dan Supabase. Pertahankan CSS, struktur halaman, bahasa, dan interaksi sesuai bagian 6. Jangan timpa sumber asli. Jalankan pemeriksaan yang sudah tersedia dan bandingkan hasil dengan acuan. Akhiri dengan daftar berkas berubah, hasil uji, perbedaan visual, hambatan nyata, dan tahap berikutnya. Jangan menjalankan migrasi atau menulis ke produksi.

### Urutan membaca

- **Sumber dan aturan lama** ada di bagian 1–3. Jadikan perilaku yang sudah diuji sebagai acuan.
- **Stack dan batas tanggung jawab** ada di bagian 4–5. **Kriteria UI/UX** ada di bagian 6.
- **Roadmap dan pemulihan** ada di bagian 7. **Data uji dan pemeriksaan sebelum rilis** ada di bagian 8–9.

### Berkas yang perlu dikenali

| Berkas | Cara mengenali dan memakai |
| --- | --- |
| `Flocktow.zip` → `Flocktow/index.html` | Acuan login, tampilan umum, serta integrasi stok. Simpan sebagai `references/index.inventory.html`. Cari `liveStock`, `loadLiveInventory`, `flocktow_create_product` dan `flocktow_change_stock`. Jika repo lebih baru, pertahankan perubahan yang sudah ada. |
| `index.html` terpisah dari ChatGPT, versi 2 | Sumber fitur impor. Simpan salinannya sebagai `references/index.smart-import.html`. Cari `const Smart`, `fitFinancials`, `legacyDummy` dan `reverseImport`. |
| `01_schema_rls.sql` | Definisi tabel, izin, kebijakan RLS, dan fungsi produk serta mutasi stok. |
| `02_bootstrap_owner.sql` | Mengaitkan Owner dengan bisnis. Salinan di ZIP sudah berisi UUID. Periksa target sebelum menjalankan dan jangan salin identitas itu ke laporan. |
| `03_verifikasi.sql` dan `PANDUAN.md` | Pemeriksaan skema dan panduan awal. Panduan masih menyebut stok lokal. HTML utama sudah memuat stok dari Supabase. |
| Empat XLSX pada bagian 8 | Simpan misalnya di `tests/fixtures/`. Data sintetis, belum divalidasi terhadap ekspor asli akun penjual. |

ZIP juga memuat `backup/`, arsip versi lama, dan `.git/`. Ekstrak ke folder terpisah jika sudah punya repo kerja. Jangan menimpa metadata Git atau perubahan lokal. Jika hanya ada satu HTML, cocokkan penanda fungsi di atas sebelum melanjutkan.

<details>
<summary>Sidik berkas asli untuk membedakan HTML yang namanya sama</summary>

| Versi | Ukuran dalam byte | SHA-256 |
| --- | ---: | --- |
| Stok Supabase dalam ZIP | 144956 | `ecdcc573e02d37cd2d8f7919c8f886dc246150bd071f1baadffa286e80204891` |
| Smart Import dan Undo | 215713 | `4fe2b697685e30502edfa865f980f882346a0a02e8ecdeed82d947c8fddabc8a` |

Di PowerShell, gunakan `Get-FileHash -Algorithm SHA256 -Path .\index.html`. Perubahan akhir baris atau edit lokal dapat mengubah hasil. Bandingkan fungsi juga.

</details>

## 2. Kondisi awal HTML dan SQL di ZIP

- Frontend berupa HTML, CSS, dan JavaScript dalam satu berkas. Supabase JS v2 dimuat melalui CDN. Login menggunakan email dan kata sandi.
- Versi ZIP memuat bisnis milik akun aktif, produk, dan mutasi ke `liveStock`. Form produk memakai RPC untuk membuat produk dan memperbarui atribut master melalui tabel. Perubahan jumlah stok memakai RPC khusus.
- Form penjualan, impor CSV lama, dan sebagian indikator dashboard masih mengambil produk dari `db.products` lokal. Penjualan, operasional, investasi, keuangan, dan absensi masih mengandalkan data lokal. Produk di halaman stok dapat berbeda dari pilihan di form penjualan.
- Kedua HTML memakai kunci `flocktow_business_dashboard_v1_user_` diikuti ID pengguna. Pada origin dan akun yang sama, keduanya dapat membaca data yang sama dengan rumus berbeda. Gunakan profil browser atau origin terpisah saat membandingkan. Lindungi data lokal sebelum migrasi dan hindari tombol reset.
- Skema yang disertakan mendefinisikan `businesses`, `products`, dan `stock_movements`. RLS membatasi akses menurut Owner. SKU unik per bisnis. Identitas produk menggunakan UUID. Pemetaan penting meliputi `stock_qty → stock`, `min_stock → minimum`, `cost_price → cost`, `selling_price → price` dan `is_active → active`.
- `flocktow_change_stock` menerima `stock_in` dan `adjustment`. Tabel mengenal `sale` dan `sale_cancel`, tetapi SQL yang tersedia belum menyediakan RPC penjualan. Jangan menyamarkan transaksi penjualan sebagai penyesuaian stok.
- Keberadaan skema di ZIP belum membuktikan skema, hak akses, atau isi database yang sedang aktif. Tidak ada kredensial yang perlu disalin ke dokumen ini.

## 3. Fitur yang sudah berjalan pada HTML Smart Import lokal

| Bagian | Fungsi yang bisa dicari | Perilaku yang perlu dipertahankan |
| --- | --- | --- |
| Baca dan tinjau file | `workbook`, `detect`, `loadFiles`, `review` | Beberapa XLSX/CSV, maksimal 24 MB per file. Deteksi marketplace, lembar, judul, dan kolom dengan koreksi manual. Ada simulasi tanpa simpan. |
| Rekonsiliasi | `plan`, `fitFinancials` | Gabungkan pesanan multi-SKU, diskon, penghasilan per pesanan atau per SKU, penyesuaian, retur, dan biaya iklan. Simpan penghasilan yang belum punya pasangan. |
| Konfirmasi | `commit`, `capture`, `writeImport` | Validasi dahulu. Catat perubahan dan transaksi sekaligus ke penyimpanan lokal. Impor identik tidak membuat transaksi atau entri riwayat baru. |
| Riwayat dan Undo | `historyView`, `previewUndo`, `reverseImport`, `confirmUndo` | Tampilkan sumber, tanggal, ID, jumlah perubahan, dan dampak sebelum konfirmasi. Simpan status pembatalan. |
| Data dummy lama | `legacyDummy` | Kenali isi empat contoh yang cocok persis. Pisahkan data uji dari transaksi lain. Lewati data lama yang berbeda. |
| Laporan | `salesPage`, `activeOrders`, `cashRecords`, `profitForRange`, `confirmReturn` | Pertahankan filter, pengakuan pendapatan, pencairan, detail biaya, dan koreksi HPP retur. |

Di versi lokal, data berada di `db.orders`, `db.smart.ledger`, `db.smart.returns`, `db.expenses`, `db.products` dan `db.importHistory`. Ambil juga CSS `#si`, tombol di Penjualan, detail pesanan, serta pengaitan aksi dan penutupan modal. Menyalin blok `Smart` saja akan melewatkan sebagian fungsi.

### Aturan penting

1. **Impor historis marketplace tidak mengubah stok fisik.** CSV penjualan Flocktow lama memotong stok lokal. Undo CSV membuat mutasi kompensasi sebesar kuantitas terkait, sehingga mutasi lain tetap berlaku.
2. **Nomor pesanan dan SKU adalah teks.** Jaga presisi ID panjang TikTok. Versi lokal memakai awalan `SP-` dan `TT-` dan mengasumsikan satu toko per marketplace. Dalam rancangan multi-toko, sertakan identitas bisnis dan toko.
3. **HPP mengikuti transaksi.** Cocokkan SKU ke produk atau minta pemetaan dan HPP sebelum konfirmasi. Simpan HPP historis per item. Retur mengurangi HPP setelah unit layak jual dikonfirmasi.
4. **Hindari hitung ganda.** Pesanan selesai diakui. Status retur diakui jika ada penghasilan terkait. Pesanan batal atau diproses tidak menambah omzet. Gunakan penjualan bersih dari laporan penghasilan bila lengkap. Jika tidak, hitung dari subtotal dikurangi diskon penjual dan refund. Laporan retur dipakai untuk pelacakan.
5. **Pisahkan omzet dan kas.** Penjualan memakai tanggal pesanan. Arus kas marketplace memakai tanggal pencairan atau penyesuaian. Biaya efektif memperhitungkan dana neto dan koreksi potongan iklan. Jangan mengurangi komisi, admin, atau refund yang sudah masuk perhitungan untuk kedua kalinya.
6. **Undo hanya mengubah data terkait.** Hapus baris yang dibuat, pulihkan nilai sebelum pembaruan, dan pertahankan SKU yang sudah digunakan atau diubah. Hentikan pembatalan jika transaksi telah diedit atau dihapus. Bila impor berikutnya menyentuh transaksi yang sama, batalkan yang lebih baru dahulu. Impor lain yang independen tetap bisa dibatalkan terpisah.

## 4. Stack yang dituju

Gunakan satu aplikasi Next.js dengan modul per fitur (*modular monolith*). UI, akses data, dan endpoint HTTP berada di satu repo. Supabase menangani autentikasi, penyimpanan, dan transaksi PostgreSQL. Pasang dependensi saat fiturnya mulai dikerjakan.

| Lapisan | Pilihan dan pemakaian |
| --- | --- |
| Aplikasi | Next.js 16 App Router, React, TypeScript `strict`, Node.js LTS yang kompatibel, pnpm. Kunci versi di repo dan simpan `pnpm-lock.yaml`. |
| Tampilan | Pertahankan CSS lama. Tambahkan Tailwind CSS bertahap dan shadcn/ui untuk komponen yang diperlukan. Gunakan Material Symbols lokal melalui komponen `Icon` sesuai arahan Tahap 6A.1. |
| Tabel dan grafik | TanStack Table untuk logika tabel. Recharts untuk grafik yang bisa menyamai tampilan lama. |
| Form dan data interaktif | React Hook Form + Zod. Pakai TanStack Query saat perlu menyegarkan data di browser, misalnya status impor. Hindari permintaan ganda untuk data yang sudah dirender server. |
| Excel | SheetJS CE di Web Worker untuk XLSX dan CSV. Pertahankan aturan deteksi, pemetaan, dan perhitungan lama. Bandingkan hasil dengan parser lama sebelum beralih. |
| Server | React Server Components untuk baca data awal, Server Actions untuk perintah dari UI, Route Handlers untuk HTTP. |
| Supabase | `@supabase/supabase-js`, `@supabase/ssr`, Auth, PostgreSQL, Row Level Security (RLS), fungsi transaksi (RPC), migrasi SQL lewat Supabase CLI. |
| Operasi opsional | Storage privat bila arsip asli dibutuhkan. Supabase Queues dan pekerja latar belakang bila sinkronisasi API atau durasi pemrosesan membutuhkannya. |
| Kualitas dan rilis | ESLint, Vitest, Playwright, pgTAP, GitHub, Vercel. Pisahkan konfigurasi lokal, pratinjau, dan produksi. |

## 5. Arsitektur dan batas tanggung jawab

```mermaid
flowchart TD
    UI["Pengguna Flocktow"] --> SC["Server Components"]
    UI --> CC["Client Components"]
    CC --> W["Web Worker Excel"]
    W --> CC
    CC --> SA["Server Actions"]
    CC --> RH["Route Handlers"]
    SC --> DAL["Akses data per pengguna"]
    SA --> DAL
    RH --> DAL
    DAL --> AUTH["Supabase Auth"]
    DAL --> READ["Baca data dengan RLS"]
    DAL --> RPC["RPC transaksi"]
    READ --> DB[("PostgreSQL")]
    RPC --> DB
```

### Alur permintaan

- **Baca data.** Halaman server memanggil fungsi kueri di modul fitur secara langsung. Ambil data berdasarkan bisnis aktif dan periode. Kirim kolom yang diperlukan saja ke komponen interaktif. Jangan menyimpan hasil kueri privat dalam cache bersama lintas pengguna.
- **Interaksi.** Gunakan `"use client"` pada filter, grafik interaktif, tabel, modal, pemilih file, dan pratinjau. Biarkan layout utama dan pengambilan data awal berjalan di server. Segarkan data terkait setelah transaksi berhasil.
- **Sesi.** Gunakan klien Supabase khusus browser. Buat klien server baru untuk setiap permintaan. Gunakan `src/proxy.ts` untuk penyegaran cookie sesi. Periksa identitas melalui `supabase.auth.getClaims()` atau `getUser()` sesuai kebutuhan dan validasi hak atas bisnis di setiap tindakan server, endpoint, serta RPC. Jangan mengandalkan tombol tersembunyi atau pengalihan login saja.
- **Konfigurasi.** Dokumentasikan nama `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` di `.env.example`. Simpan nilai lokal di `.env.local` yang diabaikan Git. Gunakan sesi pengguna dan RLS untuk operasi pemilik. Jangan mengekspos secret, token toko, atau `service_role` ke browser.
- **Mutasi.** Validasi ulang dengan Zod di server. Tentukan bisnis dari akses akun terverifikasi. Panggil satu RPC per transaksi bisnis yang harus berhasil atau gagal seluruhnya. Untuk fungsi berhak istimewa, batasi izin eksekusi, tetapkan `search_path`, gunakan nama tabel lengkap, dan cek kepemilikan di dalam fungsi.

### Peta direktori yang disarankan

Jalur `src/` relatif terhadap paket Next.js. Simpan migrasi di root proyek Supabase. Pertahankan struktur repo jika sudah ada padanannya.

| Lokasi | Isi |
| --- | --- |
| `src/app/(auth)/login/` | Login dengan desain dan pesan lama. |
| `src/app/(dashboard)/layout.tsx` | Sidebar, topbar, pemilih periode, tema, dan navigasi bersama. |
| `src/app/(dashboard)/<slug>/page.tsx` | Satu halaman tipis per menu. Slug mengikuti urutan di bagian 6. |
| `src/features/<fitur>/` | `components/`, `queries/`, `actions/`, `schemas/` dan fungsi bisnis. Mulai dari `auth`, `inventory`, `sales`, `smart-import`, dan `import-history`. |
| `src/lib/supabase/` dan `src/proxy.ts` | Klien browser, klien server, penyegaran sesi, serta tipe yang dibuat dari skema uji. |
| `src/components/`, `src/styles/` | Komponen bersama dan CSS acuan. Hindari memindahkan seluruh aplikasi ke satu komponen klien. |
| `src/workers/`, `src/app/api/import/` | Pembacaan file di browser, penerimaan bagian data, dan status impor. |
| `supabase/migrations/`, `supabase/tests/` | Perubahan skema, kebijakan, RPC, dan uji pgTAP. |
| `tests/fixtures/`, `tests/unit/`, `tests/e2e/` | Empat Excel sintetis, uji perhitungan, dan pembandingan visual dengan Playwright. |

### Rancangan data dan RPC

Cocokkan dengan skema aktual sebelum membuat migrasi tambahan. Nama tabel tambahan dan RPC baru di bawah masih berupa usulan. Gunakan objek yang sudah ada bila fungsinya setara.

| Area | Data | Operasi |
| --- | --- | --- |
| Bisnis dan stok | `businesses`, `products`, `stock_movements` dari ZIP | Pertahankan `flocktow_create_product`, `flocktow_change_stock`, dan pengeditan kolom master yang diizinkan. |
| Pesanan | `marketplace_stores`, `sales_orders`, `sales_order_items` | `flocktow_create_sale` dan `flocktow_cancel_sale` untuk transaksi manual beserta mutasi stok yang relevan. |
| Penghasilan dan retur | `sales_settlements`, `sales_returns` | Simpan beberapa pencairan dan koreksi per pesanan. Izinkan rincian menunggu pesanan yang belum diimpor. |
| Impor dan audit | `import_batches`, `import_files`, `import_staging`, `import_changes` | `flocktow_import_sales` dan `flocktow_undo_import`. Catat pelaku, waktu, sumber, data sebelum perubahan, serta versi setelah perubahan. |
| Modul pendukung | `expenses`, `assets`, `attendance`, dan bila perlu `employees` | Sediakan pencatatan biaya iklan sebelum mengaktifkan impor iklan. Catat perubahannya dalam sesi impor agar bisa dipulihkan oleh Undo. |
| Laporan | Kueri atau fungsi agregasi per bisnis dan periode | `flocktow_sales_summary` dan `flocktow_profit_loss`. Pisahkan tanggal pesanan dari tanggal pencairan. |

Gunakan batasan unik untuk transaksi marketplace berdasarkan bisnis, toko, platform, dan ID pesanan eksternal. Bedakan rincian keuangan dengan identitas kejadian atau gabungan kolom yang konsisten dengan laporan. Jangan mengandalkan nama file. Pertahankan angka uang dengan presisi tetap, ID eksternal dalam teks, dan HPP unit saat transaksi. Batasi seluruh akses termasuk tabel sementara dan riwayat Undo menurut bisnis.

### Dari Smart Import hingga Undo

1. **Pratinjau lokal.** Web Worker membaca XLSX/CSV hingga 24 MB per file. Deteksi lembar, normalisasi, dan tampilkan hasil sebelum konfirmasi. Cocokkan SKU dengan UUID katalog bisnis aktif. Tahan penyimpanan jika pemetaan atau HPP belum lengkap. Mode simulasi tidak menulis data.
2. **Kirim per bagian.** Setelah pengguna setuju, kirim baris hasil normalisasi melalui Route Handler dalam bagian bernomor dengan kunci permintaan unik. Simpan sementara per bisnis dan sesi. Periksa jumlah bagian, tipe, ukuran, dan duplikasi. Permintaan ulang tidak boleh menggandakan baris. Bersihkan sesi kedaluwarsa. Batas bawaan Server Action adalah 1 MB. Kirim ID sesi dan versi pratinjau saja melalui aksi tersebut.
3. **Konfirmasi atomik.** Server memeriksa hak akses, kelengkapan, perubahan katalog, serta hasil hitung. RPC mengunci data terkait dan menulis transaksi, rincian, dan riwayat sekaligus. Bila data berubah sejak pratinjau, minta pengguna meninjau ulang. Jika respons hilang, periksa status sesi sebelum mencoba lagi. Impor identik tidak menambah entri bisnis baru.
4. **Pisahkan dummy.** Pencocokan `legacyDummy` bergantung pada objek dan ID produk demo. UUID produksi dapat berbeda. Uji di lingkungan terpisah. Untuk file campuran, tampilkan kelompok yang benar-benar cocok di pratinjau dan catat terpisah setelah dikonfirmasi. Pertahankan data meragukan. Jangan memilih data untuk dihapus hanya dari tanggal, nama file, atau awalan ID.
5. **Undo atomik.** Tampilkan dampak, lalu kirim ID impor setelah konfirmasi. RPC memeriksa ulang kepemilikan, status, versi baris, dan ketergantungan pada impor berikutnya. Ikuti aturan bagian 3 dalam satu transaksi. Pertahankan jejak pembatalan dan tolak pengulangan yang bisa menggandakan kompensasi stok.

## 6. UI/UX yang harus dipertahankan

Gunakan HTML stok dari ZIP sebagai acuan kerangka aplikasi dan Data Stok. Sejak 6F, desain login mengikuti [mockup pertama](references/Flocktow-Login-Animations1.html), kecuali Bars yang mengikuti Grafik 3D dari [mockup kedua](references/Flocktow-Login-Animations2.html). Gunakan HTML Smart Import untuk halaman Penjualan beserta detail pesanan, pratinjau, riwayat, dan Undo. Bila repo memiliki perubahan visual yang lebih baru, catat selisih sebelum mengganti komponennya.

| Elemen | Acuan dari kode lama |
| --- | --- |
| Tema | Salin variabel `:root` dan `body.light`. Tema gelap memakai latar `#111115`, sidebar `#0D0F10`, kartu `#1C1E23`, aksen `#C4FF39`, dan ungu `#9580FF`. Tema terang memakai latar `#f5f6f8` dan kartu putih. |
| Tipografi dan kepadatan | Inter dengan fallback sistem, teks dasar 14 px, tabel dan tombol 12 px, sudut kartu 14 px. Jaga spasi, tinggi baris, format Rp, ikon, dan posisi aksi. |
| Navigasi | Urutan tetap Dashboard, Penjualan, Operasional, Investasi & Aset, Data Stok, Pemasukan & Pengeluaran, Absensi Host. Gunakan slug `dashboard`, `penjualan`, `operasional`, `investasi`, `stok`, `keuangan`, `absensi`. Tangani tautan lama seperti `#penjualan` di browser. |
| Layout | Sidebar desktop 250 px, menjadi 226 px pada lebar ≤1330 px. Topbar melekat saat menggulir di desktop. KPI utama dari empat kolom menjadi dua pada ≤1080 px. Pada ≤760 px, sidebar dibuka dari tombol menu dan topbar mengikuti halaman. |
| Detail dan dialog | Drawer kanan maksimal 550 px. Modal biasa maksimal 680 px, modal lebar 1000 px. Pertahankan gulir tabel horizontal, fokus keyboard, Escape, tombol Batal, konfirmasi, dan notifikasi hasil. |
| Responsif | Periksa login pada ≤960 px setelah revisi Bars (HTML lama ≤850 px), Absensi Host pada ≤850 px, Smart Import pada ≤620 px, Riwayat pada ≤540 px, serta formulir pada ≤420 px. Simpan tema dan periode lama melalui `flocktow_theme` dan `flocktow_period` bila tersedia. |
| Branding 6A.1 | `FLOCKTOW_LOGO_FILE` memilih nama file di `web/logo/`, default `IMG_1067.PNG`. Login seluler menampilkan logo di atas formulir. Ikon mengikuti Material Symbols pada `references/Flocktow-Icons.html`. Pertahankan [acuan branding](web/tests/ACUAN.md#tahap-6a1--logo-dan-material-symbols) dan gambar HTML lama secara terpisah. |

**Metode verifikasi setiap tahap**

1. Rekam tangkapan layar sumber lama **sebelum** mengubah gaya. Gunakan data sintetis, periode, browser, skala, font, dan zona waktu yang sama. Bila akun uji tidak tersedia, gunakan respons tiruan di pengujian lokal dan tandai cakupannya.
2. Jalankan Playwright pada 1440×900, 1024×768, dan 390×844 dalam kedua tema. Uji juga tepat di sekitar breakpoint komponen yang berubah. Bandingkan login, dashboard, stok, penjualan, tabel kosong, modal pemetaan/HPP, kesalahan validasi, konfirmasi, dan konflik Undo.
3. Gunakan `toHaveScreenshot()` dengan acuan dari versi lama. Stabilkan animasi dan waktu. Tinjau perbedaan, termasuk perubahan akibat reset CSS Tailwind atau gaya bawaan shadcn/ui. Jangan memperbarui gambar acuan otomatis ketika tes gagal.
4. Uji juga alur pengguna. Pastikan pencarian, filter, pagination, kembali ke daftar, buka/tutup modal, dan fokus setelah dialog tetap bekerja. Pisahkan usulan desain baru dari migrasi dan tunggu persetujuan pengguna sebelum mengubah tampilan.

## 7. Roadmap migrasi

Jalankan bertahap dan simpan setiap tahap sebagai perubahan yang bisa ditinjau terpisah. Lanjutkan dari titik lanjut di awal dokumen. Mulai di tahap 0 hanya bila belum ada bukti pengujian. Centang setiap tahap setelah bukti kelulusannya tersedia. Catat penerimaan Cloud secara terpisah.

### Tahap 0–2 · Fondasi dan fungsi yang sudah memakai Supabase

- [x] **0 · Audit dan acuan.** Periksa `AGENTS.md`, `git status --short`, paket, migrasi, kedua HTML, dan empat XLSX. Identifikasi data lokal nyata dan demo tanpa mengubahnya. **Lulus bila** peta sumber, daftar kekurangan, dan acuan visual untuk bagian yang akan dipindah tersedia. [Bukti Tahap 0](web/tests/ACUAN.md).
- [x] **1 · Kerangka Next.js lokal.** Siapkan App Router, TypeScript strict, pnpm, lint, dan tes. Pertahankan sumber awal di tempat aman. Jika root masih berisi aplikasi lama, buat aplikasi di direktori terpisah seperti `web/`. Pindahkan CSS, login, sidebar, topbar, tema, dan halaman dashboard dengan data uji. **Lulus bila** build berhasil dan pemeriksaan bagian 6 untuk halaman tersebut lolos tanpa perubahan produksi. [Bukti Tahap 1](web/README.md#verifikasi-tahap-1).
- [x] **2 · Auth dan inventaris.** Hubungkan Supabase uji, sesi cookie, login, logout, dan pemuatan bisnis. Pindahkan pembacaan produk, pencarian barcode, tambah/edit, penyesuaian, dan riwayat stok. **Lulus bila** refresh mempertahankan sesi, akses antar-Owner ditolak, dan satu penyesuaian menghasilkan satu mutasi yang benar. Jika katalog gagal dimuat, tampilkan kesalahan dan cegah penulisan melalui katalog demo. [Bukti Tahap 2](web/README.md#verifikasi-tahap-2).

### Tahap 3–5 · Penjualan, Smart Import, dan Undo

- [x] **3 · Penjualan dan katalog tunggal.** Buat migrasi tambahan di lokal, kebijakan RLS, dan RPC penjualan. Petakan `db.products` ke produk bisnis aktif di semua form. Pisahkan pesanan manual, CSV Flocktow, dan riwayat marketplace. **Lulus bila** penjualan manual selesai memotong stok satu kali, pembatalan mengembalikannya satu kali, dan stok tidak cukup menggagalkan seluruh transaksi. Pastikan HPP lama tetap saat master berubah. [Bukti Tahap 3](web/README.md#verifikasi-tahap-3).
- [x] **4 · Smart Import.** Pindahkan parser dan aturan bisnis ke modul yang bisa diuji tanpa DOM. Selesaikan mode pratinjau dahulu, lalu pengiriman per bagian dan konfirmasi transaksi di database uji. **Lulus bila** semua angka bagian 8 cocok, penghasilan bisa masuk lebih dahulu, impor ulang aman, dan stok historis tetap. [Bukti Tahap 4](web/README.md#verifikasi-tahap-4).
- [x] **5 · Riwayat dan Undo.** Selesaikan tampilan riwayat dan RPC pembatalan. Uji lintas sesi dan lintas perangkat pada akun uji yang sama. **Lulus bila** perubahan yang tidak terkait, termasuk edit manual dan stok, tetap utuh. Konflik dan klik ganda tidak menghasilkan pembatalan sebagian. Rilis impor yang bisa menulis data bersama kemampuan Undo setelah keduanya lolos. [Bukti Tahap 5 lokal](web/README.md#verifikasi-tahap-5); perangkat kedua diemulasikan dengan konteks browser seluler independen.

**Catatan Tahap 4 (22 Desember 2026)** — Basis `development` di `cea2809`. [Smart Import](web/src/features/smart-import/) dan [migrasi lokal](supabase/migrations/20261222020000_smart_import.sql) lulus dengan empat XLSX sintetis. 24 pesanan, 18 diakui, 19 rincian keuangan, laba setelah HPP dan biaya Rp980.115. Impor ulang identik tidak menambah perubahan. Stok, mutasi dan pesanan manual tetap. `import_batches` membedakan kelompok contoh dan transaksi lain per sesi; `import_changes` mencatat nilai sebelum/sesudah dan versi untuk Tahap 5.

Validasi Windows: build, lint, TypeScript strict, 34 tes unit, 63 tes HTML/demo, 48 tes Supabase, 156 pemeriksaan pgTAP dan [81 acuan visual](web/tests/ACUAN.md#tambahan-tahap-4--smart-import) lulus. Simulasi pembaruan database dengan data uji Tahap 3 lulus 10 pemeriksaan tambahan. Belum diuji dengan ekspor penjual asli, Supabase hosted, Docker atau scanner fisik.

**Catatan Tahap 5 (22 Desember 2026)** — Basis `development` di `26d9829`, selesai di commit `a921f52`. [Riwayat Import](web/src/features/import-history/) dan [migrasi tambahan](supabase/migrations/20261222030000_import_history.sql) menyediakan riwayat per kelompok, dampak baca-saja, konfirmasi Undo atomik, penjagaan versi dan bukti pembatalan persisten. Data contoh dapat dibatalkan terpisah dari transaksi/iklan lain dalam sesi sama. HPP historis, edit manual, SKU yang dipakai/diubah atau dibutuhkan snapshot pemulihan, serta mutasi susulan dipertahankan. CSV memakai RPC penjualan dan kompensasi `sale_cancel` satu kali.

Build, ESLint, TypeScript strict, **40 tes unit, 69 tes HTML/demo, 53 tes Supabase, 249 pemeriksaan pgTAP dan 123 acuan visual** lulus. Pengujian upgrade dari skema/data Tahap 4 lulus **27/27**, mempertahankan nilai lama pada 13 tabel/view dan memungkinkan Undo riwayat lama yang dapat diverifikasi. Angka empat XLSX tetap sesuai bagian 8. Seluruh uji memakai data sintetis, salinan build dan klaster sekali pakai. Belum ada deployment, migrasi data pengguna, uji hosted, Docker, ekspor penjual asli atau perangkat fisik.

### Tahap 6–8 · Laporan dan peralihan

- [ ] **6.0 · Peralihan ke proyek Cloud lama.** Konfigurasi Cloud/origin HTTPS, audit API baca-saja dan panduan upgrade tersedia. Lint, TypeScript, build, 47 tes unit dan 69 tes HTML/demo lulus. Audit hingga Multi-Owner, perbandingan stok dan login awal Owner selesai. Verifikasi penyegaran sesi, logout, transaksi dan isolasi Owner pada bisnis uji masih terbuka. [Status terperinci](supabase/cloud/README.md#status-penerimaan).
- [ ] **6A · Operasional.** CRUD biaya, filter/periode/CSV, ringkasan tagihan, pembacaan iklan impor, retry/versi dan audit tersedia. ESLint, TypeScript, build `.next-6a`, 54 tes unit, 75 tes HTML/demo, 13 tes browser fixture HTTP serta 30 gambar Operasional lulus. Skema terdeteksi di Cloud dan 65 tes pgTAP lulus dalam memori. [Penerimaan yang tersisa](supabase/cloud/README.md#6-operasional--tahap-6a).
- [x] **6A.1 · Logo dan Material Symbols.** Logo login/sidebar dapat dipilih lewat `.env` atau `.env.local`; 38 SVG lokal termasuk 11 ikon yang sebelumnya kosong. ESLint, TypeScript, build `.next-branding`, 59 tes unit, 126 tes HTML/demo dan 13 tes Operasional lulus. [Bukti dan cakupan visual](web/tests/ACUAN.md#tahap-6a1--logo-dan-material-symbols).
- [ ] **6B · Investasi & Aset.** Pencatatan, harga perolehan, residu, masa manfaat termasuk pecahan tahun, jadwal, nilai buku, laporan periode dan CSV tersedia. ESLint, TypeScript, build `.next-branding`, 71 tes unit, 132 tes HTML/demo, 14 tes browser Investasi, 13 tes Operasional dan [42 gambar Investasi](web/tests/ACUAN.md#tahap-6b--investasi--aset) lulus. [Migrasi](supabase/migrations/20261226000000_assets.sql) dipasang pemilik dan diaudit. 72 pemeriksaan pgTAP lulus dalam memori. [Pengujian transaksi Cloud](supabase/cloud/README.md#7-investasi--aset--tahap-6b) masih menunggu.
- [ ] **6C · Absensi Host — Admin/Owner.** [Modul](web/src/features/attendance/) menyediakan profil, jadwal mingguan, shift malam, catat manual, koreksi dengan alasan dan riwayat, KPI, filter serta CSV. ESLint, TypeScript, build `.next-branding`, 84 tes unit, 138 tes HTML/demo, 15 tes Absensi, 14 Investasi, 13 Operasional dan [36 PNG Absensi](web/tests/ACUAN.md#tahap-6c--absensi-host) lulus. [Migrasi](supabase/migrations/20261226010000_host_attendance.sql) dan [104 tes pgTAP](supabase/tests/attendance.sql) lulus di PostgreSQL 17.5 dalam memori dengan identitas sintetis. Audit Cloud cocok. [Uji transaksi Cloud](supabase/cloud/README.md#8-absensi-host--tahap-6c) masih menunggu.
- [ ] **Multi-Owner · Setelah 6C.** [Migrasi](supabase/migrations/20261227000000_multi_owner.sql) menambah `business_members` serta memeriksa akses pada RLS dan 14 RPC. Data bisnis dibagikan, draf impor tetap per pengunggah. ESLint, TypeScript, build `.next-branding`, 84 tes unit, 198 Playwright (termasuk [18 akses Owner](web/tests/owner-access.spec.ts)) dan 607 pgTAP (termasuk [117 Multi-Owner](supabase/tests/multi_owner.sql)) lulus. Pemasangan dan audit Cloud selesai. [Penerimaan Cloud](supabase/cloud/README.md#9-multi-owner) menunggu uji hak akses, pencabutan dan transaksi dengan beberapa akun.
- [x] **6C.1 · Komponen UI/UX.** [Panduan komponen](web/README.md#tahap-6c1--komponen-uiux): satu Toaster Sonner, Alert dan konfirmasi bersama dari shadcn/ui (Radix + Tailwind), ganti tema langsung, reset hanya untuk akun demo, serta satu aksi utama di topbar. Navigasi pratinjau HTML mengikuti React. Build `.next-ui`, ESLint, TypeScript, 84 Vitest, 252 Playwright dan 607 pgTAP lulus pada putaran akhir. [Acuan visual dan hasil regresi](web/tests/ACUAN.md#tahap-6c1--komponen-uiux).
- [x] **Skill proyek.** [Sebelas skill OpenCode](web/README.md#skill-proyek-dan-retry-penjualan) terpasang di `.agents/skills/`, termasuk delapan skill antarmuka 6F. Pertahankan penyesuaian keamanan `shadcn` saat memperbarui.
- [x] **Retry Penjualan.** [Migrasi tambahan](supabase/migrations/20261227010000_sale_retry.sql) menangani dua aturan unik Penjualan. [Uji terisolasi](web/tests/ACUAN.md#retry-penjualan-serentak): 63/300 pasangan gagal sebelum perbaikan, 1.000/1.000 lulus sesudahnya. Pemasangan dan audit 01/02 Cloud terverifikasi. Penerimaan transaksi dua sesi di Cloud tetap terbuka pada Multi-Owner.
- [ ] **6G · Mode Host.** Sedang dikerjakan bertahap. Aturan, urutan dan kriteria lulus ada di [Tahap 6G](#tahap-6g--mode-host). Jangan menambahkan gaji atau pengeluaran otomatis.
- [x] **6D · Pemasukan & Pengeluaran — implementasi dan verifikasi sintetis.** [Laporan React](web/src/features/finance/) menggabungkan Penjualan, marketplace, Operasional dan Investasi. Saldo awal meneruskan mutasi sebelumnya dari Rp0. Pembelian aset keluar sekali; penyusutan hanya mengurangi laba. Sidebar dan notifikasi Keuangan mengikuti bisnis aktif. [Aturan laporan](web/README.md#pemasukan--pengeluaran--tahap-6d) dan [bukti otomatis](web/tests/ACUAN.md#tahap-6d--pemasukan--pengeluaran). Tidak perlu migrasi SQL untuk 6D.
- [ ] **6D · Penerimaan Cloud.** Cocokkan laporan pada sesi Owner nyata. Jalankan [skenario transaksi](supabase/cloud/README.md#11-pemasukan--pengeluaran--tahap-6d) hanya di bisnis sintetis terpisah yang disetujui. Pengguna mengizinkan pengembangan 6E sambil menunggu.
- [x] **6E · Dashboard dan rekonsiliasi laba — implementasi dan verifikasi sintetis.** [Dashboard](web/src/features/dashboard/) dan sidebar tujuh menu Owner berbagi [periode serta perhitungan Keuangan](web/src/features/finance/report.ts). Kartu **Laba Bersih** merinci omzet, HPP, biaya, penyusutan, laba dan kas. Ada peringatan saat data marketplace atau katalog belum lengkap. Jika laporan gagal dibaca, laba tampil `—`. Tidak perlu migrasi SQL untuk 6E. [Bukti otomatis](web/tests/ACUAN.md#tahap-6e--dashboard-dan-rekonsiliasi-laba).
- [ ] **6E · Penerimaan Cloud.** Cocokkan tanggal, laba, arus kas dan rincian produk melalui [pemeriksaan baca-saja](supabase/cloud/README.md#12-dashboard-dan-rekonsiliasi-laba--tahap-6e). Pengujian transaksi, isolasi dan pencabutan akses menunggu bisnis uji terpisah.
- [x] **6F · Penyempurnaan login dan bahasa antarmuka — implementasi dan verifikasi sintetis.** [Login](web/src/features/auth/) memiliki Wave, Bars dan Galaxy, sakelar Animasi, Auto, Jeda/Putar, navigasi keyboard dan dukungan pengurangan gerak. Tujuh menu Owner, formulir, notifikasi, pratinjau dan pesan pemulihan memakai bahasa sehari-hari. Smart Import, CSV, Undo dan Marketing menjelaskan tujuan penyimpanan dan dampaknya. [Bukti dan tinjauan antarmuka](web/tests/ACUAN.md#tahap-6f--login-dan-bahasa-antarmuka).
- [ ] **Marketing · Integrasi ditunda.** Pertahankan Marketing Campaign, Ringkasan Marketing, editor dan ROAS dengan contoh lokal per akun. Nilai dari campaign tidak memengaruhi laporan bisnis. Beban iklan dari impor yang sudah dikonfirmasi tetap masuk melalui Operasional.
- [ ] **7 · Persiapan Produksi dan Deployment.** Audit fitur dan keamanan, pisahkan demo dari produksi, verifikasi build, lalu uji deployment Vercel pada proyek Cloud yang sama. **Lulus bila** bagian 9 terpenuhi, selisih telah dijelaskan, pemilik menyetujui rilis dan pemeriksaan setelah deployment lulus.
- [ ] **8 · Pengembangan lanjutan.** Pertimbangkan izin per peran selain Owner dan Host, beberapa toko, API resmi, OAuth, webhook, dan antrean. Instagram serta WhatsApp menyusul sesuai prioritas pemilik. Fase ini di luar lingkup migrasi awal.

**Bukti 6D · 27 Desember 2026.** Build produksi `.next-6d`, ESLint, TypeScript, 96/96 Vitest dan 217/217 Playwright lulus (144 HTML/demo, 12 Keuangan, 32 Operasional/Owner, 14 Investasi, 15 Absensi). `pnpm check:cloud` hanya melakukan GET: proyek sesuai, Auth tersedia dan 27/27 objek menolak anon. [Rincian perhitungan serta bukti visual](web/tests/ACUAN.md#tahap-6d--pemasukan--pengeluaran).

**Bukti 6E · 27 Desember 2026.** Build produksi `.next-6e`, ESLint, TypeScript, 100/100 Vitest dan 247/247 Playwright lulus (150 HTML/demo, 24 Dashboard, 12 Keuangan, 32 Operasional/Owner, 14 Investasi, 15 Absensi). [12/12 PNG Dashboard dan kartu laba](web/tests/ACUAN.md#tahap-6e--dashboard-dan-rekonsiliasi-laba) cocok dengan acuan HTML. Regresi lima menu lain mengecualikan kartu laba demo dan titik notifikasi lama; tes memeriksa nilai bisnis serta indikatornya secara terpisah. Halaman login mode Cloud lulus 6/6 kombinasi ukuran/tema tanpa autentikasi. `pnpm check:cloud` (GET) memverifikasi proyek dan Auth; 27/27 objek menolak anon dengan HTTP 401. Penerimaan sesi Owner dan transaksi Cloud tetap terbuka.

**Acuan 6B untuk 6D/6E.** Kartu **Depresiasi / Tahun** membuka laporan seluruh aset yang belum dihapus. Tujuh aset sintetis pada November 2026: nilai buku awal Rp44.440.747,59 + pembelian Rp0 − penyusutan Rp736.062,30 = nilai buku akhir Rp43.704.685,29. Keuangan dan fungsi Dashboard menghasilkan penyusutan yang sama dengan masukan tersebut. Status Nonaktif mengeluarkan aset dari KPI aktif; belum ada tanggal penghentian penyusutan. Lihat [aturan dan hasil verifikasi](web/README.md#investasi--aset--tahap-6b).

**Bukti 6F · 27 Desember 2026.** Build produksi `.next-6f`, ESLint, TypeScript, 102/102 Vitest dan 250/250 Playwright lulus (122 HTML/branding, 31 demo, 24 Dashboard, 12 Keuangan, 32 Operasional/Owner, 14 Investasi dan 15 Absensi). [73 PNG baru](web/tests/baselines/win32/branding/ui-6f/) terpisah dari pembanding sebelumnya. Login mode Cloud tanpa sesi lulus 8/8 kombinasi ukuran dan tema; GET `pnpm check:cloud` memverifikasi proyek dan Auth serta penolakan anonim 27/27 objek (401). Tidak ada penulisan Cloud atau migrasi SQL. Logout Owner utama, penerimaan 6D/6E dan uji transaksi Cloud tetap terbuka.

### Tahap 6G · Mode Host

Host bekerja di studio dan di rumah, dan bisa punya beberapa shift sehari. Aturan berikut sudah disetujui pengguna. Kerjakan tahapnya berurutan.

| Hal | Aturan |
| --- | --- |
| Lokasi shift | **Studio** wajib memindai QR untuk check-in dan check-out. **Rumah** cukup menekan tombol, dan Owner melihat tanda **Rumah** pada catatannya. Versi awal tidak memakai GPS atau selfie. |
| QR studio | Berisi tautan yang berganti tiap 30 detik dan berlaku maksimal 90 detik. Dipindai dengan kamera bawaan HP. Database memeriksa kode, akun, shift dan waktu dengan jam server. |
| Waktu | Shift satu Host tidak boleh bertumpuk. Check-in dibuka 30 menit sebelum shift. Toleransi terlambat tetap 5 menit. |
| Lupa check-out | Setelah jadwal lewat, shift berikutnya tetap bisa dimulai. Catatan lama menjadi **Perlu Koreksi** dan jamnya tidak dihitung sampai Owner melengkapi. |
| Sesi live | Dimulai setelah check-in dan diakhiri sebelum check-out. Boleh beberapa sesi per shift, tetapi tidak bersamaan. Dicatat manual lewat tombol, di Studio maupun Rumah. Sesi yang lupa diakhiri ikut **Perlu Koreksi**; Owner melengkapi sesi dahulu, lalu absensinya. |
| Koreksi absensi | Hanya oleh Owner, dengan alasan. |
| Akun | Satu halaman login untuk semua peran. Owner membuat akun Host dari dashboard. Host mendapat kata sandi sementara yang wajib diganti saat pertama masuk. Undangan email tidak dipakai. |
| Halaman Host | `/host` mengutamakan HP: Beranda, Jadwal dan Riwayat. Host hanya melihat datanya sendiri. |
| Hak akses | Akun Host dan akun layar QR studio disimpan di `host_accounts`, terpisah dari `business_members`. Dengan begitu `owner_business()` tetap menutup data Owner. Kunci QR di `studio_screens` tidak terbaca lewat API. Secret key Supabase hanya dipakai di server. |
| Gaji | Belum dihitung atau dibukukan. Skemanya menunggu informasi dari pengguna. |

- [x] **6G.1 · Beberapa shift per Host — implementasi dan verifikasi sintetis.** [Migrasi](supabase/migrations/20270101000000_multi_shift.sql) menambah urutan dan lokasi shift, serta satu catatan per shift per tanggal. [Kelola Host, Catat Absensi, jadwal, KPI dan CSV](web/README.md#beberapa-shift-per-host--tahap-6g1) mengikutinya. [Bukti otomatis](web/tests/ACUAN.md#tahap-6g1--beberapa-shift-per-host).
- [ ] **6G.1 · Penerimaan Cloud.** Pengguna sudah memasang migrasi dan [audit 01 sesudahnya sesuai](supabase/cloud/README.md#1-pemeriksaan-yang-sudah-dilakukan). **Lulus bila** audit sesuai, hasil 02 dan 07 identik, serta dua shift sehari tercatat terpisah di bisnis uji.
- [x] **6G.2 · Akun Host — implementasi dan verifikasi sintetis.** Owner membuat akun, mengatur ulang kata sandi dan mencabut akses dari **Kelola Host → Daftar Host → Akun**. Setelah wajib ganti kata sandi, `/host` menampilkan shift hari ini dan jadwal mingguan. [Pengujian langsung](web/tests/ACUAN.md#tahap-6g2--akun-host) memastikan Host tidak dapat membaca data Owner atau Host lain melalui API.
- [ ] **6G.2 · Penerimaan Cloud.** [Migrasi akun](supabase/migrations/20270101010000_host_accounts.sql) terpasang dan [audit 01 sesudahnya sesuai](supabase/cloud/README.md#1-pemeriksaan-yang-sudah-dilakukan). Uji pengelolaan akun, isolasi dan [audit 08](supabase/cloud/README.md#penerimaan-6g2-dan-audit-08) di bisnis sintetis yang disetujui.
- [x] **6G.3 · Absensi mandiri — implementasi dan verifikasi sintetis.** Check-in dan check-out di `/host`, layar studio di `/layar` dengan [QR yang berganti](web/README.md#absen-mandiri-dan-qr-studio--tahap-6g3), dan status **Perlu Koreksi**. [Pengujian langsung](web/tests/ACUAN.md#tahap-6g3--absen-mandiri-dan-qr-studio): kode kedaluwarsa ditolak dan dua sesi Host yang mengirim bersamaan menghasilkan satu catatan.
- [ ] **6G.3 · Penerimaan Cloud.** Tabel dari [migrasi absen mandiri](supabase/migrations/20270101020000_self_attendance.sql) sudah terlihat di API. Cocokkan 01/02/07 sesudah pemasangan, lalu jalankan [penerimaan 6G.3 dan audit 09](supabase/cloud/README.md#penerimaan-6g3-dan-audit-09) di bisnis sintetis yang disetujui.
- [x] **6G.4 · Sesi live, riwayat pribadi dan pantauan Owner — implementasi dan verifikasi sintetis.** `/host` memiliki Beranda, Jadwal dan Riwayat, serta tombol Mulai Live dan Akhiri Live. Owner memakai tab [Pantauan Live](web/README.md#sesi-live-riwayat-dan-pantauan--tahap-6g4). Sesi live selalu berada di dalam jam kerja, termasuk setelah koreksi sesi atau absensi: [bukti otomatis dan layanan asli](web/tests/ACUAN.md#tahap-6g4--sesi-live-riwayat-dan-pantauan).
- [ ] **6G.4 · Penerimaan Cloud.** Setelah audit 6G.3 cocok dan [migrasi sesi live](supabase/migrations/20270102000000_live_sessions.sql) dipasang, periksa 01/02/07 dan 31 objek di API, lalu jalankan [penerimaan 6G.4](supabase/cloud/README.md#penerimaan-6g4) di bisnis sintetis yang disetujui.
- [ ] **6G.5 · Uji nyata.** Scan QR dari HP pada proyek Cloud. Memerlukan bisnis uji terpisah dan pratinjau Vercel, karena aplikasi hanya menerima HTTPS atau localhost. **Lulus bila** semua alur berhasil di bisnis uji tersebut.

**Bukti 6G.1 · 1 Januari 2027.** Build produksi `.next-6f`, ESLint, TypeScript, 106/106 Vitest dan 261/261 Playwright lulus (122 HTML/branding, 34 demo, 24 Dashboard, 12 Keuangan, 32 Operasional/Owner, 14 Investasi dan 23 Absensi). [30 PNG baru](web/tests/baselines/win32/branding/ui-6g/) terpisah dari pembanding sebelumnya. Di PostgreSQL 17.5 dalam memori, [663/663 pgTAP](supabase/README.md#isi-skema-dan-data-uji) lulus, dan simulasi upgrade mempertahankan semua data Absensi lama serta 15 nilai inventaris. Tes gambar `stok-390-light` [belum stabil](web/tests/ACUAN.md#hasil-6g1) sejak sebelum 6G.1. Pengguna memasang migrasi sesudah pengujian ini. Audit dan uji transaksi di Cloud masih terbuka.

**Bukti 6G.2 · 1 Januari 2027.** Build produksi `.next-6f`, TypeScript, ESLint, 126/126 Vitest dan 282/282 Playwright utama lulus, termasuk 21 skenario Akun Host dan [24 PNG baru](web/tests/baselines/win32/branding/ui-6g2/). [872/872 pgTAP](supabase/README.md#akses-host-dan-pemulihan-akun) lulus, termasuk 209 untuk akun. Simulasi upgrade mempertahankan inventaris dan absensi. Dengan Supabase Auth, PostgREST dan PostgreSQL sekali pakai, tiga Host di dua bisnis hanya melihat data sendiri. Dua Owner yang mencatat shift yang sama menghasilkan satu catatan. Reset serentak menghasilkan satu kata sandi. Sesi lama kehilangan akses sesudah reset dan pencabutan. [Hasil dan batas pengujian](web/tests/ACUAN.md#tahap-6g2--akun-host).

**Regresi arsip.** [54/54 Playwright tambahan](web/tests/ACUAN.md#regresi-arsip-tahap-25) lulus pada klaster sekali pakai. Pembanding Stok, Riwayat Import, CSV dan Undo yang berbeda sejak 6F dipisahkan untuk suite ini setelah diperiksa dengan build `1747f5c`. PNG lama dan ambang perbandingan dipertahankan.

**Cloud 6G.2.** GET `pnpm check:cloud` mengonfirmasi proyek lama, pendaftaran mandiri nonaktif dan kunci Auth Admin diterima. Ke-27 objek lama menolak anon; `host_accounts` masih 404, sehingga pemeriksaan keluar dengan kode 1. Hak baca `auth.sessions` dan perilaku akun di proyek lama masih harus dibuktikan. Tidak ada penulisan Cloud oleh agen.

**Bukti 6G.3 · 2 Januari 2027.** Build produksi `.next-6f`, TypeScript, ESLint, 145/145 Vitest dan 294/294 Playwright utama lulus, termasuk 12 skenario absen mandiri dan [42 PNG baru](web/tests/baselines/win32/branding/ui-6g3/). [991/991 pgTAP](supabase/README.md#isi-skema-dan-data-uji) lulus, termasuk 116 untuk absen mandiri, dan regresi arsip 54/54 lulus. Simulasi upgrade 6G.2 → 6G.3 mempertahankan baris lama serta hasil 02 dan 07. Dengan Supabase Auth, PostgREST dan PostgreSQL sekali pakai, dua sesi yang mengirim bersamaan menghasilkan satu catatan, kode kedaluwarsa atau dari bisnis lain ditolak, dan pencabutan layar menutup sesinya. Pemindaian dengan kamera ponsel belum diuji. [Hasil dan batas pengujian](web/tests/ACUAN.md#tahap-6g3--absen-mandiri-dan-qr-studio).

**Cloud 6G.3.** GET `pnpm check:cloud` mengonfirmasi proyek lama, pendaftaran mandiri nonaktif dan kunci Auth Admin diterima. 28 objek menolak anon, termasuk `host_accounts`; `studio_screens` masih 404, sehingga pemeriksaan keluar dengan kode 1. Migrasi 6G.3 saat itu belum dipasang. Tidak ada penulisan Cloud oleh agen.

**Bukti 6G.4 · 2 Januari 2027.** Build produksi `.next-6f`, TypeScript, ESLint, 161/161 Vitest dan 309/309 Playwright utama lulus, termasuk 15 skenario sesi live dan [96 PNG baru](web/tests/baselines/win32/branding/ui-6g4/). [1103/1103 pgTAP](supabase/README.md#isi-skema-dan-data-uji) lulus, termasuk 109 untuk sesi live, dan regresi arsip 54/54 lulus. Simulasi upgrade 6G.3 → 6G.4 mempertahankan baris lama serta hasil 02 dan 07. Dengan Supabase Auth, PostgREST dan PostgreSQL sekali pakai, dua HP serentak menghasilkan satu sesi dan sepuluh balapan Mulai Live melawan check-out tidak meninggalkan sesi terbuka. Belum ada tombol untuk menghapus sesi, sehingga absensi yang sudah memiliki sesi tidak bisa diubah menjadi Izin atau Tidak Hadir. [Hasil dan batas pengujian](web/tests/ACUAN.md#tahap-6g4--sesi-live-riwayat-dan-pantauan).

**Cloud 6G.4.** GET `pnpm check:cloud`: 29 objek menolak anon, termasuk `studio_screens`; `live_sessions` dan `live_session_changes` masih 404, sehingga pemeriksaan keluar dengan kode 1. Migrasi 6G.4 belum dipasang. Tidak ada penulisan Cloud oleh agen.

**Pembanding audit.** Simpan salinan 01/02/07 milik pengguna sebelum menerima ekspor baru. Hasil 02 di ruang kerja sudah berbeda dari salinan `1747f5c`: satu mutasi tambahan, saldo stok dan buku mutasi sama-sama berkurang satu unit, tanpa selisih antarkeduanya. Kedua berkas tersebut tidak membuktikan waktu perubahan terhadap pemasangan 6G.1. Konfirmasikan rentang audit dan gunakan pasangan hasil tepat sebelum dan sesudah migrasi. Simpan ekspor terpisah dari commit aplikasi.

### Tahap 7 · Persiapan Produksi dan Deployment

1. **Audit fitur dan akses.** Tuntaskan penerimaan modul Owner, rekonsiliasi penjualan, stok dan keuangan, sesi, pencabutan dan isolasi lintas bisnis. Verifikasi RLS, hak eksekusi RPC dan penolakan anon. Uji tulis hanya pada bisnis sintetis yang disetujui.
2. **Pisahkan demo dan produksi.** Sebelum rilis, sepakati perlakuan Marketing dengan pemilik. Selama 6E kedua bagian Marketing tetap menampilkan contoh lokal. Pastikan akun produksi tidak menerima data contoh, kontrol reset, pratinjau impor lokal atau nilai demo saat pembacaan gagal. Periksa keterangan mode di login, Penjualan, Smart Import dan CSV agar tujuan penyimpanan serta dampak stok jelas. Data dummy HTML tidak dimigrasikan atau dihapus. Jangan menjalankan seed, membuat ulang Owner, memetakan ulang ID, mengimpor XLSX contoh ke bisnis pemilik atau menghitung ulang stok lama.
3. **Build produksi.** Dari `web/`, pasang dependensi dengan lockfile, jalankan pemeriksaan bagian 9 dan `pnpm build`. Periksa logo, aset, rute privat, cache, cookie, log dan bundle klien. Simpan revisi Git, daftar migrasi yang benar-benar terpasang serta cara kembali ke versi kompatibel.
4. **Vercel.** Pengguna menyiapkan pratinjau dan produksi dengan root `web/`, `FLOCKTOW_MODE=supabase`, URL dan publishable key proyek Cloud lama, serta `FLOCKTOW_APP_URL` sesuai origin HTTPS persis untuk tiap lingkungan. Uji pratinjau sebelum persetujuan dan deployment produksi manual. Jangan sertakan secret atau `service_role` di klien.
5. **Sesudah deployment.** Periksa login, refresh, logout, akses kedua Owner, semua menu, filter, ekspor, logo dan tema. Bandingkan inventaris dan angka laporan dengan acuan sebelum rilis. Ulangi skenario tulis pada bisnis uji saja. Jika ada regresi, hentikan operasi terdampak, pulihkan versi aplikasi kompatibel dan cocokkan transaksi terbaru tanpa menimpa data Cloud.

## 8. Dataset dan angka acuan

Periode **1–19 Desember 2026**. Pilih keempat file melalui **Penjualan → Smart Import**. Untuk membandingkan angka, batasi hasil pada transaksi uji. Jangan memasukkan transaksi demo lain atau biaya operasional umum.

| File | Lembar yang diproses |
| --- | --- |
| `Shopee_Order.all_20261201-20261219.xlsx` | `Pesanan` |
| `Shopee_Income.sudah-dilepas_20261201-20261219.xlsx` | `Income` dan `Adjustment` |
| `TikTokShop_OrderSKUList_20261219.xlsx` | `OrderSKUList` |
| `TikTokShop_income_20261219220000.xlsx` | `Order details` |

Dari 10 lembar, 5 diproses. Lewati ringkasan, perbandingan ongkir, catatan penarikan, dan penjelasan biaya agar tidak dihitung dua kali. Setiap marketplace memiliki 12 pesanan, terdiri dari 9 selesai, 1 batal, dan 2 diproses. Totalnya **24 pesanan unik, 18 diakui, dan 19 rincian keuangan** termasuk koreksi ongkir Shopee sebesar −Rp2.000.

| Metrik dalam rupiah | Shopee | TikTok Shop | Total |
| --- | ---: | ---: | ---: |
| Penjualan bersih | 1.349.000 | 1.943.000 | 3.292.000 |
| Refund yang sudah diperhitungkan | 187.000 | 18.000 | 205.000 |
| Admin yang termasuk biaya efektif | 107.920 | 145.725 | 253.645 |
| Biaya efektif marketplace | 155.240 | 220.645 | 375.885 |
| Dana neto setelah penyesuaian | 1.193.760 | 1.722.355 | 2.916.115 |
| HPP | 877.000 | 1.059.000 | 1.936.000 |
| **Laba setelah HPP dan biaya marketplace** | **316.760** | **663.355** | **980.115** |

Rp980.115 masih sebelum biaya operasional dan penyusutan. Tarif dalam data uji adalah simulasi. Untuk mereproduksi HPP, gunakan katalog demo di lingkungan uji. HPP unit dalam rupiah untuk `FLK-1001` sampai `FLK-1012` berturut-turut adalah `32000, 45000, 58000, 71000, 84000, 97000, 110000, 32000, 45000, 58000, 71000, 84000`.

## 9. Daftar uji penerimaan

Kotak di bawah melacak bukti otomatis pada data sintetis. Tahap 5 menggunakan klaster sekali pakai untuk impor dan Undo. Tahap 6D dan 6E menggunakan Vitest dan Playwright dengan fixture HTTP tanpa database. [Penerimaan Cloud](supabase/cloud/README.md#status-penerimaan) dan kesiapan rilis masih terbuka.

- [x] Impor empat file sekaligus. Cocokkan jumlah dan nominal pada bagian 8. Stok fisik tetap.
- [x] Impor ulang file identik. Tidak ada perubahan atau duplikasi.
- [x] Impor penghasilan lebih dahulu. Ada 18 nomor menunggu pasangan. Setelah pesanan masuk, jumlah yang menunggu menjadi nol. Uji juga urutan sebaliknya.
- [x] Buka **Penjualan → Riwayat Import → Data dummy Desember 2026 → Undo Import**. Uji Batal, lalu Konfirmasi Undo. Pastikan pesanan, rincian keuangan, pengeluaran, dan stok kembali sesuai kondisi awal. Riwayat pembatalan tetap ada.
- [x] Campur dummy dengan transaksi lain dalam satu konfirmasi. Batalkan hanya data dummy. Periksa transaksi manual, penjualan lain, dan biaya iklan tetap utuh.
- [x] Uji dua impor yang memperbarui pesanan sama, koreksi manual setelah impor, dan SKU baru yang sudah dipakai. Lindungi perubahan yang lebih baru.
- [x] Uji Undo CSV setelah ada mutasi stok lain. Uji pergantian akun, data berubah di tab lain, dan kegagalan penyimpanan.
- [x] **Keuangan 6D.** Empat XLSX bagian 8 menghasilkan 18 mutasi nonnol: Rp2.918.115 masuk − Rp2.000 keluar = Rp2.916.115 neto. Laba sebelum operasional dan penyusutan Rp980.115. Penyusutan tujuh aset pada November Rp736.062,30. Saldo lintas periode, piutang, biaya lunas/belum dibayar, pembelian aset, retur, koreksi HPP dan iklan sesuai hasil yang diharapkan.
- [x] **Antarmuka 6D.** 18/18 PNG area laporan cocok pada tiga ukuran dan dua tema. Uji filter, ekspor semua halaman, penyegaran tab dan dua Owner sintetis, termasuk akses dicabut dan penolakan laporan parsial.
- [ ] **Keuangan Cloud.** Periksa dua sesi Owner, rekonsiliasi dan ekspor sesuai [checklist 6D](supabase/cloud/README.md#11-pemasukan--pengeluaran--tahap-6d).
- [x] **Dashboard 6E.** Empat XLSX menghasilkan 18 pesanan diakui, omzet Rp3.292.000, HPP Rp1.936.000, profit kotor Rp1.356.000, biaya efektif Rp375.885 dan laba Rp980.115 sebelum operasional serta penyusutan. Cocokkan nominal hingga sen di perhitungan Dashboard, Keuangan dan sidebar, serta nilai yang dibulatkan di KPI dan sidebar. Periksa pula bisnis kosong, retur, diskon, lintas periode dan perubahan campaign lokal.
- [x] **Antarmuka 6E.** 12/12 PNG isi Dashboard dan laba sidebar cocok pada tiga ukuran dan dua tema. Periksa filter pengiriman/kanal, peringkat, detail stok, rekonsiliasi, dua Owner sintetis, kegagalan baca dan pergantian periode di tujuh menu.
- [ ] **Dashboard Cloud.** Ulangi [checklist 6E](supabase/cloud/README.md#12-dashboard-dan-rekonsiliasi-laba--tahap-6e) dengan sesi Owner nyata.
- [x] **Absensi 6G.1.** Pada simulasi upgrade, seluruh data Absensi lama identik sesudah migrasi. Dua shift sehari menghasilkan dua catatan dengan lokasi masing-masing. Shift bertumpuk, catatan ganda untuk shift yang sama dan perubahan dari tab lain ditolak.
- [ ] **Absensi Cloud.** Cocokkan hasil sesudah pemasangan sesuai [penerimaan 6G.1](supabase/cloud/README.md#penerimaan-6g1).
- [x] **Akun Host 6G.2.** Periksa pembuatan, ganti sandi wajib, sesi lama, reset, pencabutan dan pemulihan. Data Owner dan Host lain tetap tertutup lewat API langsung.
- [ ] **Akun Host Cloud.** Ikuti [pemeriksaan 6G.2](supabase/cloud/README.md#penerimaan-6g2-dan-audit-08) dengan akun uji terpisah.
- [x] **Absen mandiri 6G.3.** Periksa batas waktu, QR kedaluwarsa dan dari bisnis lain, dua sesi bersamaan, jawaban yang hilang, lupa check-out dan pencabutan layar. Akun layar tidak membuka data bisnis.
- [ ] **Absen mandiri Cloud.** Ikuti [pemeriksaan 6G.3](supabase/cloud/README.md#penerimaan-6g3-dan-audit-09) dengan akun uji terpisah.
- [x] **Sesi live 6G.4.** Periksa dua HP serentak, check-out saat live, jawaban yang hilang, lupa mengakhiri, koreksi di luar jam kerja, koreksi serentak dan isolasi riwayat Host.
- [ ] **Sesi live Cloud.** Ikuti [penerimaan 6G.4](supabase/cloud/README.md#penerimaan-6g4) dengan akun uji terpisah.

### Pemeriksaan tambahan untuk implementasi baru

- [x] **File dan volume.** Uji ID TikTok panjang dan SKU dengan nol di depan. Coba file tepat di batas 24 MB, file di atas batas, dan berkas rusak. Pastikan kegagalan bisa dipahami pengguna dan tidak menghasilkan transaksi.
- [x] **Keamanan.** Uji tanpa login, Owner A dan Owner B. Tolak pembacaan, pembuatan, perubahan, atau Undo lintas bisnis melalui antarmuka, endpoint, dan pemanggilan RPC langsung. Cek juga tabel staging, riwayat, file privat bila digunakan, serta data yang tersisa di cache saat berganti akun. File asli tetap di browser; tidak ada arsip Storage privat pada tahap ini.
- [x] **Ketahanan.** Simulasikan satu bagian unggahan hilang, pengiriman bagian ganda, tab ditutup, gagal di tengah transaksi, dan retry setelah timeout. Pastikan tidak ada penjualan parsial. Dua pengguna yang mengonfirmasi atau membatalkan impor yang sama tidak boleh menggandakan efek. Uji serentak Tahap 5 memakai dua sesi akun Owner yang sama. Pengujian serentak dua UID berbeda masih menunggu bisnis uji Cloud.
- [ ] **Kesetaraan hasil.** Ulangi perbandingan visual bagian 6 dan pastikan rincian pesanan, ringkasan dashboard, serta laporan keuangan memakai definisi yang sama. Uji data sintetis dahulu, lalu contoh ekspor asli yang telah disamarkan bila tersedia.
- [ ] **Bukti rilis.** Catat revisi Git, versi migrasi, target lingkungan, hasil uji, gambar perbandingan, dan cara kembali ke versi sebelumnya. Jangan menandai pekerjaan selesai jika pengujiannya baru direncanakan.

### Perintah pemeriksaan untuk OpenCode

Gunakan dari `web/` setelah dependensi dan Chromium tersedia. Agar terpisah dari server interaktif, tetapkan `$env:FLOCKTOW_BUILD_DIR='.next-6f'` di PowerShell sebelum build dan pertahankan nilainya selama pengujian. Jalankan keenam suite fixture HTTP bergantian karena semuanya memakai port 3212 dan 54321. `test:accounts` juga memakai 3213. Unit test dan Playwright berikut tidak membutuhkan database lokal.

```sh
pnpm exec eslint .
pnpm typecheck
pnpm exec vitest run
pnpm build
pnpm exec playwright test
pnpm test:expenses
pnpm test:assets
pnpm test:attendance
pnpm test:accounts
pnpm test:finance
pnpm test:dashboard
pnpm check:cloud
```

`check:cloud` hanya mengirim GET untuk pengaturan Auth, penerimaan kunci server pada UID kosong dan akses anonim dengan `limit=0`. Lanjutkan dengan [audit SQL Cloud](supabase/cloud/README.md). Perintah native `test:db`/`test:local` adalah arsip regresi Tahap 2–5 untuk klaster sekali pakai, bukan prasyarat development atau perintah untuk Cloud.

Lihat [cara menjalankan](web/README.md#tes-tanpa-database-lokal).

Jika satu alat belum tersedia, laporkan tes yang belum berjalan dan selesaikan pemeriksaan lain yang tidak bergantung padanya. Pada akhir setiap sesi, catat tahap terakhir yang terbukti lulus, berkas yang berubah, hasil uji nyata, dan tugas terkecil yang dapat dilanjutkan.

## 10. Dokumentasi resmi untuk implementasi

- Next.js — [Versi 16](https://nextjs.org/docs/app/guides/upgrading/version-16), [Server dan Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components), [akses data dan Route Handlers](https://nextjs.org/docs/app/guides/backend-for-frontend), [batas Server Actions](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions), [otorisasi](https://nextjs.org/docs/app/guides/authentication).
- Supabase — [SSR untuk Next.js](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [fungsi database](https://supabase.com/docs/guides/database/functions), [migrasi SQL](https://supabase.com/docs/guides/deployment/database-migrations), [pengujian database](https://supabase.com/docs/guides/database/testing), [perintah uji pgTAP](https://supabase.com/docs/reference/cli/supabase-test-db).
- Alat bantu — [SheetJS dan Web Workers](https://docs.sheetjs.com/docs/demos/bigdata/worker/), [perbandingan visual Playwright](https://playwright.dev/docs/test-snapshots), [Next.js di Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs).
