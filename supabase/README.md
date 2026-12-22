# Supabase uji · Tahap 4

Gunakan lingkungan uji lokal dan data sintetis. Jangan hubungkan CLI ke proyek
produksi, menjalankan bootstrap arsip atau memasukkan data pemilik.

## Memperbarui skema

1. Pastikan target **Supabase uji** dan buat cadangan bila ada data yang ingin
   dipertahankan. Periksa migrasi inventaris `20261222000000` dan penjualan
   `20261222010000` sudah terpasang.
2. Jika Tahap 3 sudah terpasang, jalankan **sekali** seluruh isi
   [20261222020000_smart_import.sql](migrations/20261222020000_smart_import.sql)
   di SQL Editor uji. Pada database kosong, jalankan ketiga migrasi sesuai
   urutan nama. Untuk stack lokal yang mencatat migrasi lewat Supabase CLI
   3.7.0, gunakan `pnpm exec supabase migration up --workdir ..` dari `web/`
   sebagai pengganti SQL Editor. Target bawaan CLI ini lokal.
3. Periksa tabel dan RPC dengan kueri berikut. Ketiga kolom harus terisi.

```sql
select to_regclass('public.import_staging') as staging,
       to_regclass('public.import_batches') as riwayat,
       to_regprocedure('public.flocktow_import_sales(uuid,uuid,integer)') as konfirmasi;
```

Migrasi menambah tabel, kolom, view, kebijakan RLS dan fungsi. Akun lama
tetap memakai pratinjau demo. Jangan menjalankan `seed.sql`, `fixtures/`
atau `db reset` di database berisi data. Untuk mencoba **Konfirmasi Impor**
dengan data sintetis, jalankan `pnpm build` lalu `pnpm start:local` dari
`web/`. Runner membuat klaster kosong dan memasang migrasi serta data uji
secara otomatis. Login sebagai `import@example.invalid` sesuai
[panduan aplikasi](../web/README.md#verifikasi-tahap-4).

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
- `seed.sql` khusus database uji kosong. Enam akun Auth sintetis dan lima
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
  Lihat [hasil dan cara menjalankan aplikasi](../web/README.md).

Pada 22 Desember 2026, `pnpm test:db --alternate` lulus 156/156 pemeriksaan
pgTAP di PostgreSQL 16.10: 32 inventaris, 54 penjualan dan 70 Smart Import. Pengujian
pemisahan sumber memasukkan dua baris contoh melalui SQL di dalam transaksi
uji, lalu memeriksa bahwa RPC manual menolak edit dan pembatalan keduanya.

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
  kelompok riwayat. UI riwayat server dan RPC Undo menunggu Tahap 5.

## Windows tanpa Docker

Jalankan dari `web/`: `pnpm test:db` untuk pgTAP, atau `pnpm build` lalu
`pnpm test:local` untuk pgTAP beserta Playwright. `pnpm start:local` setelah
build atau `pnpm dev:local` membuat lingkungan serupa untuk penggunaan interaktif.

`scripts/native-supabase.py` memakai `initdb` dan `pg_ctl` untuk klaster
PostgreSQL sementara di `127.0.0.1:55432`, Auth v2.200.0 di `55433`,
PostgREST v16.8 di `55434`, dan penerus HTTP terbatas di `55431`.
Penerus menerima kunci publik acak dan meneruskan JWT pengguna. Hanya proses
uji otomatis yang dapat menyimulasikan gangguan baca katalog serta hilangnya
respons setelah penyimpanan pesanan atau impor melalui berkas penanda sementara.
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

## Alternatif Supabase CLI dengan Docker

Konfigurasi `config.jsonc` ditujukan untuk proyek lokal kosong. Dari `web/`:

```sh
pnpm exec supabase start --workdir ..
pnpm exec supabase test db --workdir ..
```

Gunakan hanya URL lokal `http://127.0.0.1:54321` dan **publishable key** dari
stack tersebut untuk `web/.env.local`, mengikuti `.env.example`. Jalankan
`pnpm dev`. Untuk `pnpm test:supabase`, ekspor ketiga variabel yang sama ke
lingkungan shell Playwright setelah build. Tes mengubah produk, pesanan dan
mutasi uji. Simulasi gangguan penerus HTTP hanya tersedia di runner native.
Gunakan stack sekali pakai. Akhiri dengan
`pnpm exec supabase stop --workdir ..`. Alur Docker belum diuji di mesin ini.
