# Supabase uji · Tahap 3

Hanya untuk lingkungan lokal baru dengan data sintetis. Jangan hubungkan CLI
ke proyek produksi, menjalankan bootstrap arsip atau memasukkan data pemilik.

- `migrations/20261222000000_inventory.sql` menyalin transaksi dari
  `../backup/sql/01_schema_rls.sql` tanpa mengubah isi dari `begin` sampai
  `commit`. Tiga tabel memakai RLS, empat kebijakan Owner, izin terbatas untuk
  kolom master, serta RPC `flocktow_create_product` dan `flocktow_change_stock`.
- `migrations/20261222010000_sales.sql` menambahkan `sales_orders`,
  `sales_order_items`, RLS untuk kedua tabel, kunci asing gabungan per bisnis,
  tiga RPC publik dan dua fungsi internal dalam `flocktow_private`. Owner
  dapat membaca pesanan dan item milik bisnisnya. Penulisan melewati RPC.
- `seed.sql` khusus database uji kosong. Empat akun Auth sintetis dan tiga
  bisnis. `owner@example.invalid` memiliki tiga SKU dan tiga mutasi acuan
  Tahap 2. `other@example.invalid` memiliki katalog kosong, sedangkan
  `empty@example.invalid` tidak memiliki bisnis. Produk dan dua pesanan
  `sales@example.invalid` dibuat melalui RPC di bisnis terpisah.
- `tests/inventory.sql` dan `tests/sales.sql` masing-masing membuat fixture
  sendiri dalam transaksi, mengganti peran ke `anon` dan `authenticated`,
  mengatur klaim Owner, lalu `rollback`.
  Lihat [hasil dan cara menjalankan aplikasi](../web/README.md).

Pada 22 Desember 2026, `pnpm test:db --alternate` lulus 86/86 pemeriksaan
pgTAP di PostgreSQL 16.10: 32 inventaris dan 54 penjualan. Pengujian
pemisahan sumber memasukkan dua baris contoh melalui SQL di dalam transaksi
uji, lalu memeriksa bahwa RPC manual menolak edit dan pembatalan keduanya.

## Transaksi manual

Ketiga RPC memeriksa `auth.uid()` dan kepemilikan bisnis. Masing-masing
memakai `security definer` dengan `search_path` kosong dan izin eksekusi
terbatas. `source` membedakan `manual`, `flocktow_csv` dan `marketplace`.
Hanya `manual` yang dapat dibuat atau diubah melalui RPC ini. Belum ada
jalur tulis untuk impor atau Undo di Supabase.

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

## Windows tanpa Docker

Jalankan dari `web/`: `pnpm test:db` untuk pgTAP, atau `pnpm build` lalu
`pnpm test:local` untuk pgTAP beserta Playwright. `pnpm start:local` setelah
build atau `pnpm dev:local` membuat lingkungan serupa untuk penggunaan interaktif.

`scripts/native-supabase.py` memakai `initdb` dan `pg_ctl` untuk klaster
PostgreSQL sementara di `127.0.0.1:55432`, Auth v2.200.0 di `55433`,
PostgREST v16.8 di `55434`, dan penerus HTTP terbatas di `55431`.
Penerus menerima kunci publik acak dan meneruskan JWT pengguna. Hanya proses
uji otomatis yang dapat menyimulasikan gangguan baca katalog serta hilangnya
respons setelah penyimpanan pesanan melalui berkas penanda sementara.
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
