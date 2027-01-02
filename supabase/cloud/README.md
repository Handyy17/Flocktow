# Tahap 6.0–6G.4 dan Multi-Owner · Supabase Cloud Flocktow

Development Next.js di localhost dan deployment menggunakan **proyek Cloud
yang sama** dengan HTML inventaris. Docker, WSL, Supabase lokal dan PostgreSQL
lokal tidak diperlukan untuk alur ini. Migrasi tetap dilacak di Git.

**Menambah atau mencabut Owner pada bisnis yang sama:** ikuti
[panduan Multi-Owner](#9-multi-owner). Akun dibuat atau dipilih di
**Authentication → Users**. Administrator mengatur akses di SQL Editor.
Skrip 03 membuat bisnis uji terpisah.

**Sesudah Multi-Owner:** ikuti [perbaikan retry Penjualan dan uji transaksi](#10-retry-penjualan-dan-uji-transaksi).
Migrasi `sale_retry` telah terverifikasi di Cloud. Jangan mengulanginya.
Kedua UID telah lulus pemeriksaan 04 dan pengguna mengonfirmasi stok cocok.
Pertahankan akses keduanya. Uji 06 khusus bisnis sintetis.
[Keuangan 6D](#11-pemasukan--pengeluaran--tahap-6d) dan
[Dashboard 6E](#12-dashboard-dan-rekonsiliasi-laba--tahap-6e)
menggunakan skema yang sudah ada.

**Langkah berikutnya:** [6G.1](#13-beberapa-shift-per-host--tahap-6g1) dan
[6G.2](#14-akun-host--tahap-6g2) sudah terpasang dan auditnya sesuai. Tabel
[6G.3](#15-absen-mandiri-dan-qr-studio--tahap-6g3) sudah terlihat lewat API,
tetapi audit SQL sesudah pemasangan belum diterima. Jangan mengulang ketiganya.
Cocokkan 6G.3 dahulu, lalu pasang
[sesi live 6G.4](#16-sesi-live-dan-pantauan--tahap-6g4).

## 1. Pemeriksaan yang sudah dilakukan

23 Desember 2026, `pnpm check:cloud` membaca konfigurasi yang sudah tersedia
di `web/.env` (diabaikan Git), membandingkan URL dengan HTML inventaris, lalu
mengirim **GET** ke Auth dan Data API. Tidak ada login, RPC, atau data bisnis
yang diambil; pemeriksaan tabel memakai `select=*&limit=0`.

- Proyek sesuai HTML lama; Auth menjawab HTTP 200.
- 16 tabel/view inventaris, penjualan dan Smart Import menolak anon dengan
  HTTP 401 / `42501`.
- `import_undos` menjawab HTTP 404 / `PGRST205`: belum tersedia pada API/cache
  skema. Ini mengindikasikan Tahap 5 belum lengkap, **bukan** kesimpulan final
  tentang skema. Perintah keluar dengan kode 1 agar tidak dinyatakan lulus.

Pemeriksaan ulang **24 Desember 2026** mencakup 20 objek: hasil 16 penolakan
anon tetap sama; `import_undos` dan ketiga objek `operating_expenses`,
`operating_expense_changes`, `operating_expense_entries` menjawab 404 /
`PGRST205`. Auth tetap dapat dihubungi. Exit 1 sesuai kondisi skema yang
belum tersedia di API; belum ada migrasi yang diterapkan.

Pada **26 Desember 2026**, GET terhadap 22 objek pada proyek yang sama
menemukan 20 penolakan anon (HTTP 401), termasuk `import_undos` dan ketiga
objek Operasional. `assets` dan `asset_changes` menjawab HTTP 404 / `PGRST205`.
Auth dapat dihubungi, `check:cloud` keluar dengan kode 1. Perubahan respons
API perlu dikonfirmasi di SQL Editor sebelum menentukan migrasi yang kurang.
Pemeriksaan ini tidak menjalankan SQL, RPC, login atau penulisan data.

**Sesudah pemilik memasang 6B pada 26 Desember**, 22/22 objek menolak anon.
Audit 01 versi 6B menunjukkan 17 tabel dengan RLS, 5 view `security_invoker`,
18 kebijakan dan 13 RPC. Fingerprint 13 definisi RPC yang diperiksa cocok
dengan migrasi setelah memperhitungkan akhir baris. Seluruh 15 nilai audit 02,
termasuk tiga fingerprint inventaris, identik dengan kondisi sebelum 6B.
Tidak perlu mengulang pemasangan 6A/6B. Pemilik sudah mengonfirmasi bahwa
stok lama tampil di Next.js setelah masuk dengan akun Owner yang tercatat.

**Sebelum 6C**, GET anonim pada proyek yang sama menghasilkan 22 penolakan
(401) dan 4 objek belum tersedia (404 / `PGRST205`, exit 1): `hosts`,
`host_shifts`, `host_attendance`, `host_attendance_changes`. Audit 01 sekarang
memeriksa empat objek itu dan RPC `flocktow_save_attendance(uuid,jsonb)`.
Periksa hasil SQL Editor versi 6C sebelum menentukan perubahan. Publishable
key tidak memberi akses katalog SQL atau hak membuat akun.

**27 Desember 2026, sebelum Multi-Owner:** proyek masih sama, Auth dapat
dihubungi dan 26 objek hingga Absensi menolak anon (401). Pemeriksaan kini
juga mencakup `business_members`, yang menjawab 404 / `PGRST205` (exit 1).
GET ini tidak menjalankan migrasi, menambah pengguna atau membaca isi tabel.

**Audit SQL Editor sebelum Multi-Owner, 27 Desember 2026 (PostgreSQL 17.12, `read_only=on`).**
Audit 01 cocok dengan skema hasil tujuh migrasi hingga 6C: 21 tabel dengan
RLS, 5 view `security_invoker`, 22 policy, 268 kolom, 151 constraint,
59 indeks dan 2 trigger. Izin dan `definition_lf` untuk 14 RPC publik serta
2 fungsi privat yang sudah ada cocok, termasuk ketujuh definisi yang
diperiksa migrasi Multi-Owner. `business_members`, `owner_business()` dan
`set_owner_access` belum ada. Seluruh 15 nilai audit 02 identik dengan
ekspor 6B, termasuk fingerprint bisnis, produk dan mutasi. Tidak ada selisih
saldo atau mutasi lintas bisnis. **Lewati migrasi 6C** pada proyek ini.

**Sesudah pemasangan Multi-Owner, 27 Desember 2026.** Audit 01 cocok
dengan hasil delapan migrasi: 22 tabel dengan RLS, 5 view `security_invoker`,
23 policy, 274 kolom, 156 constraint, 62 indeks dan 2 trigger. Izin dan
`definition_lf` untuk 14 RPC publik dan 4 fungsi privat sesuai. Akses
`set_owner_access` ditolak untuk `anon` dan `authenticated`. GET
`pnpm check:cloud` lulus: 27/27 objek menolak anon (401). Kedua ekspor
inventaris sebelum dan sesudah cocok dengan 15/15 nilai audit 6B, termasuk
ketiga fingerprint. **Jangan mengulang migrasi Multi-Owner.**

**Sesudah pemasangan `sale_retry`, 27 Desember 2026.** Dibandingkan dengan
ekspor di `df355aa`, satu-satunya perubahan audit 01 adalah `definition_lf`
fungsi privat `write_sale`: `ae66ede6e6aa424b64e968e1c682c6fd`, sesuai
hasil simulasi. Keempat belas RPC publik dan izin tetap sama. Seluruh 15
nilai audit 02 identik, termasuk ketiga fingerprint, tanpa selisih saldo.
GET kembali menolak anon pada 27/27 objek. Audit 02 mencatat satu bisnis;
belum ada bisnis terpisah untuk uji tulis. Jumlah bisnis tidak menunjukkan
jumlah Owner aktif.

**Akses per UID, 27 Desember 2026.** Pengguna melaporkan hasil
[04](04_owner_access_readonly.sql): `AKSES_OK` untuk Owner utama dan
`AKSES_OWNER_TAMBAHAN_OK` untuk Owner tambahan. Simulasi RLS untuk kedua
UID lulus. Pengguna mengonfirmasi kesesuaian data stok, akses semua menu
yang tersedia saat pemeriksaan, refresh dan login ulang Owner tambahan.
Pengguna tidak memegang akun utama sehingga independensi logout belum
terverifikasi. Pertahankan kedua akses, lewati 05 untuk pasangan ini.
Verifikasi tersebut mendahului penggantian halaman Keuangan dengan React.

**1 Januari 2027.** Pengguna melaporkan `multi_shift` sudah dipasang. Ekspor
01 yang tersedia masih menunjukkan `host_shifts` tanpa `position` dan `location`.
Label `audit` menandai versi skrip, bukan versi database. Tunggu hasil baru.
`pnpm check:cloud` versi 6G.2 mengonfirmasi target lama, Auth aktif,
pendaftaran mandiri nonaktif dan kunci Auth Admin diterima. 27 objek lama
menolak anonim (401); `host_accounts` masih 404. Kode keluar 1 sesuai keadaan
sebelum migrasi akun. Pemeriksaan GET ini tidak membaca isi tabel bisnis.

**Sesudah 6G.1, 1 Januari 2027 (PostgreSQL 17.12).** Audit 01 yang baru cocok
dengan [target 6G.1](#pemasangan-6g1-satu-kali): 27 tabel/view, 22 dengan RLS,
23 policy, 14 RPC, 277 kolom, 159 constraint, 62 indeks dan definisi
`flocktow_save_attendance` `d8e3b02b…`. Hasil 07 belum berisi data Host. Hasil
02 tanpa selisih saldo atau mutasi lintas bisnis.

**2 Januari 2027.** `pnpm check:cloud` versi 6G.3: proyek sama, Auth aktif,
pendaftaran mandiri nonaktif dan kunci Auth Admin diterima. 28 objek menolak
anon, termasuk `host_accounts` yang sebelumnya 404. Jadi tabel 6G.2 sudah ada
di API. `studio_screens` masih 404 sehingga kode keluarnya 1. GET tidak
memeriksa fungsi, policy atau izin.

**Sesudah 6G.2, 2 Januari 2027 (PostgreSQL 17.12).** Audit 01 yang diambil tepat
sebelum pemasangan 6G.3 cocok dengan [target 6G.2](#pemasangan-6g3-satu-kali):
28 tabel/view, 26 policy, 18 RPC, 6 fungsi privat, 287 kolom, 165 constraint,
64 indeks dan keempat definisi prasyarat 6G.3.

**Sesudah 6G.3, 2 Januari 2027.** `pnpm check:cloud` versi 6G.4: 29 objek menolak
anon, termasuk `studio_screens`. `live_sessions` dan `live_session_changes` masih
404 sehingga kode keluarnya 1. Audit 01, 02 dan 07 sesudah 6G.3 belum diterima.

## 2. Audit baca-saja di SQL Editor

1. Jalankan seluruh [01_audit_readonly.sql](01_audit_readonly.sql). Hasil JSON
   berisi tabel/view, kolom, constraint, indeks, kebijakan RLS, izin,
   signature RPC, trigger, serta fingerprint RPC dan fungsi privat terkait
   akses bisnis (`owner_functions`). `definition_lf` menyamakan akhir baris
   Windows dan Unix. Transaksi
   `READ ONLY` diakhiri `ROLLBACK`; tidak membuat objek sementara sekalipun.
2. Bila tabel inventaris sesuai, jalankan seluruh
   [02_inventory_readonly.sql](02_inventory_readonly.sql). Hasil berisi jumlah
   bisnis/produk/unit/mutasi, nilai stok, selisih buku mutasi, duplikasi SKU
   tanpa membedakan huruf besar-kecil, serta fingerprint data lama. Tidak ada
   email, UUID, nama produk atau barcode pada hasil.
3. Simpan hasil di luar Git. Gunakan salinan hasil sebelum/sesudah upgrade
   saat tidak ada penulisan stok, supaya perubahan dapat dibandingkan.
   Fingerprint adalah pembanding perubahan, **bukan cadangan**.
4. Tinjau `rls=true` pada semua tabel, `security_invoker=true` pada view,
   anon tanpa SELECT/write/execute, Owner hanya SELECT ditambah UPDATE kolom
   master produk, dan RPC publik dengan `security_definer=true` serta
   `search_path` kosong. Tinjau seluruh policy tambahan bila ada.

Fingerprint RPC hanya membantu mencatat keadaan; audit tidak menyatakan dua
fungsi identik tanpa membandingkan definisinya dengan migrasi. Jika berbeda,
ambil definisi fungsi terkait di SQL Editor untuk ditinjau. Jangan mengganti
fungsi/kebijakan yang tidak dikenal secara otomatis.

## 3. Memilih migrasi yang belum terpasang

| Hasil audit skema | Tindakan setelah hasil ditinjau |
|---|---|
| Hanya inventaris Tahap 2 lengkap | Pasang migrasi Tahap 3, 4, lalu 5 secara berurutan |
| Penjualan Tahap 3 lengkap | Pasang Tahap 4, kemudian 5 |
| Smart Import Tahap 4 lengkap | Pasang hanya Tahap 5 |
| Tahap 5 lengkap | Periksa Operasional, pasang 6A hanya bila seluruh objeknya belum ada |
| Tahap 6A lengkap | Periksa aset, pasang 6B hanya bila seluruh objeknya belum ada |
| Tahap 6B lengkap | Ajukan 6C hanya bila keempat tabel dan RPC Absensi belum ada |
| Tahap 6C lengkap | Jika `business_members`, `owner_business()` dan `set_owner_access` belum ada, tinjau [prasyarat Multi-Owner](#9-multi-owner) |
| Multi-Owner lengkap | Jangan mengulang migrasi. Lanjutkan pengujian dan pemberian akses dengan skrip 05 |
| `sale_retry` terpasang, `host_shifts` belum memiliki kolom `position` | Tinjau [prasyarat 6G.1](#13-beberapa-shift-per-host--tahap-6g1) |
| 6G.1 terverifikasi, `host_accounts` dan seluruh fungsi baru belum ada | Tinjau [prasyarat 6G.2](#14-akun-host--tahap-6g2) |
| 6G.2 terverifikasi, `studio_screens` belum ada | Tinjau [prasyarat 6G.3](#15-absen-mandiri-dan-qr-studio--tahap-6g3) |
| 6G.3 terverifikasi, `live_sessions` belum ada | Tinjau [prasyarat 6G.4](#16-sesi-live-dan-pantauan--tahap-6g4) |
| Sebagian objek ada, tipe/constraint/RPC berbeda | Susun migrasi tambahan khusus berdasarkan selisih aktual |

Migrasi tambahan yang sudah tersedia:

- `../migrations/20261222010000_sales.sql`
- `../migrations/20261222020000_smart_import.sql`
- `../migrations/20261222030000_import_history.sql`
- `../migrations/20261224000000_operating_expenses.sql` — 6A, membutuhkan
  Tahap 5 lengkap. Objek terdeteksi pada audit 01 versi 6B.
- [20261226000000_assets.sql](../migrations/20261226000000_assets.sql) — 6B,
  membutuhkan 6A lengkap. Sudah dipasang pemilik.
- [20261226010000_host_attendance.sql](../migrations/20261226010000_host_attendance.sql)
  — 6C, terverifikasi di Cloud pada audit 27 Desember.
- [20261227000000_multi_owner.sql](../migrations/20261227000000_multi_owner.sql)
  — Multi-Owner, terverifikasi di Cloud pada audit 27 Desember.
- [20261227010000_sale_retry.sql](../migrations/20261227010000_sale_retry.sql)
  — retry Penjualan, terverifikasi di Cloud pada audit 27 Desember.
- [20270101000000_multi_shift.sql](../migrations/20270101000000_multi_shift.sql)
  — 6G.1, terverifikasi di Cloud pada audit 1 Januari 2027.
- [20270101010000_host_accounts.sql](../migrations/20270101010000_host_accounts.sql)
  — 6G.2, terverifikasi di Cloud pada audit 2 Januari 2027.
- [20270101020000_self_attendance.sql](../migrations/20270101020000_self_attendance.sql)
  — 6G.3, membutuhkan 6G.2. Tabelnya sudah terlihat di API; audit menunggu.
- [20270102000000_live_sessions.sql](../migrations/20270102000000_live_sessions.sql)
  — 6G.4, membutuhkan 6G.3. **Belum dipasang.**

Transaksi inventaris Tahap 2 di repo identik dengan arsip HTML. Itu tidak
membuktikan kondisi Cloud; jangan mengulang baseline/`02_bootstrap_owner.sql`
pada bisnis lama. Setiap migrasi hanya untuk satu kali pemasangan.
Jalankan file yang diperlukan **sekali, utuh**, melalui SQL Editor setelah
audit dan persetujuan perubahan. Setiap file mempunyai `BEGIN`/`COMMIT`.
Tahap 5 mengisi metadata versi pada audit impor lama, tanpa menulis ulang
snapshot sebelum/sesudah atau `after_version` asli.

Ambil cadangan schema/data sesuai fasilitas proyek sebelum upgrade. Tidak
ada `db reset`, seed, fixture lama, bootstrap Owner atau `db push` otomatis.
Pemasangan manual melalui SQL Editor tidak otomatis mencatat versi di
`supabase_migrations.schema_migrations`; catat file/tanggal yang benar-benar
dipasang. Jangan memakai `migration repair` untuk menandai versi sebelum
kesetaraan skema diverifikasi.

Setelah pemasangan, ulangi audit 01, audit 02, dan `pnpm check:cloud`.
Jumlah/fingerprint inventaris harus tetap sama bila tidak ada transaksi
bersamaan. Kueri API hanya pemeriksaan tambahan, bukan pengganti audit SQL.

## 4. Login dan kesesuaian Data Stok

Dari `web/`, jalankan `pnpm dev`, lalu buka
`http://127.0.0.1:3000/login?next=stok`. Login memakai akun Owner yang sama
dengan HTML. Bandingkan produk, SKU/barcode, HPP, harga, saldo dan mutasi.
Jangan mengisi password di chat; gunakan form browser.

Gunakan profil/origin terpisah untuk HTML lama dan Next.js. Login ulang,
reload dan logout hanya memengaruhi sesi Next.js pada proyek tersebut;
penyimpanan browser HTML tidak dipindahkan. Jika skema Penjualan belum
lengkap, Data Stok masih dapat diuji, sementara Penjualan akan menolak
pemuatan data yang tidak tersedia.

### Login berhasil, tetapi bisnis tidak terlihat

Supabase Auth dapat menerima akun yang belum memiliki bisnis. Hingga 6C,
akses memerlukan `businesses.owner_id = auth.uid()`. Sesudah migrasi
Multi-Owner, akun tambahan dengan keanggotaan aktif juga mendapat akses.

1. Periksa **Akun aktif** pada pesan kesalahan. Pilih **Masuk ulang sebagai
   Owner** dan gunakan akun yang terhubung ke bisnis. Aplikasi kembali ke
   menu semula. Bila koneksi terganggu, pilih **Coba Refresh Supabase**.
2. Jika masih gagal, administrator proyek dapat menjalankan
   [04_owner_access_readonly.sql](04_owner_access_readonly.sql) di SQL Editor
   dengan mengganti `null` pada `akun uuid := null;` dengan UID Auth dalam
   tanda petik tunggal. Skrip mengembalikan `status_owner` lalu menjalankan
   `ROLLBACK`. Bila dibiarkan `null`, ia menguji **login terakhir di seluruh
   proyek**. Login pengguna lain bisa memengaruhi hasilnya. Jangan gunakan
   urutan login untuk menentukan penerima akses.
3. `AKUN_BUKAN_OWNER` atau `LOGIN_TERAKHIR_BUKAN_OWNER` berarti akun yang
   diperiksa tidak terhubung ke bisnis. `AKUN_TIDAK_DITEMUKAN` berarti UID
   tidak ditemukan di Auth. `BISNIS_GANDA` menandakan hubungan yang ambigu.
   Cocokkan `businesses.owner_id` dengan UID di **Authentication → Users**
   secara privat. Pada 26 Desember 2026, memilih akun yang sesuai memulihkan
   akses stok lama tanpa perubahan database.
4. `AKSES_OK` (utama) atau `AKSES_OWNER_TAMBAHAN_OK` (tambahan) berarti
   simulasi RLS bisa membaca satu bisnis yang sesuai. Jika aplikasi tetap gagal, periksa sesi dan
   proyek yang dikonfigurasi. Untuk `SELECT_DITOLAK`, `RLS_MENOLAK`,
   `RLS_NONAKTIF` atau `RLS_TIDAK_SESUAI`, tinjau izin dan policy di
   [audit 01](01_audit_readonly.sql) sebelum melakukan perubahan apa pun.

Jangan membagikan email, UUID, kata sandi, atau token. Jangan mengalihkan
kepemilikan, mengulang bootstrap, atau menonaktifkan RLS untuk mengatasi
hasil kosong.

## 5. Bisnis uji pada proyek yang sama

Buat akun Auth khusus `flocktow-dev@example.invalid` melalui Supabase
Dashboard (email confirmed, password khusus yang disimpan pengguna).
Setelah persetujuan, isi UUID akun itu pada
[03_prepare_test_business.sql](03_prepare_test_business.sql). Skrip membuat
satu bisnis sintetis kosong, `import_settings` serta dua toko uji. Ia
menolak akun/email yang berbeda dan tidak memuat produk/pesanan atau
mengubah bisnis pemilik. Pengulangan tidak menduplikasi toko uji.

Buat produk uji melalui aplikasi sebelum menguji CSV atau penjualan. Untuk
menguji isolasi dua Owner, gunakan akun uji kedua dengan bisnis terpisah dan
skenario terarah. `seed.sql` serta fixture lokal memakai UUID/password tetap
dan tidak digunakan di Cloud. Suite `test:supabase` lama dikunci ke target
lokal sekali pakai. Empat XLSX sintetis boleh digunakan di bisnis uji setelah
SKU/HPP dipetakan; label kelompok dummy memerlukan `import_examples` yang
cocok dengan UUID bisnis/toko/produk uji, tidak diaktifkan otomatis.

Aktivasi impor untuk bisnis pemilik adalah langkah tersendiri setelah uji:
buat `import_settings` dan toko sebenarnya berdasarkan UUID bisnis hasil
audit. Jangan menyalin UUID toko/produk atau contoh dari fixture lokal.

## Status penerimaan

- [x] Konfigurasi aplikasi menerima proyek Cloud dengan publishable key.
- [x] Koneksi Auth dan akses anon diperiksa tanpa data bisnis.
- [x] Halaman login mode Cloud diperiksa pada tiga ukuran/dua tema; cookie demo dan host/origin asing ditolak.
- [x] Audit struktur/RLS/RPC melalui SQL Editor hingga 6B ditinjau.
- [x] Saldo, produk dan buku mutasi sebelum/sesudah pemasangan 6B cocok.
- [x] Objek hingga 6B tersedia setelah pemasangan oleh pemilik.
- [x] GET terhadap 26 objek hingga 6C menolak akses anon.
- [x] Audit 01/02 sebelum Multi-Owner: 6C cocok dan 15/15 nilai inventaris sama dengan 6B.
- [x] Migrasi Multi-Owner terpasang, audit skema sesuai dan 15/15 nilai inventaris identik.
- [x] `sale_retry` terpasang: hanya `write_sale` berubah, 15/15 nilai inventaris identik dan 27/27 objek menolak anon.
- [x] Pengguna melaporkan pemasangan 6G.1 dan pengisian kunci server. GET Auth Admin menerima kunci.
- [ ] Audit sesudah 6G.1: skema sesuai, hasil 02 dan 07 identik sebelum dan sesudahnya.
- [x] Audit 01 sesudah 6G.2 cocok dengan target.
- [ ] [Penerimaan 6G.2](#penerimaan-6g2-dan-audit-08): inventaris, absensi, isolasi Host dan pencabutan.
- [ ] Audit sesudah 6G.3 dan [penerimaan 6G.3](#penerimaan-6g3-dan-audit-09).
- [ ] Pemasangan dan [penerimaan 6G.4](#penerimaan-6g4).
- [x] Verifikasi UID Owner utama dan tambahan melalui skrip 04.
- [x] Pengguna melaporkan data stok sama, seluruh menu terbuka, refresh dan login ulang Owner tambahan berhasil.
- [ ] Periksa kedua sesi bersamaan: logout satu akun tidak mengakhiri sesi akun lainnya.
- [ ] Tambah/cabut Owner pada bisnis uji, periksa akses per akun serta isolasi lintas bisnis.
- [x] Pemilik mengonfirmasi login Owner dan stok lama tampil kembali di `/stok` pada proyek Cloud.
- [ ] Verifikasi pembaruan token setelah kedaluwarsa dan cocokkan rincian produk serta mutasi terhadap HTML lama.
- [ ] Bisnis uji Cloud dibuat dan isolasi Owner diuji.

## 6. Operasional · Tahap 6A

Implementasi `/operasional` diuji memakai respons HTTP sintetis. Skema
6A terdeteksi saat audit 6B. Pengujian transaksi di Cloud masih menunggu.

- `operating_expenses` menyimpan biaya manual dan penanda penghapusan;
  `operating_expense_changes` menyimpan pelaku serta nilai sebelum/sesudah.
- `operating_expense_entries` menggabungkan pengeluaran aktif dengan view
  `marketplace_expenses` memakai `security_invoker=true`. Iklan tidak disalin
  ke tabel manual sehingga pembaruan impor dan Undo memakai sumber yang sama.
- RPC memeriksa Owner di database, mengunci bisnis, memeriksa versi,
  mempertahankan identitas retry tambah dan menolak pemakaian ulang dengan
  isi berbeda. Edit lama ditolak, hapus ulang versi yang sama tidak membuat
  audit kedua. Penulisan langsung tabel tidak diberikan kepada authenticated.
- Migrasi hanya menambah objek. Tidak memindahkan biaya lokal HTML atau
  mengubah stok, pesanan, akun, bisnis maupun konfigurasi impor.

Audit 01 mencakup tiga objek dan RPC Tahap 6A (stage 6).
Jangan menjalankan tes pgTAP dengan fixture lokal pada proyek ini.
Skenario penerimaan berikut dilakukan **hanya pada
bisnis uji yang sudah disetujui**:

- [ ] Anon ditolak; Owner B tidak dapat membaca/mengubah biaya dan audit A.
- [ ] Tambah biaya belum dibayar Rp100.000: total beban Rp100.000, kas lunas nol.
- [ ] Ubah menjadi Lunas: total beban tetap, nilai lunas Rp100.000.
- [ ] Retry tambah dengan UUID sama tidak menggandakan biaya/audit; isi berbeda ditolak.
- [ ] Edit dua sesi memakai versi lama: satu berhasil, yang lain konflik.
- [ ] Hapus terkonfirmasi menghilangkan biaya dari laporan; audit tetap tersedia.
- [ ] Impor iklan, ulangi identik, perbarui nominal lalu Undo: satu entri mengikuti sumber.
- [ ] Biaya manual, saldo/mutasi, pesanan dan HPP tidak berubah akibat Undo iklan.
- [ ] Gagal baca menahan penulisan; login ulang, refresh/logout dan tab kedua benar.
- [ ] Jumlah/fingerprint inventaris sebelum dan sesudah cocok.

Penerimaan 6A belum lengkap sampai pemeriksaan database di atas lulus.
Deployment Vercel belum dilakukan; `FLOCKTOW_APP_URL` menyiapkan origin HTTPS.

## 7. Investasi & Aset · Tahap 6B

Audit 01 versi `flocktow-cloud-6b` setelah pemasangan menemukan `assets`,
`asset_changes` dan `flocktow_save_asset(uuid,jsonb)`. Verifikasi transaksi
di Cloud masih menunggu bisnis uji.

- `assets` menyimpan tanggal beli, nama, kategori, lokasi, harga, nilai residu,
  umur manfaat, status, versi dan penanda hapus. Nomor `AST-…` berurutan
  per bisnis; nomor aset terhapus tetap dicadangkan.
- Batas pembaca dan RPC per bisnis: 10.000 aset yang belum dihapus. Total
  harga dan total laju penyusutan tahunan masing-masing dibatasi Rp70 triliun
  agar semua nominal hingga sen dapat ditampilkan di browser.
- `asset_changes` mencatat perintah, pelaku, nilai sebelum/sesudah serta
  UUID permintaan. RPC memeriksa Owner, mengunci bisnis, memeriksa versi,
  dan mencatat perubahan beserta audit dalam satu transaksi. UUID yang sudah
  terpakai dengan perintah identik mengembalikan ID lama tanpa menulis ulang.
- Kedua tabel memakai RLS dan hanya memberi `SELECT` kepada `authenticated`.
  Penulisan melalui RPC. Pembelian dan penyusutan dihitung dari aset, tanpa
  penyalinan ke `operating_expenses`, `stock_movements` atau transaksi lain.

Pemeriksaan berikut hanya untuk **bisnis uji terpisah yang disetujui**,
sesudah audit dan pemasangan. Berkas [pgTAP](../tests/assets.sql) memakai
fixture sekali pakai; jangan jalankan pada proyek Cloud bersama.

- [ ] Audit 01 sesuai, anon dan penulisan tabel langsung ditolak. Owner B tidak dapat membaca aset/audit A atau memanggil RPC atas bisnis A.
- [ ] Tambah aset Rp3.750, residu Rp100, umur 1 tahun, dibeli 1 Januari 2026. Laporan 1 Januari: awal Rp0, pembelian Rp3.750, beban Rp10, akhir Rp3.740.
- [ ] Laporan 2 Januari: pembelian Rp0, beban Rp10, akhir Rp3.730. Pada 1 Januari 2027 nilai buku Rp100 dan tidak ada beban berikutnya.
- [ ] Uji umur 0,1 dan 1,5 tahun, tahun kabisat, residu sama dengan harga, serta penolakan residu berlebih dan tanggal tidak valid.
- [ ] Ulangi tambah/edit/hapus identik, coba UUID sama dengan isi berbeda, dan edit dari dua sesi. Cocokkan nomor aset, versi serta satu audit per perubahan.
- [ ] Nonaktif keluar dari KPI aktif. Penghapusan terkonfirmasi mengeluarkan baris dari laporan dan mempertahankan audit.
- [ ] Muat ulang, logout/login kembali, ekspor CSV, lalu cocokkan saldo inventaris dan mutasi dengan audit 02. Pastikan biaya operasional tetap.

Laporan khusus aset tersedia dari kartu **Depresiasi / Tahun**. Bandingkan
pembelian dan penyusutan dengan [Keuangan](#11-pemasukan--pengeluaran--tahap-6d)
dan Dashboard pada rentang tanggal yang sama.

## 8. Absensi Host · Tahap 6C

Lingkup 6C hanya Admin/Owner, dengan hak akses akun Owner yang sudah ada.
Data host berupa profil kerja, tanpa akun Auth baru. Mode Host dikerjakan
bertahap mulai [6G.1](#13-beberapa-shift-per-host--tahap-6g1). Tidak ada gaji
atau biaya otomatis.

1. Sebelum memasang migrasi, jalankan [audit 01](01_audit_readonly.sql)
   dan [audit 02](02_inventory_readonly.sql).
   Simpan ekspor sebelum/sesudah di luar Git. Tinjau potensi objek bernama
   sama; bila ada sebagian objek, hentikan dan susun perubahan sesuai kondisi.
2. Bila seluruh objek Absensi belum tersedia, setelah cadangan dan
   persetujuan pemilik jalankan [migrasi 6C](../migrations/20261226010000_host_attendance.sql)
   satu kali. Lewati langkah ini jika audit menunjukkan 6C sudah lengkap.
   Tabel `hosts` dan `host_shifts` menyimpan satu profil dan jadwal per host.
   Sejak 6G.1, satu host dapat memiliki beberapa baris jadwal.
   `host_attendance` merekam shift saat absensi dibuat; `host_attendance_changes`
   mencatat pelaku, waktu server, UUID permintaan dan nilai sebelum/sesudah.
3. Ulangi 01, 02 dan `pnpm check:cloud`. Target 6C: 26 tabel/view, 14 RPC,
   21 tabel dengan RLS dan 5 view `security_invoker`. Periksa konfigurasi
   fungsi, hak `authenticated` hanya SELECT pada empat tabel, dan penolakan
   akses anon. Cocokkan fingerprint inventaris selama transaksi lain dihentikan.
   Pemeriksaan terbaru juga mencari `business_members`; 404 untuk satu
   tabel ini masih diharapkan sebelum migrasi Multi-Owner.
4. Verifikasi berikut hanya di bisnis uji terpisah yang sudah disetujui.
   [Tes pgTAP](../tests/attendance.sql) khusus data sekali pakai; jangan
   jalankan skrip itu di Cloud bersama.

**Pembanding untuk audit 01.** Pada simulasi migrasi 6B → 6C dengan
PostgreSQL 17.5 di memori, jumlah policy berubah dari 18 menjadi 22, kolom
231 → 268, constraint 122 → 151, dan indeks 49 → 59. Seluruh 13 definisi
RPC lama dan 15 nilai audit 02 identik sebelum/sesudah simulasi. Hasil
proyek Cloud tetap perlu diperiksa secara terpisah.

- [ ] Owner B tidak dapat membaca/mengubah profil, jadwal, absensi atau riwayat A.
- [ ] Buat host terjadwal Jumat 19.00–03.00 WIB. Catat Jumat 19.05 sampai Sabtu 03.00: tepat waktu, 7,92 jam. Ubah jadi 19.06 dengan alasan: terlambat dan ada satu koreksi.
- [ ] Periksa status Izin, Tidak Hadir, Belum Hadir dan Sedang Bekerja. Selesaikan shift terbuka melalui Koreksi. Tolak shift yang sama pada tanggal yang sama, hari libur, jam masa depan dan jam bertumpang tindih.
- [ ] Ubah jadwal dan nonaktifkan host. Shift lama tetap sama dan bisa dikoreksi. Buka ulang riwayat setelah logout/login.
- [ ] Ulangi perintah identik dan coba dua sesi dengan versi sama. Pastikan hanya satu efek dan satu audit.
- [ ] Periksa filter, seluruh halaman CSV, inventaris, pesanan, aset dan biaya setelah transaksi.

## 9. Multi-Owner

`businesses.owner_id` tetap menunjuk Owner utama. Setiap Owner tambahan
menggunakan akunnya sendiri dan mendapat hak yang sama pada data bisnis
yang sudah terhubung ke Supabase: stok, pesanan, impor, riwayat dan Undo,
biaya, aset, jadwal serta absensi. **Satu akun hanya boleh terhubung ke satu
bisnis aktif.** Aplikasi tidak menyediakan pemilih bisnis atau menu Kelola
Owner. Keuangan, Dashboard dan laba sidebar tujuh menu membaca bisnis aktif.
Marketing Campaign dan Ringkasan Marketing tetap memakai contoh lokal per akun.

### Pemasangan satu kali oleh administrator

Proyek Cloud Flocktow lama sudah melewati langkah 1–4. Kedua Owner sudah
terhubung. Lewati 05 untuk pasangan ini.

1. Pada proyek lama, hentikan sementara penulisan data dan simpan hasil
   [01](01_audit_readonly.sql) dan [02](02_inventory_readonly.sql) di luar Git.
   Pastikan 6C lengkap: 26 objek, 21 tabel dengan RLS, 22 policy, 5 view
   `security_invoker`, 14 RPC. Periksa `owner_functions`: `write_sale` dan
   `import_owner` harus ada. Cocokkan `definition_lf` ketujuh fungsi yang
   akan diubah dengan nilai di bagian `rules` pada migrasi. Hentikan jika
   skema berbeda atau Multi-Owner sudah terpasang sebagian.
2. Setelah persetujuan pemilik dan cadangan, jalankan **hanya**
   [20261227000000_multi_owner.sql](../migrations/20261227000000_multi_owner.sql)
   utuh satu kali di SQL Editor. Migrasi membuat tabel keanggotaan kosong
   dan memperbarui pemeriksaan hak akses dalam satu transaksi. Jika ada
   galat, simpan pesannya dan tinjau audit ulang. Jangan melewati validasi,
   menjalankan potongan akhir skrip, mengulang baseline atau mengubah `owner_id`.
3. Jalankan ulang 01, 02 dan `pnpm check:cloud` dari `web/`. Target: 27 objek
   menolak anon, 22 tabel dengan RLS, 23 policy dan 5 view `security_invoker`.
   Dari 14 RPC publik, lima berubah: pembuatan produk, mutasi stok,
   pengeluaran, aset, dan absensi. Sembilan lainnya memakai fungsi privat
   `write_sale` atau `import_owner`. Seluruh 15 nilai audit inventaris harus
   tetap sama selama tidak ada transaksi lain.
4. Periksa `private_schema`: kedua izin `USAGE` tetap `false`. Dari empat
   fungsi di `owner_functions`, hanya `owner_business()` memiliki
   `owner_execute=true` untuk evaluasi RLS. `set_owner_access` memakai
   `SECURITY INVOKER` dan tidak dapat dieksekusi oleh `anon` atau
   `authenticated`. Akun aplikasi hanya dapat membaca keanggotaan aktifnya
   sendiri. Pastikan [04](04_owner_access_readonly.sql) dengan UID Owner
   utama menghasilkan `AKSES_OK` sebelum memberi akses tambahan.

### Menambah atau mencabut akses dengan UID

1. **Tambahkan akun melalui Supabase → Authentication → Users → Add user,
   atau gunakan akun yang sudah tersedia.** Gunakan akun aktif dengan email
   terkonfirmasi. Pembuatan akun dan login tidak memberikan hak Owner.
2. Dari **Users**, salin UID Owner utama yang sudah melihat stok dan UID
   akun tambahan. Periksa kembali akun tujuan karena akses mencakup seluruh
   bisnis. Jangan menyimpan UID asli, email, kata sandi, atau token di Git.
3. Buka [05_manage_owner.sql](05_manage_owner.sql) di SQL Editor. Pada
   salinan di editor, ganti dua UUID nol: `p_primary_uid` dengan UID utama,
   `p_member_uid` dengan UID tambahan. Pilih `p_action => 'tambah'`, lalu
   jalankan. Hasil: `OWNER_DITAMBAHKAN` atau `SUDAH_AKTIF`. Ulangi untuk
   setiap akun tambahan yang disetujui. Skrip menolak UID yang sama, Owner
   utama bisnis lain dan akun yang sudah aktif di bisnis lain.
4. Jalankan [04](04_owner_access_readonly.sql) dengan UID tambahan di
   `akun uuid := '…';`. Pastikan hasilnya `AKSES_OWNER_TAMBAHAN_OK`.
   Masuk di Next.js dengan akun tambahan dan cocokkan `/stok` dengan akun utama.
5. **Untuk mencabut**, jalankan 05 dengan kedua UID yang sama dan
   `p_action => 'cabut'`. Hasil: `AKSES_DICABUT` atau
   `TIDAK_AKTIF_DI_BISNIS_INI`. Periksa 04 untuk masing-masing UID:
   `AKUN_BUKAN_OWNER` untuk akun yang dicabut dan `AKSES_OK` untuk Owner
   utama. Pencabutan menandai waktu `revoked_at`; akun Auth, riwayat, data
   bisnis dan Owner lain tetap ada. Gunakan prosedur ini untuk menghentikan
   akses. Referensi riwayat dapat mencegah penghapusan akun Auth.

Permintaan baru memeriksa akses di server dan database meskipun sesi Auth
masih aktif. Pencabutan tidak menghapus tampilan atau berkas yang telanjur
diunduh. Muat ulang halaman untuk memperbarui tampilan. Catatan transaksi
menggunakan UID pelaku. Draf impor dan penyelesaiannya hanya tersedia bagi
pengunggah; setelah konfirmasi, Owner lain dapat melihat riwayat dan
melakukan Undo sesuai pemeriksaan versi.

### Penerimaan Cloud

Lakukan uji tulis hanya pada bisnis sintetis yang disetujui. Gunakan
profil browser terpisah, satu untuk setiap akun. Jika memerlukan bisnis
sintetis, ikuti [bagian 5](#5-bisnis-uji-pada-proyek-yang-sama) untuk akun
utama uji, lalu gunakan 05 untuk akun tambahannya.

- [ ] Akun yang hanya terdaftar di Auth tidak dapat membaca data bisnis.
- [x] Pengguna melaporkan kecocokan stok dengan akses Owner tambahan yang sudah aktif.
- [ ] Dengan akun uji terpisah, cocokkan SKU, saldo dan mutasi di dua sesi. Akun dari bisnis lain tidak dapat membaca atau menulis data ini.
- [ ] Uji perubahan dari dua akun, konflik versi, koreksi absensi dan audit. Periksa pelaku serta satu efek per transaksi.
- [ ] Sesi impor yang belum selesai tetap privat. Verifikasi riwayat bersama, Undo dan saldo.
- [ ] Cabut akses saat formulir terbuka. Pastikan simpan dan permintaan impor berikutnya ditolak. Owner utama tetap dapat bekerja.

Simulasi PostgreSQL 17.5 di memori menghasilkan 274 kolom, 156 constraint,
62 indeks dan 15 nilai audit 02 yang identik sebelum dan sesudah upgrade.
[Tes Multi-Owner](../tests/multi_owner.sql) memakai akun dan transaksi
sintetis untuk database sekali pakai. **Jangan menjalankan tes ini di Cloud.**

## 10. Retry Penjualan dan uji transaksi

### Migrasi satu kali

1. Pada proyek lama, hentikan sementara transaksi, siapkan cadangan dan simpan
   ekspor [01](01_audit_readonly.sql) dan [02](02_inventory_readonly.sql) di luar Git.
   Periksa `owner_functions` → `write_sale` → `definition_lf` di hasil 01:
   - `b3fda0815d0dca21778cebf58a7c9aba`: sesuai audit Multi-Owner, lanjut ke langkah 2.
   - `ae66ede6e6aa424b64e968e1c682c6fd`: perbaikan sudah ada, lewati langkah 2.
   - Nilai lain atau fungsi hilang: hentikan dan tinjau perbedaannya.
2. Setelah persetujuan, administrator menjalankan **hanya**
   [20261227010000_sale_retry.sql](../migrations/20261227010000_sale_retry.sql)
   utuh di SQL Editor. Jangan ulangi baseline, 6C atau Multi-Owner. Migrasi
   mengubah fungsi privat tanpa menulis ulang data atau mengganti nomor pesanan.
3. Ulangi 01, 02 dan `pnpm check:cloud` dari `web/` sebelum transaksi lain.
   Pastikan hanya definisi `write_sale` yang berubah ke nilai kedua, izin tetap,
   14 RPC publik identik, 27/27 objek menolak anon dan 15 nilai inventaris sama.
   GET anonim saja tidak memeriksa definisi fungsi.

### Uji 06 di SQL Editor

Skrip 06 memerlukan [migrasi 6G.1](#13-beberapa-shift-per-host--tahap-6g1)
dan berhenti dengan pesan yang jelas bila belum terpasang.
Skrip ini **menulis sementara** dan membatalkan perubahan pada akhir uji.
Gunakan hanya setelah persetujuan untuk bisnis sintetis. Akun Auth serta
bisnis yang dibuat melalui 03 tetap ada. Jangan gunakan UID bisnis pemilik.

1. **Kedua Owner sudah terhubung:** pertahankan akses, lewati 05. Periksa
   [04](04_owner_access_readonly.sql) dengan UID eksplisit: utama `AKSES_OK`,
   tambahan `AKSES_OWNER_TAMBAHAN_OK`. Pastikan keduanya melihat SKU dan
   mutasi yang sama di `/stok`. Jika mereka terhubung ke bisnis pemilik,
   cukup lakukan pemeriksaan baca-saja ini. Uji tulis memerlukan bisnis
   `Flocktow Development (sintetis)` milik `flocktow-dev@example.invalid`
   dari [03](#5-bisnis-uji-pada-proyek-yang-sama). Kedua akun uji harus aktif
   dan terkonfirmasi.
2. Pada salinan [06_test_owner_transactions_rollback.sql](06_test_owner_transactions_rollback.sql)
   di SQL Editor, isi `utama` dan `tambahan` dengan UID uji dalam tanda petik.
   Jalankan seluruh skrip. Skrip memeriksa bisnis, menjalankan RPC dengan
   peran `authenticated`, memeriksa penjualan dan stok,
   biaya Rp100.000, aset Rp3.750, dua shift sehari termasuk yang lintas
   tengah malam, penolakan shift bertumpuk, koreksi, pelaku audit dan
   pembatalan pesanan. Hasil: `UJI_OWNER_AKTIF_OK`.
   Keanggotaan aktif tidak diubah dan pencabutan tidak diuji pada pasangan ini.
3. Ulangi 04 dan cocokkan status dengan langkah 1. Jika gagal, hentikan dan
   simpan hanya pesan yang sudah dibersihkan dari UID dan data pribadi.

**Uji pencabutan opsional:** gunakan UID akun khusus terkonfirmasi
`flocktow-member@example.invalid` yang belum terhubung ke bisnis mana pun
(`AKUN_BUKAN_OWNER` pada 04). Hanya untuk akun ini, 06 juga memberi dan
mencabut akses sementara, lalu memeriksa penolakan baca dan RPC. Harapkan
`UJI_OWNER_TRANSAKSI_OK` dan hasil 04 tetap `AKUN_BUKAN_OWNER` sesudahnya.

### Dua sesi nyata

Uji 06 menyimulasikan klaim dalam **satu** transaksi. Untuk memeriksa login,
akses lintas bisnis, transaksi bersamaan dan sesi lama, lanjutkan di browser:

- Gunakan dua Owner uji aktif dalam profil browser terpisah. [05](#menambah-atau-mencabut-akses-dengan-uid)
  hanya diperlukan jika ingin menghubungkan akun uji tambahan yang disetujui.
  Cocokkan `/stok` dan uji [penerimaan Multi-Owner](#penerimaan-cloud).
- Di bisnis sintetis buat SKU baru dengan stok 5. Dari kedua akun, simpan
  dua penjualan **berbeda** masing-masing 4 unit secara bersamaan. Harus ada
  satu pesanan selesai, satu penolakan stok, satu mutasi −4 dan saldo 1.
  Batalkan pesanan yang sama dari dua sesi; saldo kembali ke 5 hanya sekali.
  Dua formulir baru memakai UUID berbeda. Uji UUID identik tersedia di
  [Playwright terisolasi](../../web/tests/sales.supabase.ts), jangan arahkan ke Cloud.
- Periksa [Operasional](#6-operasional--tahap-6a), [Investasi](#7-investasi--aset--tahap-6b)
  dan [Absensi](#8-absensi-host--tahap-6c), termasuk edit versi lama,
  laporan, login ulang dan ekspor. Cocokkan hasil di [Keuangan](#11-pemasukan--pengeluaran--tahap-6d).
  Uji isolasi dengan akun bisnis uji lain.
- Khusus akun uji yang disetujui untuk pencabutan, cabut lewat 05 ketika
  formulir terbuka. Pertahankan akses kedua Owner yang ada. Simpan harus
  ditolak. Verifikasi 04: `AKUN_BUKAN_OWNER` dan `AKSES_OK` untuk utama.
  Transaksi browser tersimpan di bisnis uji; 06 tidak membersihkannya.

## 11. Pemasukan & Pengeluaran · Tahap 6D

`/keuangan` hanya membaca. **Tidak ada migrasi atau pengaturan Owner baru
untuk 6D.** Gunakan skema yang sudah terverifikasi, termasuk RLS dan akses
kedua Owner. `pnpm check:cloud` kembali lulus pada 27 Desember: proyek
sesuai HTML inventaris, Auth tersedia dan 27/27 objek menolak anon dengan
401. Ekspor audit 01 memuat 80/80 kolom pada sepuluh tabel dan view yang
dipakai untuk akses Owner dan pembacaan laporan 6D. Pemeriksaan struktur
dan GET anonim belum memverifikasi hasil laporan dengan sesi Owner.

**Pemeriksaan baca-saja di aplikasi.** Sesudah login, pilih rentang tanggal
yang sama di setiap modul. Bandingkan omzet dan HPP dengan Penjualan,
operasional dengan total pengeluaran, serta depresiasi dengan laporan aset.
Di Arus Kas pastikan saldo awal + kas masuk − kas keluar = saldo akhir.
Saldo awal berasal dari mutasi sebelumnya, mulai dari Rp0. Saldo stok pada
audit 02 tidak menjadi saldo kas. Jangan memasukkan saldo atau transaksi
dummy dari HTML lama. Pastikan laporan kosong pada bisnis tanpa transaksi
dan tidak ada angka demo saat permintaan gagal.

**Penerimaan transaksi Cloud masih terbuka.** Gunakan hanya bisnis sintetis
tersendiri yang disetujui. Perubahan lewat UI tersimpan. Skenario berikut
tidak menggunakan bisnis pemilik dan tidak bergantung pada hasil sementara
skrip 06 yang sudah di-rollback.

- [ ] Uji dua Owner bisnis uji di profil browser terpisah. Setelah refresh, cocokkan laporan, periode dan CSV. Uji penolakan akses dengan akun bisnis lain dan pencabutan khusus akun uji.
- [ ] Penjualan selesai Rp50.000 dengan HPP Rp25.000 dan fee Rp2.000: laba sebelum beban lain Rp23.000. Belum lunas: kas Rp0. Sesudah lunas: masuk Rp50.000, keluar Rp2.000. Batalkan lalu cek laporan dan kompensasi stok satu kali.
- [ ] Biaya Rp100.000 belum dibayar mengurangi laba; setelah dilunasi juga mengurangi kas. Pembelian aset Rp3.750 pada contoh 6B mengurangi kas sekali, hanya Rp10 per hari membebani laba selama umur aset.
- [ ] Pada bisnis uji yang memiliki katalog dan HPP acuan, uji pencairan sebelum pesanan, pesanan sebelum pencairan, iklan, retur, koreksi unit dan Undo. Empat XLSX saja pada 1–19 Desember 2026: masuk Rp2.918.115, keluar Rp2.000, neto Rp2.916.115, laba sebelum operasional dan penyusutan Rp980.115. Impor historis, membuka laporan dan ekspor CSV tidak mengubah stok.
- [ ] Uji penyesuaian pada bulan berikutnya, saldo antarbulan dan ekspor dengan filter. Periksa kegagalan baca menutup laporan dan menonaktifkan ekspor. Setelah koneksi atau akses dipulihkan, muat ulang dan cocokkan kembali.

## 12. Dashboard dan rekonsiliasi laba · Tahap 6E

Dashboard dan laba sidebar hanya membaca. **Tidak ada SQL yang perlu
dijalankan untuk 6E.** Pertahankan kedua Owner, stok dan transaksi saat ini.
Pada 27 Desember 2026, `pnpm check:cloud` kembali memeriksa proyek dan Auth
dengan GET. Akses anonim ditolak pada 27/27 objek (HTTP 401). Hasil ini
belum memverifikasi pembacaan dengan sesi Owner.

**Penerimaan baca-saja yang masih terbuka:**

- [ ] Masuk dengan akun Owner yang tersedia. Pilih **Rentang custom**. Buka
  kartu **Laba Bersih** di Dashboard. Cocokkan omzet, HPP, biaya platform,
  operasional, penyusutan dan laba dengan **Keuangan → Profitabilitas**.
  Cocokkan saldo awal, masuk, keluar dan saldo akhir dengan **Arus Kas**.
- [ ] Periksa laba dan tanggal sidebar ketujuh menu. Untuk bisnis tanpa
  transaksi keuangan, hasilnya Rp0. Nilai stok tidak menjadi laba atau kas.
  Marketing Campaign dan Ringkasan Marketing tetap menampilkan contoh lokal
  pada periode contoh. Keduanya tidak memengaruhi perhitungan bisnis.
- [ ] Periksa notifikasi stok, pesanan dan keterlambatan hari ini. Bila ada
  produk terjual, cocokkan detail dan mutasinya dengan Data Stok tanpa
  menyimpan perubahan. Ulangi setelah refresh dan login ulang.
- [ ] Setelah kedua sesi tersedia, bandingkan angka di profil browser
  terpisah pada rentang yang sama dan verifikasi independensi logout.

**Khusus bisnis sintetis terpisah yang disetujui:** ulangi [uji transaksi
6D](#11-pemasukan--pengeluaran--tahap-6d) sambil membuka Dashboard di tab
lain. Periksa pembaruan setelah transaksi, koreksi retur, impor dan Undo.
Uji penolakan data lintas bisnis serta pencabutan hanya pada akun uji.
Jangan mengubah akses kedua Owner bisnis pemilik.

## 13. Beberapa shift per Host · Tahap 6G.1

Satu host dapat memiliki maksimal 21 shift dalam jadwal mingguannya. Tiap
shift mempunyai hari, jam dan lokasi sendiri (**Studio** atau **Rumah**) dan
dicatat sebagai absensi terpisah. Akun Host, QR dan check-in mandiri menyusul
pada [tahap 6G berikutnya](../../FLOCKTOW_HANDOFF.md#tahap-6g--mode-host).

[Migrasi 6G.1](../migrations/20270101000000_multi_shift.sql) mengubah tiga hal:

- `host_shifts` mendapat kolom `position` dan `location`. Jadwal yang sudah
  ada menjadi Shift 1 dengan lokasi **Studio**.
- `host_attendance` mendapat kolom `location`. Batas satu catatan per host
  per tanggal menjadi satu catatan per shift per tanggal. Catatan lama
  dibiarkan tanpa lokasi karena informasinya memang belum pernah dicatat.
- `flocktow_save_attendance(uuid,jsonb)` menerima daftar shift, menolak shift
  yang bertumpuk dan menyalin lokasi shift ke catatan absensi.

Jam, status, versi dan riwayat koreksi yang sudah tersimpan tidak diubah.

### Pemasangan 6G.1 satu kali

**Pada proyek lama, langsung ke langkah 5.** Pengguna sudah memasang 6G.1.
Urutan di bawah mencatat pemasangan satu kali. Development
lokal memakai database yang sama, jadi urutan ini juga berlaku untuk `pnpm dev`.

| Keadaan | Akibat |
|---|---|
| Migrasi terpasang, kode lama masih berjalan | Absensi Host tetap terbuka, tetapi simpan host dan absensi ditolak |
| Kode 6G.1 berjalan, migrasi belum terpasang | Absensi Host gagal dimuat dan notifikasi keterlambatan berisi **Data belum tersedia**. Menu lain tetap bekerja |

1. Minta semua Owner berhenti mengubah jadwal dan absensi sementara. Siapkan
   cadangan, lalu jalankan [01](01_audit_readonly.sql), [02](02_inventory_readonly.sql)
   dan [07](07_attendance_readonly.sql). Simpan ketiga hasilnya di luar Git.
   Skrip 07 menghitung sidik data absensi tanpa menampilkan nama atau UUID.
2. Pada hasil 01, cari `rpc` → `flocktow_save_attendance` → `definition_lf`:
   - `3342a77dfb7c22379727d13401046440`: sesuai audit Multi-Owner, lanjut ke langkah 3.
   - `d8e3b02b198e3772aaf51e6ce89db7e5`: 6G.1 sudah terpasang, lewati langkah 3.
   - Nilai lain atau fungsi hilang: hentikan dan tinjau perbedaannya.
3. Setelah persetujuan pemilik, jalankan **hanya**
   [20270101000000_multi_shift.sql](../migrations/20270101000000_multi_shift.sql)
   utuh satu kali di SQL Editor. Semua perubahan berada dalam satu transaksi,
   jadi bila muncul galat tidak ada yang berubah. Galat `lock timeout` berarti
   tabel sedang dipakai: tunggu sebentar, lalu jalankan lagi. Untuk galat lain,
   simpan pesannya dan ulangi audit 01. Jangan menjalankan potongan skrip.
4. Jalankan kode aplikasi 6G.1.
5. Sebelum mengubah jadwal atau absensi, ulangi 01, 02, 07 dan
   `pnpm check:cloud` dari `web/`. Cocokkan dengan tabel di bawah. Hasil 02
   dan 07 harus identik dengan langkah 1, dan 27/27 objek lama menolak anon.
   Versi terbaru juga mencari `host_accounts` dan `studio_screens`, yang masih
   404 pada tahap ini.
6. Buka **Absensi Host → Kelola Host**. Jadwal lama tampil sebagai Shift 1
   dengan lokasi **Studio**. Ubah ke **Rumah** untuk host yang bekerja dari rumah.

| Audit 01 | Sebelum | Sesudah |
|---|---:|---:|
| Tabel dan view | 27 | 27 |
| Tabel dengan RLS | 22 | 22 |
| Policy | 23 | 23 |
| RPC publik | 14 | 14 |
| Fungsi privat | 4 | 4 |
| Trigger | 2 | 2 |
| Kolom | 274 | **277** |
| Constraint | 156 | **159** |
| Indeks | 62 | 62 |

Dari seluruh `definition_lf`, hanya milik `flocktow_save_attendance` yang
berubah, yaitu ke nilai kedua pada langkah 2. Izin setiap fungsi tetap.

Angka ini berasal dari simulasi upgrade di PostgreSQL 17.5 dalam memori.
Data absensi dibuat lewat fungsi lama, lalu migrasi dipasang: semua baris lama
pada keempat tabel Absensi, hasil 07 dan 15 nilai audit 02 identik. Pemasangan
kedua dan definisi fungsi yang sudah berubah ditolak tanpa mengubah data.
Simulasi memakai satu koneksi. Pengujian terpisah sesudah 6G.2 di PostgreSQL
16.10 sekali pakai memakai dua sesi Owner melalui PostgREST. Kedua sesi
mencatat shift yang sama bersamaan. Satu berhasil, satu ditolak (`23505`),
dan shift kedua pada hari itu tetap bisa dicatat.

### Penerimaan 6G.1

- [ ] Audit 01 sesuai tabel di atas. Hasil 02 dan 07 identik sebelum dan sesudah pemasangan.
- [ ] Jadwal dan riwayat absensi lama tampil sama, termasuk jam shift pada catatan sebelum jadwal diubah.

Pemeriksaan berikut **hanya di bisnis uji terpisah yang disetujui**:

- [ ] Buat host dengan dua shift pada hari yang sama, satu Studio dan satu Rumah. Catat keduanya: ada dua catatan dengan jam dan lokasi masing-masing. Catatan kedua untuk shift yang sama tidak bisa dipilih.
- [ ] Simpan dua shift yang bertumpuk, lalu coba Minggu 22.00–03.00 bersama Senin 02.00–06.00. Keduanya ditolak dan jadwal sebelumnya tetap.
- [ ] Buka **Catat Absensi** pada dua profil browser untuk shift yang sama, lalu simpan keduanya. Hanya satu catatan tersimpan.
- [ ] [Skrip 06](#uji-06-di-sql-editor) menghasilkan `UJI_OWNER_AKTIF_OK` atau `UJI_OWNER_TRANSAKSI_OK`.

## 14. Akun Host · Tahap 6G.2

Owner membuat akun, mengatur ulang kata sandi dan mencabut akses di
**Absensi Host → Kelola Host → Daftar Host → Akun**. Host masuk dari `/login`
dan melihat jadwal sendiri di `/host`. [Panduan penggunaan](../../web/README.md#akun-host--tahap-6g2).
Jangan menambahkan Host sebagai Owner, menjalankan skrip 05 untuk Host atau
mengubah tabel `auth` secara manual. Migrasi tidak membuat akun Auth.

### Sebelum pemasangan

1. Pastikan proyek sama dengan HTML inventaris, siapkan cadangan dan hentikan
   sementara perubahan stok, absensi dan akses. Jalankan versi terkini dari
   [01](01_audit_readonly.sql), [02](02_inventory_readonly.sql) dan
   [07](07_attendance_readonly.sql) di SQL Editor. Simpan hasil di luar Git.
   Cocokkan dengan [penerimaan 6G.1](#penerimaan-6g1) sebelum melanjutkan.
   Periksa `host_shifts.position`, `host_shifts.location` dan `host_attendance.location`.
   Jika ada perubahan data yang belum bisa dijelaskan, hentikan dulu.
2. Pada audit 01, hitung entri dengan `present=true` untuk objek dan fungsi.
   Cocokkan kolom **6G.1** di bawah. Tabel `host_accounts`, keempat RPC Host dan
   dua fungsi privat baru harus belum ada. Bila semuanya sudah ada, periksa
   kolom **6G.2** dan lewati pemasangan. Bila hanya sebagian, hentikan untuk ditinjau.
3. Periksa `definition_lf` untuk tiga fungsi sebelum migrasi:
   - `public.flocktow_save_attendance(uuid,jsonb)` → `d8e3b02b198e3772aaf51e6ce89db7e5`
   - `flocktow_private.owner_business()` → `1c2a0a7a9f209bde17e67369d6926a28`
   - `flocktow_private.set_owner_access(uuid,uuid,text)` → `1bf011fbe83c47df144a9fa6105899e2`
4. Pastikan pendaftaran mandiri tetap nonaktif. Simpan `SUPABASE_SECRET_KEY`
   berformat `sb_secret_…` dari proyek ini di `web/.env.local` dan mulai ulang
   server setelah mengubah nilai. Jangan menaruhnya di HTML, Git, chat atau
   variabel `NEXT_PUBLIC_`. Kunci ini berkewenangan tinggi. Aplikasi hanya
   memakainya di server untuk Auth Admin. Semua kueri database memakai sesi
   pengguna. `pnpm check:cloud` memeriksa kunci dengan GET Auth Admin ke UID
   nol (`404 user_not_found`); tidak ada daftar pengguna yang diminta.

### Pemasangan 6G.2 satu kali

**Pada proyek lama, langsung ke langkah 2.** `host_accounts` sudah terlihat di
API pada 2 Januari 2027. Bandingkan hasil 02 dan 07 dengan ekspor sebelum
pemasangan.

1. Setelah audit sesuai dan ada persetujuan, pengguna menjalankan **hanya**
   [20270101010000_host_accounts.sql](../migrations/20270101010000_host_accounts.sql)
   **utuh, sekali** di SQL Editor. Skrip memeriksa ketiga definisi, akses ke
   `auth.users`, `auth.sessions` dan `auth.jwt()`. Semua perubahan berada
   dalam satu transaksi. Jika gagal, catat galat dan periksa 01 kembali. Jangan
   memotong skrip, melonggarkan RLS atau menambah grant ke skema `auth`.
2. **Sebelum membuat akun atau mengubah data**, ulangi 01, 02 dan 07. Cocokkan
   01 dengan tabel berikut; hasil 02 dan 07 harus identik dengan hasil tepat
   sebelum pemasangan. Setelah akun dibuat, 07 akan mencatat audit tambahan.
3. Jalankan `pnpm check:cloud` dari `web/`. Target: Auth dan kunci diterima,
   pendaftaran mandiri nonaktif, ke-28 objek hingga 6G.2 menolak anonim
   (`42501`). Versi terbaru juga mencari `studio_screens`, yang masih 404
   sebelum 6G.3, sehingga kode keluarnya 1. Jika `host_accounts` masih 404,
   periksa 01 dan cache skema API. Jangan memasang migrasi kedua kali.

| Audit 01 · hasil simulasi PostgreSQL 17.5 | 6G.1 | 6G.2 |
|---|---:|---:|
| Tabel dan view | 27 | 28 |
| Tabel dengan RLS | 22 | 23 |
| Policy | 23 | 26 |
| RPC publik | 14 | 18 |
| Fungsi privat | 4 | 6 |
| Trigger | 2 | 2 |
| Kolom | 277 | 287 |
| Constraint | 159 | 165 |
| Indeks | 62 | 64 |

| `definition_lf` baru atau berubah | Setelah 6G.2 |
|---|---|
| `public.flocktow_host_profile()` | `b0d1427e69c25d153392b214cf462e3e` |
| `public.flocktow_host_accounts(uuid)` | `b237cc20948e72cf6875ab7df9de4b42` |
| `public.flocktow_host_leftover(uuid,text)` | `9b41cbb6e84a9efec9a0f61ed248dd10` |
| `public.flocktow_save_host_account(uuid,jsonb)` | `1d93e19656e1554d396add1a5dd667eb` |
| `flocktow_private.host_account()` | `22eee251c42907f7204021ccbc519099` |
| `flocktow_private.password_mark(text)` | `a6c548bf5a89e9a4a9bd894db072236f` |
| `flocktow_private.set_owner_access(uuid,uuid,text)` | `188d48637dd1b0f20da4c6f738d50f9b` |

Tabel `host_accounts` harus ber-RLS tanpa policy, tanpa SELECT atau tulis
langsung bagi `anon` dan `authenticated`. Tiga policy `host_read_self` hanya
memberi SELECT untuk baris sendiri di `hosts`, `host_shifts` dan `host_attendance`.
RPC publik memakai `security_definer=true`, `search_path` kosong dan menolak
anon. Hanya `set_owner_access` yang berubah dari fungsi lama; aksesnya tetap
khusus administrator. `password_mark` tidak dapat dipanggil pengguna.

### Penerimaan 6G.2 dan audit 08

**Hanya di bisnis sintetis terpisah yang disetujui.** Gunakan profil browser
berbeda untuk Owner dan Host. Siapkan dua Host dengan jadwal berbeda serta
catatan absensi masing-masing. Buka [08_host_access_readonly.sql](08_host_access_readonly.sql)
di SQL Editor, ganti `null` pada `akun uuid := null;` dengan UID Auth Host uji
dalam tanda petik tunggal. Ambil UID dari **Authentication → Users** sesudah
pembuatan akun di dashboard Flocktow. Simpan UID di luar Git untuk memeriksa
pencabutan. Jalankan skrip utuh pada setiap langkah. Bagikan hanya kode hasil.

| Langkah Owner atau Host | `status_host` yang diharapkan |
|---|---|
| Owner membuat akun, Host belum masuk | `TANPA_SESI_OK` |
| Host masuk memakai sandi sementara; belum ada jadwal | `WAJIB_GANTI_SANDI_OK` |
| Host mengganti sandi; hanya jadwal sendiri terlihat | `HOST_PRIBADI_OK` |
| Owner menonaktifkan profil saat Host masih masuk | `HOST_NONAKTIF_OK` |
| Owner mengaktifkan lagi lalu mereset; sebelum login berikutnya | `TANPA_SESI_OK` |
| Host masuk dengan sandi sementara baru, lalu menggantinya | `WAJIB_GANTI_SANDI_OK`, lalu `HOST_PRIBADI_OK` |
| Owner mencabut akses; gunakan UID lama | `AKSES_DICABUT_OK` |

08 menjalankan transaksi baca-saja dengan peran `authenticated` dan klaim dari
sesi terbaru, lalu memeriksa lagi tanpa ID sesi. Cek juga bahwa menu Owner
mengarahkan Host ke `/host`, login lama gagal sesudah reset, Host kedua
tetap terpisah, dan pencabutan tidak menghapus riwayat. Uji akses langsung
Data API hanya dengan sesi Host uji. Jangan membagikan token atau kata sandi.

`ISI_UID_HOST_UJI` dan `AKUN_HOST_TIDAK_DITEMUKAN` meminta pemeriksaan UID.
`RESET_TERTUNDA_OK` berarti data tertutup saat reset terputus; periksa lagi
setelah satu menit dan ulangi reset jika perlu. `AUTH_DITUTUP_OK` menunjukkan
akun Auth diblokir atau dihapus. Bila muncul `ISOLASI_GAGAL`, `PERIKSA_IZIN_SELECT`,
galat SQL atau status tak terduga, hentikan penerimaan dan tinjau audit 01.

## 15. Absen mandiri dan QR studio · Tahap 6G.3

Host check-in dan check-out di `/host`. Shift studio memerlukan QR yang
ditampilkan akun layar di `/layar`. [Panduan penggunaan](../../web/README.md#absen-mandiri-dan-qr-studio--tahap-6g3).

[Migrasi 6G.3](../migrations/20270101020000_self_attendance.sql):

- menambah tabel `studio_screens`, dengan kunci QR yang tidak bisa dibaca
  lewat API;
- menambah `host_accounts.screen_id`, sehingga satu akun adalah akun Host
  **atau** akun layar;
- memperbarui `flocktow_save_attendance`, `flocktow_host_accounts`,
  `flocktow_host_leftover` dan `set_owner_access`;
- menambah RPC `flocktow_host_punch`, `flocktow_studio_display`,
  `flocktow_studio_screens` dan `flocktow_save_studio_screen`.

Tabel absensi tidak mendapat kolom baru dan baris lama tidak diubah.

### Sebelum pemasangan 6G.3

1. Pastikan [6G.2](#14-akun-host--tahap-6g2) terpasang dan cocokkan auditnya.
   Audit 01 versi 6G.3 menandai objek 6G.3 `present=false`, jadi hitungan
   `present=true` tetap sama dengan kolom 6G.2.
2. Siapkan cadangan, lalu simpan hasil 01, 02 dan 07 tepat sebelum pemasangan
   di luar Git. Pada hasil 01, `pgcrypto` harus `true`, `studio_screens` belum
   ada, dan `definition_lf` berikut cocok:
   - `public.flocktow_save_attendance(uuid,jsonb)` → `d8e3b02b198e3772aaf51e6ce89db7e5`
   - `public.flocktow_host_accounts(uuid)` → `b237cc20948e72cf6875ab7df9de4b42`
   - `public.flocktow_host_leftover(uuid,text)` → `9b41cbb6e84a9efec9a0f61ed248dd10`
   - `flocktow_private.set_owner_access(uuid,uuid,text)` → `188d48637dd1b0f20da4c6f738d50f9b`

Migrasi memeriksa sendiri keempat definisi dan pgcrypto, lalu berhenti tanpa
mengubah apa pun bila ada yang berbeda.

### Pemasangan 6G.3 satu kali

Development dan deployment memakai database yang sama.

| Keadaan | Akibat |
|---|---|
| Migrasi terpasang, kode 6G.2 masih berjalan | Fitur 6G.2 tetap bekerja. Absen mandiri dan Layar QR belum tersedia |
| Kode 6G.3 berjalan, migrasi belum terpasang | Fitur sebelumnya tetap bekerja. Tombol absen Host dan **Kelola Layar QR** menampilkan pesan belum tersedia |

1. Setelah persetujuan pemilik, jalankan **hanya**
   [20270101020000_self_attendance.sql](../migrations/20270101020000_self_attendance.sql)
   utuh, sekali, di SQL Editor.
2. Sebelum mengubah data, ulangi 01, 02 dan 07. Hasil 02 dan 07 harus identik
   dengan langkah sebelumnya. Cocokkan 01 dengan tabel di bawah.
3. Jalankan `pnpm check:cloud` dari `web/`. 29 objek harus menolak anonim. Versi
   6G.4 juga memeriksa dua tabel sesi live, yang menjawab 404 dengan kode
   keluar 1 sampai [6G.4](#16-sesi-live-dan-pantauan--tahap-6g4) terpasang.

| Audit 01 · hasil simulasi PostgreSQL 17.5 | 6G.2 | 6G.3 |
|---|---:|---:|
| Tabel dan view | 28 | 29 |
| Tabel dengan RLS | 23 | 24 |
| Policy | 26 | 26 |
| RPC publik | 18 | 22 |
| Fungsi privat | 6 | 11 |
| Trigger | 2 | 2 |
| Kolom | 287 | 296 |
| Constraint | 165 | 175 |
| Indeks | 64 | 68 |

| `definition_lf` baru atau berubah | Setelah 6G.3 |
|---|---|
| `public.flocktow_save_attendance(uuid,jsonb)` | `78908125604fac8549903ae1e3a91a40` |
| `public.flocktow_host_accounts(uuid)` | `408a3947620db51140ac861224c6e6b3` |
| `public.flocktow_host_leftover(uuid,text)` | `c5a681ea2a761766a51b1b97de2774f4` |
| `public.flocktow_host_punch(jsonb)` | `6a1e342c3ef70249ad70510e5a402fd2` |
| `public.flocktow_studio_display()` | `74e915bf1b30f69b06c44dc60a6aec47` |
| `public.flocktow_studio_screens(uuid)` | `f6df33f916b2817f715b9cea6fb20513` |
| `public.flocktow_save_studio_screen(uuid,jsonb)` | `64973f7f4256beddbd51a59df1babb33` |
| `flocktow_private.set_owner_access(uuid,uuid,text)` | `f8b6bfd098fca543a65043962bd7393d` |
| `flocktow_private.shift_end_at(date,time,time)` | `dc5ebfee42587e077fde5aa22da636d5` |
| `flocktow_private.open_until(date,time,time,timestamptz,timestamptz)` | `ef8d0fc478e6bcff78965fe26e851335` |
| `flocktow_private.studio_code(uuid,bytea,integer)` | `29d5a85ce3f5ea22b0d9b5f9e4f2b149` |
| `flocktow_private.studio_code_screen(uuid,text,timestamptz)` | `9c5f1c832e25a25eceffa641d5641334` |
| `flocktow_private.screen_account()` | `e63beff59f4b6c31bedffcab7d2c8223` |

RPC baru memakai `security_definer=true`, `search_path` kosong dan menolak
anon. `studio_screens` ber-RLS tanpa policy dan tanpa izin SELECT atau tulis
bagi `anon` maupun `authenticated`.

### Penerimaan 6G.3 dan audit 09

**Hanya di bisnis sintetis terpisah yang disetujui.** Buat layar dari dashboard.
Di SQL Editor, jalankan [09_screen_access_readonly.sql](09_screen_access_readonly.sql)
dengan UID Auth akun layar (dari **Authentication → Users**) menggantikan `null`
pada `akun uuid := null;`. Bagikan hanya kode hasil.

| Langkah | `status_layar` yang diharapkan |
|---|---|
| Layar dibuat, perangkat belum masuk | `TANPA_SESI_OK` |
| Perangkat sudah masuk | `LAYAR_QR_OK` |
| Owner mencabut layar; gunakan UID lama | `AKSES_DICABUT_OK` |

`ISI_UID_LAYAR_UJI` dan `AKUN_LAYAR_TIDAK_DITEMUKAN` meminta pemeriksaan UID.
Bila muncul `ISOLASI_GAGAL`, `PERIKSA_IZIN_SELECT`, galat SQL atau status tak
terduga, hentikan dan tinjau audit 01. Jalankan juga [08](#penerimaan-6g2-dan-audit-08)
untuk Host uji. Sejak 6G.3 skrip itu turut memeriksa bahwa Host tidak bisa
membaca layar atau kunci QR.

- [ ] Audit 01 sesuai; hasil 02 dan 07 identik sebelum dan sesudah pemasangan.
- [ ] Shift studio ditolak tanpa pindaian dan dengan kode yang berumur lebih dari 90 detik, lalu diterima dengan pindaian baru. Shift rumah cukup tombol.
- [ ] Dua sesi Host yang sama menekan **Check-in** bersamaan: satu catatan.
- [ ] Lupa check-out: Host diberi tahu, Owner melihat **Perlu Koreksi** dan melengkapinya dengan alasan.
- [ ] Layar yang dicabut berhenti menampilkan QR, dan kodenya ditolak.

Pemindaian dengan kamera ponsel memerlukan pratinjau HTTPS
([6G.5](../../FLOCKTOW_HANDOFF.md#tahap-6g--mode-host)).

## 16. Sesi live dan pantauan · Tahap 6G.4

Host mencatat sesi live di `/host`, Owner memantaunya di **Absensi Host →
Pantauan Live**. [Panduan penggunaan](../../web/README.md#sesi-live-riwayat-dan-pantauan--tahap-6g4).

[Migrasi 6G.4](../migrations/20270102000000_live_sessions.sql):

- menambah tabel `live_sessions` dan `live_session_changes`;
- menambah RPC `flocktow_host_live` dan `flocktow_correct_live`;
- memperbarui `flocktow_host_punch` dan `flocktow_save_attendance` agar check-out
  dan koreksi absensi memperhitungkan sesi live;
- memindahkan batas check-out Host ke `flocktow_private.check_out_closed`.

Tabel absensi tidak mendapat kolom baru dan baris lama tidak diubah.

### Sebelum pemasangan 6G.4

1. Pastikan [6G.3](#15-absen-mandiri-dan-qr-studio--tahap-6g3) terpasang, lalu
   cocokkan auditnya dengan kolom 6G.3. Audit 01 versi 6G.4 menandai objek 6G.4
   `present=false`, jadi hitungan `present=true` tetap sama.
2. Siapkan cadangan, lalu simpan hasil 01, 02 dan 07 tepat sebelum pemasangan
   di luar Git. Pada hasil 01, `live_sessions` belum ada dan `definition_lf`
   berikut cocok:
   - `public.flocktow_save_attendance(uuid,jsonb)` → `78908125604fac8549903ae1e3a91a40`
   - `public.flocktow_host_punch(jsonb)` → `6a1e342c3ef70249ad70510e5a402fd2`

Migrasi memeriksa sendiri kedua definisi itu, lalu berhenti tanpa mengubah apa
pun bila ada yang berbeda.

### Pemasangan 6G.4 satu kali

Development dan deployment memakai database yang sama.

| Keadaan | Akibat |
|---|---|
| Migrasi terpasang, kode 6G.3 masih berjalan | Absensi dan absen mandiri tetap bekerja. Sesi live belum tersedia |
| Kode 6G.4 berjalan, migrasi belum terpasang | Absensi dan absen mandiri tetap bekerja. Kartu **Sesi Live** dan **Pantauan Live** menampilkan pesan tidak dapat dimuat |

1. Setelah persetujuan pemilik, jalankan **hanya**
   [20270102000000_live_sessions.sql](../migrations/20270102000000_live_sessions.sql)
   utuh, sekali, di SQL Editor.
2. Sebelum mengubah data, ulangi 01, 02 dan 07. Hasil 02 dan 07 harus identik
   dengan langkah sebelumnya. Cocokkan 01 dengan tabel di bawah.
3. Jalankan `pnpm check:cloud` dari `web/`. Target: 31/31 objek menolak anonim
   dan kode keluar 0.

| Audit 01 — hasil simulasi PostgreSQL 17.5 | 6G.3 | 6G.4 |
|---|---:|---:|
| Tabel dan view | 29 | 31 |
| Tabel dengan RLS | 24 | 26 |
| Policy | 26 | 29 |
| RPC publik | 22 | 24 |
| Fungsi privat | 11 | 12 |
| Trigger | 2 | 2 |
| Kolom | 296 | 317 |
| Constraint | 175 | 188 |
| Indeks | 68 | 74 |

| `definition_lf` baru atau berubah | Setelah 6G.4 |
|---|---|
| `public.flocktow_save_attendance(uuid,jsonb)` | `c14db292f6f3ad3714a1939e5036db45` |
| `public.flocktow_host_punch(jsonb)` | `29597a4ba389e54f2d1a3cf0262ba1ac` |
| `public.flocktow_host_live(jsonb)` | `0de8e2c8b32f9ea01a772bb32fcbb089` |
| `public.flocktow_correct_live(uuid,jsonb)` | `9474f2128ed26719e6f045c3b4d68f9e` |
| `flocktow_private.check_out_closed(public.host_attendance,timestamptz)` | `61b1d993495e7bbc5d61ba0769f27837` |

Kedua RPC baru memakai `security_definer=true`, `search_path` kosong dan menolak
anon. `authenticated` hanya mendapat SELECT pada kedua tabel: Owner untuk
bisnisnya, Host untuk sesinya sendiri. Riwayat koreksi hanya untuk Owner.

### Penerimaan 6G.4

**Hanya di bisnis sintetis terpisah yang disetujui.** Setelah Host uji punya
sesi live, jalankan lagi [08](#penerimaan-6g2-dan-audit-08) dengan UID-nya;
hasilnya tetap `HOST_PRIBADI_OK`. Skrip itu kini juga memeriksa bahwa Host tidak
bisa membaca sesi Host lain atau riwayat koreksi.

- [ ] Audit 01 sesuai; hasil 02 dan 07 identik sebelum dan sesudah pemasangan.
- [ ] **Mulai Live** belum tersedia sebelum check-in. Check-out ditolak selama sesi masih berjalan.
- [ ] Dua HP dengan akun Host yang sama menekan **Mulai Live** bersamaan: satu sesi.
- [ ] Pantauan Live menampilkan sesi baru tanpa memuat ulang halaman.
- [ ] Lupa mengakhiri: Owner melengkapi sesi, lalu check-out. Jam kerja yang tidak mencakup sesi ditolak.
- [ ] Riwayat Host hanya berisi data Host itu sendiri.
