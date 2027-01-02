# Supabase Cloud Flocktow · Tahap 6.0–6G.4 dan Multi-Owner

Development dan deployment memakai proyek Supabase Cloud lama yang sudah
terhubung ke HTML inventaris. Alur aktif **tanpa Docker/Supabase lokal** ada
di [panduan Cloud](cloud/README.md): audit baca-saja, perbandingan inventaris,
pilihan migrasi yang kurang, login Owner dan penyiapan bisnis sintetis.

Untuk berbagi satu bisnis, ikuti [panduan Multi-Owner](cloud/README.md#9-multi-owner).
Tambahkan atau pilih akun di **Authentication → Users**. Setelah audit dan
migrasi, administrator memberi atau mencabut akses dengan
[05_manage_owner.sql](cloud/05_manage_owner.sql) di SQL Editor.

Untuk [Akun Host 6G.2](cloud/README.md#14-akun-host--tahap-6g2), Owner membuat
akun langsung dari dashboard Flocktow. Jangan gunakan skrip 05 untuk Host.
`multi_shift` (6G.1) dan `host_accounts` (6G.2) sudah terpasang dan auditnya
sesuai. Tabel `studio_screens` ([6G.3](cloud/README.md#15-absen-mandiri-dan-qr-studio--tahap-6g3))
sudah terlihat di API, audit SQL sesudahnya menunggu.
[`live_sessions` (6G.4)](cloud/README.md#16-sesi-live-dan-pantauan--tahap-6g4)
belum dipasang.

Migrasi/fixture dan hasil lokal Tahap 2–5 di bawah dipertahankan sebagai
rekam verifikasi. Fixture hanya untuk klaster sekali pakai, tidak untuk
proyek Cloud bersama. Tidak ada migrasi Cloud otomatis dari aplikasi.

## Memperbarui skema

**Proyek Cloud lama:** mulai dari [audit skema](cloud/01_audit_readonly.sql)
dan [panduan upgrade](cloud/README.md#3-memilih-migrasi-yang-belum-terpasang).
Jangan mengulang baseline atau mengasumsikan skema kosong. Langkah berikut
adalah dokumentasi historis untuk database uji lokal.

1. Pastikan target **Supabase uji** dan buat cadangan bila ada data yang ingin
   dipertahankan. Periksa migrasi inventaris `20261222000000` dan penjualan
   `20261222010000` serta Smart Import `20261222020000` sudah terpasang.
2. Jika Tahap 4 sudah terpasang, jalankan **sekali** seluruh isi
   [20261222030000_import_history.sql](migrations/20261222030000_import_history.sql)
   di SQL Editor uji. Jika masih Tahap 3, pasang
   [migrasi Smart Import](migrations/20261222020000_smart_import.sql) dahulu.
   Pada database kosong, jalankan keempat migrasi sesuai urutan nama.
   Untuk stack lokal yang mencatat migrasi lewat Supabase CLI
   3.7.0, gunakan `pnpm exec supabase migration up --workdir ..` dari `web/`
   sebagai pengganti SQL Editor. Target bawaan CLI ini lokal.
3. Periksa tabel dan RPC dengan kueri berikut. Semua kolom harus terisi.

```sql
select to_regclass('public.import_staging') as staging,
       to_regclass('public.import_batches') as riwayat,
       to_regclass('public.import_undos') as pembatalan,
       to_regprocedure('public.flocktow_import_sales(uuid,uuid,integer)') as konfirmasi,
       to_regprocedure('public.flocktow_import_csv(uuid,uuid,integer)') as csv,
       to_regprocedure('public.flocktow_preview_undo(uuid,uuid,boolean)') as dampak,
       to_regprocedure('public.flocktow_undo_import(uuid,uuid,boolean,text)') as undo;
```

Migrasi menambah tabel, kolom, view, kebijakan RLS dan fungsi. Akun tanpa
`import_settings` tetap memakai pratinjau demo. Jangan menjalankan `seed.sql`, `fixtures/`
atau `db reset` di database berisi data. Untuk mencoba **Konfirmasi Impor**
dengan data sintetis, jalankan `pnpm build` lalu `pnpm start:local` dari
`web/`. Runner membuat klaster kosong dan memasang migrasi serta data uji
secara otomatis. Login sebagai `import@example.invalid` sesuai
[panduan aplikasi](../web/README.md#verifikasi-tahap-5).

Riwayat Tahap 4 tetap tersedia. Migrasi mengisi versi pesanan terkait dari
snapshot audit yang sudah ada; snapshot sebelum/sesudah dan `after_version`
tetap dipertahankan. Riwayat lama dengan versi yang tidak cocok atau tanpa
bukti keadaan pesanan yang memadai akan menolak Undo. Riwayat browser HTML
tidak dipindahkan otomatis. Gunakan aplikasi Tahap 5 sesudah migrasi ini;
untuk meninjau Tahap 4, gunakan revisi `26d9829` dan klaster terpisah.
Simulasi upgrade dari skema/fixture revisi itu lulus 27/27 pemeriksaan,
termasuk nilai lama pada 13 tabel/view, Undo berantai dan perlindungan
pesanan yang diubah pada impor lama yang hanya berisi penghasilan.

## Isi skema dan data uji

- `migrations/20261222000000_inventory.sql` menyalin transaksi dari
  `../backup/sql/01_schema_rls.sql` tanpa mengubah isi dari `begin` sampai
  `commit`. Tiga tabel memakai RLS, empat kebijakan Owner, izin terbatas untuk
  kolom master, serta RPC `flocktow_create_product` dan `flocktow_change_stock`.
- `migrations/20261222010000_sales.sql` menambahkan `sales_orders`,
  `sales_order_items`, RLS untuk kedua tabel, kunci asing gabungan per bisnis,
  tiga RPC publik dan dua fungsi internal dalam `flocktow_private`. Owner
  dapat membaca pesanan dan item milik bisnisnya. Penulisan melewati RPC.
- `migrations/20261222020000_smart_import.sql` memperluas pesanan dan
  menambah penyimpanan laporan, toko, staging, riwayat perubahan serta tiga RPC.
- `migrations/20261222030000_import_history.sql` menambah `import_undos`,
  metadata penjagaan versi, rincian `import_batches`, serta tiga RPC untuk
  CSV, pratinjau Undo dan konfirmasi Undo.
- `migrations/20261224000000_operating_expenses.sql` menyiapkan pengeluaran
  manual, audit, view gabungan dengan iklan impor, dan RPC Owner
  `flocktow_save_expense`. Skema terdeteksi saat audit 6B. Lihat
  [penerimaan Tahap 6A](cloud/README.md#6-operasional--tahap-6a).
- [20261226000000_assets.sql](migrations/20261226000000_assets.sql) menyiapkan
  `assets`, `asset_changes` dan RPC Owner `flocktow_save_asset`. Nomor aset,
  versi, pengulangan permintaan dan audit diperiksa dalam satu transaksi.
  [Audit 6B](cloud/README.md#7-investasi--aset--tahap-6b) setelah pemasangan
  oleh pemilik sesuai. Transaksi Owner di Cloud belum diverifikasi.
- [20261226010000_host_attendance.sql](migrations/20261226010000_host_attendance.sql)
  menyiapkan empat tabel dan RPC `flocktow_save_attendance` untuk profil,
  jadwal mingguan, absensi serta riwayat koreksi. Ikuti [panduan 6C](cloud/README.md#8-absensi-host--tahap-6c)
  untuk verifikasi Cloud.
- [20261227000000_multi_owner.sql](migrations/20261227000000_multi_owner.sql)
  mempertahankan `businesses.owner_id` dan menambah `business_members`
  untuk Owner tambahan. RLS dan 14 RPC menggunakan pemeriksaan akses
  `flocktow_private.owner_business()`. Untuk modul berikutnya, gunakan
  pemeriksaan ini atas ID bisnis dan tetap gunakan `auth.uid()` untuk pelaku.
  Pemberian akses melalui `flocktow_private.set_owner_access` terbatas pada
  administrator. Migrasi tidak mengisi keanggotaan.
- [20270101000000_multi_shift.sql](migrations/20270101000000_multi_shift.sql)
  menambah beberapa shift per host beserta lokasinya. `host_shifts` memakai
  kunci `(business_id, host_id, position)`, dan `host_attendance` menerima satu
  catatan per shift per tanggal. RPC `flocktow_save_attendance` menerima
  `shifts` untuk profil dan `shiftStart` untuk pencatatan; format lama ditolak.
  Migrasi berhenti bila definisi RPC berbeda dari audit Multi-Owner, termasuk
  saat dijalankan dua kali. [Pemasangan 6G.1](cloud/README.md#13-beberapa-shift-per-host--tahap-6g1)
  sudah dilaporkan pengguna. Jangan menjalankannya lagi di proyek lama.
- [20270101010000_host_accounts.sql](migrations/20270101010000_host_accounts.sql)
  menambah tabel `host_accounts` dengan RLS tanpa izin akses langsung. Satu
  profil Host hanya boleh punya satu akun aktif. `business_members` tetap
  khusus Owner. Tiga policy `host_read_self` memberi Host akses SELECT ke
  profil, shift dan absensinya sendiri setelah sandi sementara diganti.
  `flocktow_private.set_owner_access` dan [skrip 03](cloud/03_prepare_test_business.sql)
  menolak UID Host sebagai Owner, termasuk akun yang sudah dicabut.
- [20270101020000_self_attendance.sql](migrations/20270101020000_self_attendance.sql)
  menambah `studio_screens` (kunci QR tanpa izin baca), `host_accounts.screen_id`
  dan absen mandiri Host. Migrasi berhenti bila empat definisi 6G.2 berbeda
  atau pgcrypto tidak ada di skema `extensions`.
- [20270102000000_live_sessions.sql](migrations/20270102000000_live_sessions.sql)
  menambah `live_sessions` dan `live_session_changes`, RPC `flocktow_host_live`
  dan `flocktow_correct_live`, serta memperbarui `flocktow_host_punch` dan
  `flocktow_save_attendance`. Migrasi berhenti bila definisi 6G.3 berbeda.
- `seed.sql` khusus database uji kosong. Tujuh akun Auth sintetis dan lima
  bisnis. `owner@example.invalid` memiliki tiga SKU dan tiga mutasi acuan
  Tahap 2. `other@example.invalid` memiliki katalog kosong, sedangkan
  `empty@example.invalid` tidak memiliki bisnis. Produk dan dua pesanan
  `sales@example.invalid` dibuat melalui RPC di bisnis terpisah.
- `fixtures/import.sql` mengisi 12 SKU bersaldo nol dan 43 contoh pembanding
  untuk `import@example.invalid`. Tidak ada penjualan awal. `fixtures/november.sql`
  mengisi 18 SKU serta 26 pesanan manual untuk `sales-import@example.invalid`.
  Hanya dua bisnis sintetis ini yang memiliki `import_settings` dan toko.
- `tests/inventory.sql` dan `tests/sales.sql` masing-masing membuat fixture
  sendiri dalam transaksi, mengganti peran ke `anon` dan `authenticated`,
  mengatur klaim Owner, lalu `rollback`. `tests/smart_import.sql` memakai
  akun dan contoh sintetis di atas dan juga menjalankan `rollback`.
  `tests/import_history.sql` menguji kelompok campuran, konflik, pemulihan
  snapshot/HPP, perlindungan SKU, kompensasi CSV dan atomisitas Undo.
  `tests/operating_expenses.sql` menyiapkan pemeriksaan izin, retry, konflik,
  atomisitas audit dan integrasi iklan/Undo.
  [tests/assets.sql](tests/assets.sql) berisi 72 pemeriksaan pgTAP untuk
  isolasi Owner, validasi, versi, retry, batas pembaca dan perlindungan stok
  serta biaya. [tests/attendance.sql](tests/attendance.sql) menguji Owner,
  jadwal, konflik, koreksi, jam lintas tengah malam, batas 10.000 host dan
  10.000 absensi serta rollback. Ketiganya lulus dalam simulasi PostgreSQL
  17.5 di memori (65 + 72 + 104), menggunakan
  PGlite 0.3.16, pgTAP 1.3.4, `auth.uid()` dan akun sintetis. Lingkungan
  satu koneksi ini belum menguji persaingan transaksi nyata atau Supabase
  hosted. Seluruh tes ini khusus fixture sekali pakai. Jangan jalankan
  pada proyek Cloud bersama.
  Lihat [hasil dan cara menjalankan aplikasi](../web/README.md).
- [tests/multi_owner.sql](tests/multi_owner.sql) menguji hak Owner utama
  dan dua akun tambahan, akun tanpa izin, bisnis lain, akses ganda, draf
  impor, audit, konflik, pengulangan dan pencabutan pada seluruh RPC.
  Simulasi 27 Desember 2026: **607/607** pemeriksaan pgTAP lulus pada
  delapan berkas, termasuk 117 pemeriksaan Multi-Owner. Pengujian memakai
  PostgreSQL 17.5 di memori dan peran Auth sintetis pada satu koneksi.
- Sesudah 6G.1, 1 Januari 2027: **663/663** pemeriksaan lulus pada delapan
  berkas di lingkungan yang sama. `tests/attendance.sql` kini berisi 158
  pemeriksaan, termasuk shift bertumpuk pada malam dan pergantian pekan,
  dua catatan pada hari yang sama, batas 21 shift per host dan 10.000 shift
  per bisnis. Simulasi upgrade dari data 6C memasang migrasi dengan akhir
  baris Windows: data Absensi lama identik, dan skrip Cloud
  [03](cloud/03_prepare_test_business.sql), [06](cloud/06_test_owner_transactions_rollback.sql)
  serta [07](cloud/07_attendance_readonly.sql) berjalan sesuai harapan.
- Sesudah 6G.2, 1 Januari 2027: **872/872 pgTAP** pada sembilan berkas di
  PostgreSQL 17.5 dalam memori dan PostgreSQL 16.10 sekali pakai. Termasuk
  [209 pemeriksaan akun Host](tests/host_accounts.sql): isolasi dua bisnis,
  beberapa Host, semua RPC Owner, sesi lama, reservasi reset, audit, konflik
  dan pemulihan. Simulasi upgrade mempertahankan semua baris yang dibandingkan
  di tujuh tabel (`hosts`, `host_shifts`, `host_attendance`, `host_attendance_changes`,
  `businesses`, `business_members`, `products`), 15 nilai 02 serta seluruh hasil
  07. Pemasangan ulang dan perubahan definisi ditolak. Skrip 06 menghasilkan
  `UJI_OWNER_TRANSAKSI_OK` dan rollback. [Skrip 08](cloud/08_host_access_readonly.sql)
  juga diperiksa dengan sesi Supabase Auth asli pada data sintetis.
- Sesudah 6G.3, 2 Januari 2027: **991/991 pgTAP** pada sepuluh berkas di
  PostgreSQL 17.5 dalam memori, termasuk
  [116 pemeriksaan absen mandiri](tests/self_attendance.sql): batas waktu
  check-in dan check-out, kode QR, pengulangan permintaan, isolasi layar dan
  Host, serta aturan Owner yang ikut berubah. Simulasi upgrade dari data yang
  dibuat RPC 6G.2 mempertahankan semua baris lama pada delapan tabel, 15 nilai
  02 dan seluruh hasil 07, juga dengan akhir baris Windows. Definisi yang
  berubah, pgcrypto yang hilang dan pemasangan ulang ditolak tanpa perubahan.
  Skrip 06 tetap menghasilkan `UJI_OWNER_TRANSAKSI_OK`.
- Sesudah 6G.4, 2 Januari 2027: **1.103/1.103 pgTAP** pada sebelas berkas di
  PostgreSQL 17.5 dalam memori, termasuk
  [109 pemeriksaan sesi live](tests/live_sessions.sql): batas jam kerja, satu
  sesi berjalan per shift, pengulangan permintaan, isolasi Host dan bisnis,
  koreksi sesi dan koreksi absensi. Simulasi upgrade dari data 6G.3
  mempertahankan semua baris lama serta hasil 02 dan 07, juga dengan akhir baris
  Windows. Definisi yang berubah dan pemasangan ulang ditolak tanpa perubahan.

Pada 22 Desember 2026, `pnpm test:db --alternate` lulus 249/249 pemeriksaan
pgTAP di PostgreSQL 16.10: 32 inventaris, 54 penjualan, 70 Smart Import dan
93 riwayat/Undo/CSV. Pengujian
pemisahan sumber memasukkan dua baris contoh melalui SQL di dalam transaksi
uji, lalu memeriksa bahwa RPC manual menolak edit dan pembatalan keduanya.

## Akses Host dan pemulihan akun

`SUPABASE_SECRET_KEY` hanya digunakan oleh server Next.js untuk Auth Admin.
Operasi database memakai JWT pengguna. [Aksi Owner](../web/src/features/attendance/account-actions.ts)
memvalidasi ulang akses dan mengambil UID Auth dari `flocktow_host_accounts`.
Browser mengirim ID Host dan revisi yang dilihat Owner. Setiap perintah
`flocktow_save_host_account` mengunci bisnis seperti RPC Absensi, memeriksa
Owner aktif dan memakai UUID permintaan untuk mengulang operasi dengan aman.

- **Buat.** Server membuat login terkonfirmasi dengan `app_metadata.flocktow_business`
  dan `app_metadata.flocktow_host`. `createAccount` memeriksa keduanya dan
  menolak UID Owner. `flocktow_host_leftover` hanya mencari akun Auth bertanda
  dari bisnis ini yang belum ditautkan atau sudah dicabut. Jika penautan
  tidak terkonfirmasi, server mencoba menghapus login baru. FK `RESTRICT`
  melindungi akun yang ternyata sudah tertaut.
- **Masuk.** `flocktow_host_profile()` memeriksa UID, status akun dan
  `session_id` JWT di `auth.sessions`. `temporary_password_mark` berupa SHA-256
  dari `auth.users.encrypted_password` saat pembuatan atau reset. Selama
  nilainya sama, Host hanya mendapat status dan identitas profil untuk
  mengganti sandi. Setelah sandi berubah, `flocktow_private.host_account()`
  membuka data pribadi bila profil aktif. Sesi lama yang sudah ditutup oleh
  Auth tidak dapat membaca data dengan token yang masih berlaku.
- **Reset.** `beginReset` memesan perubahan selama satu menit untuk satu
  Owner. Auth Admin mengganti kata sandi bersama `app_metadata.flocktow_reset`.
  `resetPassword` hanya mengesahkan perubahan jika UID, Owner, revisi dan
  tanda permintaan cocok. Server baru menampilkan sandi setelah konfirmasi.
  Jika Auth belum berubah, reservasi bisa dilepas tanpa audit sukses. Bila
  Auth sudah berubah dan database belum mengonfirmasi, profil tertutup.
  Reservasi yang ditinggalkan dapat diganti setelah satu menit.
- **Cabut.** `revokeAccount` menutup akses di database terlebih dahulu.
  Auth Admin kemudian menghapus akun secara lunak dan membebaskan email.
  Bila langkah terakhir terputus, akses data tetap tertutup. Pembuatan,
  reset selesai dan pencabutan mencatat pelaku di `host_attendance_changes`
  tanpa menyimpan email, kata sandi atau sidiknya di audit.

Lihat [bukti browser, Auth dan PostgREST](../web/tests/ACUAN.md#tahap-6g2--akun-host)
dan [penerimaan Cloud](cloud/README.md#penerimaan-6g2-dan-audit-08).

## Absen mandiri dan QR studio

`flocktow_host_punch` menentukan Host dari `auth.uid()` dan sesi yang masih
hidup. Ia mengunci bisnis seperti RPC Absensi, memakai waktu server dan
menyimpan satu bukti per UUID permintaan di `host_attendance_changes`. Perintah
yang diulang mengembalikan catatan yang sama. Dua perintah bersamaan diproses
satu per satu, sehingga yang kedua ditolak (`QA004`).

- **Kode QR.** 48 karakter berisi ID layar, nomor langkah 30 detik dan HMAC
  terpotong dengan kunci acak 32 byte per layar. Diterima pada langkahnya dan
  dua langkah sesudahnya (paling lama 90 detik). Kunci hanya dibaca fungsi
  database. `studio_screens` tidak punya grant atau policy.
- **Akun layar.** Satu baris `host_accounts` dengan `screen_id`, tanpa
  `host_id`. Sesi layar hanya boleh memanggil `flocktow_studio_display()`.
  Akun layar tidak bisa dijadikan Owner.
- **Galat untuk aplikasi.** `QA001` kode tidak berlaku, `QA002` perlu QR,
  `QA003` di luar waktu check-in, `QA004` sudah dicatat, `QA005` check-out
  dulu, `QA006` terlalu cepat, `QA007` perlu koreksi Owner.

[Perlu Koreksi](../web/README.md#perlu-koreksi) dihitung oleh aplikasi dari
catatan yang ada dan tidak disimpan sebagai status baru.

## Sesi live

`live_sessions` menyimpan satu baris per sesi dan selalu menunjuk satu catatan
absensi dari Host dan bisnis yang sama. Host membaca sesinya sendiri, Owner
membaca sesi bisnisnya. `live_session_changes` menyimpan bukti per UUID
permintaan beserta alasan koreksi dan hanya dapat dibaca Owner. Penulisan hanya
melalui RPC, dengan kunci bisnis yang sama seperti RPC Absensi.

| Aturan | Dijaga oleh |
|---|---|
| Mulai sesudah check-in, satu sesi berjalan per shift | `flocktow_host_live`; indeks unik untuk sesi terbuka |
| Check-out menunggu sesi diakhiri | `flocktow_host_punch` (`QA008`) |
| Koreksi sesi tetap di dalam jam kerja dan tidak bertumpang tindih | `flocktow_correct_live` (`QA009`, `23P01`) |
| Koreksi absensi mencakup semua sesinya | `flocktow_save_attendance` (`QA008`, `QA009`) |

Waktu dibulatkan ke menit seperti jam kerja, sehingga sesi tidak pernah melewati
check-out. `QA010` berarti status shift atau sesi sudah berubah. `QA006` dan
`QA007` sama artinya dengan absen mandiri. Batas check-out Host kini satu
fungsi, `flocktow_private.check_out_closed`, yang juga dipakai sesi live.

## Transaksi manual

Ketiga RPC memeriksa `auth.uid()` dan kepemilikan bisnis. Masing-masing
memakai `security definer` dengan `search_path` kosong dan izin eksekusi
terbatas. `source` membedakan `manual`, `flocktow_csv` dan `marketplace`.
Hanya `manual` yang dapat dibuat atau diubah melalui RPC ini.

- `flocktow_create_sale`: kunci permintaan UUID unik per bisnis. Pengulangan
  isi yang sama mengembalikan ID pesanan semula, termasuk setelah pembatalan.
  Isi berbeda dengan kunci yang sama ditolak.
- `flocktow_update_sale`: kunci pesanan dan periksa versi sebelum mengubah.
  UUID baris lama mempertahankan SKU, nama, varian dan HPP ketika produk
  tetap sama. Baris baru mengambil nilai master terkunci dan memeriksa
  kesesuaian HPP dengan pratinjau.
- `flocktow_cancel_sale`: ubah pesanan menjadi `Batal` dan kembalikan unit
  yang masih terpakai. Pembatalan ulang mengembalikan ID pesanan tanpa mutasi
  tambahan. Pembatalan final tetap tersedia untuk produk yang dinonaktifkan.

Produk dari keranjang lama dan baru dikunci menurut urutan UUID. Fungsi
menjumlahkan kuantitas per produk dan hanya mencatat perubahan saldo
(`sale` atau `sale_cancel`). Hanya `Selesai` yang mengurangi stok. Perubahan
status pengiriman dan pembayaran tidak mengubah saldo. Kesalahan pada satu
baris membatalkan seluruh perubahan dalam panggilan RPC tersebut.

## Smart Import

- `import_settings` menyimpan revisi per bisnis. Hanya Owner bisnis yang
  memiliki baris di tabel ini dapat mengimpor ke toko yang terdaftar di
  `marketplace_stores`. Seluruh tabel baru memakai RLS. Klien memperoleh
  akses baca sesuai pemilik; penulisan melewati tiga RPC. View memakai
  `security_invoker` agar RLS tetap berlaku.
- `flocktow_stage_import` menyimpan nama file dan jumlah bagian dalam
  `import_sessions`, serta data ternormalisasi per nomor bagian dalam
  `import_staging`. Permintaan ulang harus cocok dengan metadata dan
  sidik isi semula. Sesi belum selesai kedaluwarsa setelah satu jam;
  unggahan sesi berikutnya membersihkannya. Setelah konfirmasi, isi
  staging dikosongkan, sidik bagian dan hasil sesi tetap dapat diperiksa.
- `flocktow_import_sales` mengunci sesi, revisi dan produk, memeriksa
  kelengkapan, harga, SKU, HPP dan toko, lalu merekonsiliasi laporan dan
  pesanan dalam satu transaksi. Kunci pesanan meliputi bisnis, toko,
  platform dan ID eksternal teks. Kunci rincian penghasilan membedakan
  jenis, tanggal, kategori dan ID kejadian. Pencairan tanpa pasangan
  menunggu pesanan. Produk baru bersaldo nol. Impor tidak menulis mutasi stok.
- `marketplace_orders` memuat pesanan dan rincian. `marketplace_reports`
  menyimpan penghasilan, penyesuaian, retur dan iklan. `marketplace_cash`
  menampilkan dana bertanda sesuai tanggal pencairan atau penyesuaian
  untuk pesanan yang sudah cocok. `marketplace_expenses` memuat iklan.
- `flocktow_correct_return` memeriksa revisi, laporan terkait dan kuantitas
  barang layak jual. Koreksi hanya mengurangi HPP dan memperbarui versi.
- `import_changes` mencatat nilai sebelum dan sesudah perubahan beserta
  versi. `import_batches` mengelompokkan perubahan menurut sesi dan `sample`.
  Satu pesanan hanya masuk kelompok contoh bila seluruh data lama dan baru
  cocok dengan `import_examples`, termasuk UUID toko dan produk. Iklan
  selalu terpisah. Pengulangan identik tanpa perubahan tidak membuat
  kelompok riwayat. Riwayat aktif dan dibatalkan tersedia di UI Tahap 5.

## Riwayat dan Undo

- Unit pembatalan adalah `(business_id, session_id, sample)`. Kelompok
  contoh terverifikasi dapat dibatalkan terpisah dari transaksi dan iklan
  lain dalam satu sesi. Daftar nama file tetap mencakup seluruh sesi.
- `import_batches` menampilkan sumber, periode transaksi, nomor pesanan,
  jumlah perubahan dan waktu/status pembatalan. UI membaca 10 kelompok per
  halaman langsung dengan sesi Owner. `import_undos` menyimpan pelaku,
  revisi, waktu dan SKU yang dipertahankan. Keduanya mengikuti RLS; pengguna
  tidak dapat mengubah audit atau membuat bukti pembatalan sendiri.
- `flocktow_preview_undo` hanya membaca. Hasil berupa `guard`, jumlah SKU
  yang dapat dihapus dan daftar SKU yang dipertahankan; atau `blocked` untuk
  impor terkait yang lebih baru; atau `error` untuk data berubah/hilang.
- `flocktow_undo_import` mengunci revisi bisnis serta baris terkait, menghitung
  ulang dampak dan memeriksa `guard`. Impor yang saling bergantung dibatalkan
  dari terbaru. Data berbeda, item hilang, koreksi manual, perubahan versi
  atau perubahan dampak sejak pratinjau menggagalkan seluruh transaksi.
- Undo menghapus baris yang dibuat dan memulihkan snapshot sebelum pembaruan,
  termasuk pemetaan UUID, HPP historis dan koreksi retur. Keuangan dihitung
  ulang dari laporan tersisa. Versi baris terus meningkat. `expected_version`
  memungkinkan Undo berantai tanpa menulis ulang `after_version` asli.
- SKU baru hanya dihapus bila master identik, stok nol, tidak ada mutasi,
  dan tidak diperlukan oleh pesanan tersisa maupun snapshot pemulihan dari
  impor aktif lain. SKU yang diubah, dipakai, atau kemudian diisi stok tetap
  tersedia. Impor marketplace dan Undo-nya tidak mencatat mutasi stok.
- Commit dan bukti Undo berada dalam transaksi yang sama. Panggilan pertama
  mengembalikan `true`; pengulangan kelompok yang sudah dibatalkan mengembalikan
  `false` tanpa efek tambahan. Setelah respons hilang, Server Action membaca
  bukti pembatalan untuk kelompok yang tepat sebelum melaporkan berhasil.

## CSV Flocktow

`flocktow_import_csv` memakai staging bernomor yang sama, tetapi menerima
satu file berisi pesanan `kind='csv'` saja. RPC memeriksa Owner, sesi,
revisi, kelengkapan, SKU aktif, HPP katalog, nominal, nomor unik dan stok.
Seluruh pesanan, item, audit dan mutasi disimpan dalam satu transaksi.

- Pesanan memakai `source='flocktow_csv'`, status `Selesai` dan HPP saat
  transaksi. Pemotongan melalui `flocktow_private.sale_stock`, digabung per
  pesanan/produk. Pengulangan sesi mengembalikan hasil commit sebelumnya.
- Undo menghapus pesanan CSV dan menulis `sale_cancel` untuk jumlah yang
  benar-benar dipotong. Mutasi awal serta stok masuk/penyesuaian berikutnya
  tetap ada. Saldo tidak dikembalikan dengan menimpa nilai lama.
- Batas pembaca tetap 10.000 pesanan manual/CSV dan 10.000 mutasi per bisnis.
  Konfirmasi CSV memperhitungkan ruang kompensasi untuk seluruh CSV aktif.
  Jika mutasi susulan menghabiskan batas itu, pratinjau/konfirmasi Undo
  menolak kompensasi yang akan melewati batas, tanpa perubahan sebagian.
- RPC edit/batal penjualan manual menolak CSV; pembatalan dilakukan melalui
  Riwayat Import. Snapshot CSV melindungi jumlah, HPP dan atribut transaksi
  dari perubahan sebelum kompensasi.

## Arsip pengujian Tahap 2–5 · Windows native

Jalankan dari `web/`: `pnpm test:db` untuk pgTAP, atau `pnpm build` lalu
`pnpm test:local` untuk pgTAP beserta Playwright. `pnpm start:local` setelah
build atau `pnpm dev:local` membuat lingkungan serupa untuk penggunaan interaktif.

`scripts/native-supabase.py` memakai `initdb` dan `pg_ctl` untuk klaster
PostgreSQL sementara di `127.0.0.1:55432`, Auth v2.200.0 di `55433`,
PostgREST v16.8 di `55434`, dan penerus HTTP terbatas di `55431`.
Penerus menerima kunci publik acak dan meneruskan JWT pengguna. Hanya proses
uji otomatis yang dapat menyimulasikan gangguan baca katalog serta hilangnya
respons setelah penyimpanan pesanan, impor marketplace/CSV atau Undo melalui
berkas penanda sementara.
Skrip tidak menerima DSN dari luar dan berhenti bila
port yang dibutuhkan sudah dipakai. Akhiri dengan Ctrl+C agar proses dan
klaster sementara dibersihkan.

`pnpm test:db --alternate` dan `pnpm test:local --alternate` memakai
`54321`–`54324`, termasuk PostgreSQL di `54322`. Jalankan bergantian.
Gunakan direktori build terpisah bila server interaktif masih dipakai.
Opsi ini tidak tersedia untuk `start` atau `dev`. Jangan menjalankan
Supabase CLI di port yang sama.

Unduhan pertama membutuhkan internet. SHA-256 arsip Auth, PostgREST dan
sumber SQL pgTAP v1.3.4 diperiksa oleh skrip. Untuk kompilasi Go di Windows,
konfigurasi soket Unix `SO_REUSEPORT` diganti dengan listener standar Go di
salinan sementara. SQL pgTAP dimuat ke skema `extensions` klaster uji
melalui `psql`; instalasi PostgreSQL sistem tetap utuh.

Untuk membuat ulang tipe dari skema sementara, jalankan dari `web/`:

```sh
python -B -X utf8 scripts/native-supabase.py types
pnpm dlx prettier@3.8.3 --write src/lib/supabase/database.types.ts
```

Opsi `--remote` pada `gen types` CLI 3.7.0 menerima URI kustom. Skrip
menguncinya ke klaster sementara `127.0.0.1:55432` atau `127.0.0.1:54322`
dengan opsi `types --alternate`.

Docker tidak dipakai dalam roadmap berikutnya. `config.jsonc` dan runner
native tetap tersedia sebagai arsip pengujian. Suite Playwright Supabase
lama menolak konfigurasi Cloud agar fixture tidak menulis pada proyek bersama.
