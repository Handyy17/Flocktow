FLOCKTOW — LOGIN/LOGOUT SUPABASE AUTH (TAHAP 1)
================================================

ISI KONFIGURASI:
1. Buka index.html dengan VS Code.
2. Cari FLOCKTOW_SUPABASE_CONFIG.
3. Isi url dengan Project URL Supabase (contoh: https://abc123.supabase.co).
4. Isi publishableKey dengan Publishable Key project Anda (bukan secret/service_role).
5. Simpan file.

MENJALANKAN:
- Cara termudah: klik kanan index.html > Open with Live Server (extension VS Code).
- Atau buka terminal dalam folder ini: python -m http.server 5500
- Buka http://localhost:5500
- Browser perlu internet untuk memuat SDK Supabase dari jsDelivr.
- Login dengan email/password yang dibuat di Supabase > Authentication > Users.
- Logout lewat ikon pintu di bagian profil bawah sidebar; ada dialog konfirmasi.

PENGUJIAN:
1. Pastikan tanpa login dashboard tidak terlihat.
2. Login email/password salah -> pesan error.
3. Login akun Owner -> masuk ke dashboard, seluruh 7 halaman seperti semula.
4. Refresh -> tetap login jika token/session masih valid.
5. Logout -> kembali ke login; dashboard tersembunyi.
6. Login lagi -> data demo Anda masih ada pada browser dan akun yang sama.

BATASAN SAAT INI (PENTING):
- Hanya Authentication yang terhubung Supabase.
- Data order, inventory, asset, keuangan, dan absensi BELUM terhubung PostgreSQL.
- Data demo disimpan di localStorage dan dipisah menurut user ID pada browser tersebut.
- Ini belum menerapkan authorization/role, RLS, audit trail, atau transaksi atomik di server.
- Tidak menyediakan verifikasi keamanan tingkat produksi untuk transaksi/stok.
- Jangan gunakan untuk menyimpan data operasional nyata atau informasi sensitif.
- Fungsi login tergantung internet dan layanan Supabase tersedia.
- Publishable Key adalah kunci sisi klien; jangan pernah menaruh secret atau service_role di HTML.

LANGKAH TAHAP 2:
- Buat schema SQL untuk products, stock_movements, orders, order_items, profiles,
  business_members dan RLS sebelum memindahkan CRUD ke backend.
- Implementasikan atomic stock mutation via Database Function/Postgres RPC.
- Ganti operasi save() localStorage dengan service layer Supabase secara bertahap.
