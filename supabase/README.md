# Supabase uji · Tahap 2

Hanya untuk lingkungan lokal baru dengan data sintetis. Jangan hubungkan CLI
ke proyek produksi, menjalankan bootstrap arsip atau memasukkan data pemilik.

- `migrations/20261222000000_inventory.sql` menyalin transaksi dari
  `../backup/sql/01_schema_rls.sql` tanpa mengubah isi dari `begin` sampai
  `commit`. Tiga tabel memakai RLS, empat kebijakan Owner, izin terbatas untuk
  kolom master, serta RPC `flocktow_create_product` dan `flocktow_change_stock`.
- `seed.sql` khusus database uji kosong. Tiga akun Auth sintetis, dua bisnis,
  tiga produk dan tiga mutasi awal. Akun ketiga sengaja tanpa bisnis.
- `tests/inventory.sql` membuat fixture sendiri di dalam transaksi, mengganti
  peran ke `anon` dan `authenticated`, mengatur klaim Owner, lalu `rollback`.
  Lihat [hasil dan cara menjalankan aplikasi](../web/README.md).

## Windows tanpa Docker

Jalankan dari `web/`: `pnpm test:db` untuk pgTAP, atau `pnpm build` lalu
`pnpm test:local` untuk pgTAP beserta Playwright. `pnpm start:local` setelah
build atau `pnpm dev:local` membuat lingkungan serupa untuk penggunaan interaktif.

`scripts/native-supabase.py` memakai `initdb` dan `pg_ctl` untuk klaster
PostgreSQL sementara di `127.0.0.1:55432`, Auth v2.200.0 di `55433`,
PostgREST v16.8 di `55434`, dan penerus HTTP terbatas di `55431`.
Penerus menerima kunci publik acak dan meneruskan JWT pengguna. Hanya proses
uji otomatis yang dapat mensimulasikan gangguan baca katalog lewat berkas
penanda sementara. Skrip tidak menerima DSN dari luar dan berhenti bila
port yang dibutuhkan sudah dipakai. Akhiri dengan Ctrl+C agar proses dan
klaster sementara dibersihkan.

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
menguncinya ke klaster sementara `127.0.0.1:55432`.

## Alternatif Supabase CLI dengan Docker

Konfigurasi `config.jsonc` ditujukan untuk proyek lokal kosong. Dari `web/`:

```sh
pnpm exec supabase start --workdir ..
pnpm exec supabase test db --workdir ..
```

Gunakan hanya URL lokal `http://127.0.0.1:54321` dan **publishable key** dari
stack tersebut untuk `web/.env.local`, mengikuti `.env.example`. Jalankan
`pnpm dev`. Untuk `pnpm test:supabase`, ekspor ketiga variabel yang sama ke
lingkungan shell Playwright setelah build. Tes membuat produk dan mutasi uji
di bisnis B. Gunakan stack sekali pakai. Akhiri dengan
`pnpm exec supabase stop --workdir ..`. Alur Docker belum diuji di mesin ini.
