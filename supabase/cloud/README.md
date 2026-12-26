# Tahap 6.0–6B · Proyek Supabase Cloud Flocktow lama

Development Next.js di localhost dan deployment menggunakan **proyek Cloud
yang sama** dengan HTML inventaris. Docker, WSL, Supabase lokal dan PostgreSQL
lokal tidak diperlukan untuk alur ini. Migrasi tetap dilacak di Git.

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

Publishable key tidak memiliki akses katalog SQL atau hak membuat akun.
Audit berikutnya dijalankan pemilik melalui SQL Editor. Hasil penolakan anon
belum membuktikan RLS untuk Owner, kesetaraan fungsi atau saldo stok.
Ketiga skrip SQL dalam folder ini disiapkan dan ditinjau sebagai kode;
belum dieksekusi pada database Cloud.

## 2. Audit baca-saja di SQL Editor

1. Jalankan seluruh [01_audit_readonly.sql](01_audit_readonly.sql). Hasil JSON
   berisi tabel/view, kolom, constraint, indeks, kebijakan RLS, izin,
   signature RPC, trigger, dan fingerprint definisi fungsi. Transaksi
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
| Tahap 6B lengkap | Jangan mengulang migrasi. Lanjutkan penerimaan di bisnis uji |
| Sebagian objek ada, tipe/constraint/RPC berbeda | Susun migrasi tambahan khusus berdasarkan selisih aktual |

Migrasi tambahan yang sudah tersedia:

- `../migrations/20261222010000_sales.sql`
- `../migrations/20261222020000_smart_import.sql`
- `../migrations/20261222030000_import_history.sql`
- `../migrations/20261224000000_operating_expenses.sql` — 6A, membutuhkan
  Tahap 5 lengkap. Definisi yang terpasang perlu diperiksa.
- [20261226000000_assets.sql](../migrations/20261226000000_assets.sql) — 6B,
  membutuhkan 6A lengkap. Belum dijalankan oleh asisten.

Transaksi inventaris Tahap 2 di repo identik dengan arsip HTML. Itu tidak
membuktikan kondisi Cloud; jangan mengulang baseline/`02_bootstrap_owner.sql`
pada bisnis lama. Migrasi Tahap 3–6B hanya untuk satu kali pemasangan.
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
- [ ] Audit struktur/RLS/RPC melalui SQL Editor ditinjau.
- [ ] Saldo, produk dan buku mutasi sebelum/sesudah cocok.
- [ ] Migrasi yang kurang dipasang dengan persetujuan pemilik.
- [ ] Login Owner, refresh sesi, logout dan Data Stok diverifikasi di Cloud.
- [ ] Bisnis uji Cloud dibuat dan isolasi Owner diuji.

## 6. Operasional · Tahap 6A

Implementasi aplikasi `/operasional` tersedia dan diuji memakai respons HTTP
sintetis di loopback. Pemasangan dan pengujian database tetap menunggu hasil
audit serta persetujuan pemilik. Tidak ada stack database tambahan dibuat.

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

Audit 01 juga memeriksa tiga objek dan RPC Tahap 6A (stage 6).
Periksa keberadaan dan definisinya sebelum memutuskan perlu tidaknya
migrasi 6A. Setelah perubahan yang disetujui, ulangi audit 01/02.
Jangan menjalankan tes pgTAP berfixture
lokal pada proyek ini. Skenario penerimaan berikut dilakukan **hanya pada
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

Audit 01 versi `flocktow-cloud-6b` mencakup `assets`, `asset_changes` dan
`flocktow_save_asset(uuid,jsonb)`. Jika sudah ada objek bernama sama, periksa
definisi, hak akses dan isi sebelum menyusun perubahan. Jangan menimpa tabel
yang sudah berisi data. Bila 6A lengkap dan seluruh objek 6B belum ada,
migrasi 6B dapat diajukan untuk persetujuan setelah tinjauan dan cadangan.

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

Laporan khusus aset tersedia dari kartu **Depresiasi / Tahun**. Dashboard,
laba sidebar, Keuangan dan Absensi masih memakai data demo. Penerimaan lintas
modul menunggu 6D/6E dan pengujian pada bisnis uji.
