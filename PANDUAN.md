# Flocktow — SQL & RLS Produk/Stok (Tahap 2)

Ini **database tahap awal**, bukan migrasi otomatis data dummy dari dashboard lama.

## Langkah 1: Buat database dan RLS

1. Masuk ke project `flocktow-business` di Supabase.
2. Buka **SQL Editor → New query**.
3. Buka file `01_schema_rls.sql`, salin seluruh isi, tempel, klik **Run**.
4. Pastikan muncul status berhasil. Tabel: `businesses`, `products`, `stock_movements`.

**Perhatian:** Anda memakai branch yang ditandai PRODUCTION di Supabase; jika sudah ada data bisnis nyata, gunakan lingkungan development/backup serta review perubahan sebelum eksekusi. Jangan masukkan `service_role` / secret key ke HTML.

## Langkah 2: Hubungkan akun Owner

1. Buka **Authentication → Users**, salin **User UID** akun Owner (format UUID; bukan email).
2. Buka `02_bootstrap_owner.sql`.
3. Ganti `GANTI_DENGAN_UUID_OWNER` dengan UUID Owner Anda.
4. Jalankan isi query di **SQL Editor**.
5. Simpan hasil kolom `business_id` untuk pengujian.

Pengaitan user dilakukan hanya lewat SQL Editor oleh pemilik project. Setelah itu, RLS memastikan user lain tidak otomatis mendapat akses.

## Langkah 3: Uji tabel dan policy

Jalankan isi `03_verifikasi.sql`. Kolom `rls_enabled` untuk ketiga tabel seharusnya `true`. SQL Editor berjalan dengan izin administratif, sehingga query di sana **tidak** cukup untuk membuktikan policy bekerja.

## Langkah 4: Tes dari browser Flocktow sesudah Login

Buka halaman dashboard melalui **Live Server** dan login Owner. Buka DevTools dengan `F12` → tab **Console**. Variabel `authClient` sudah tersedia di HTML Flocktow Auth versi sebelumnya. Jika Anda memodifikasi nama variabel tersebut, sesuaikan.

**A. Baca bisnis Owner:**

```javascript
const { data: businesses, error: businessError } = await authClient
  .from('businesses').select('id,name');
console.log({ businesses, businessError });
```

Seharusnya satu baris `Flocktow` muncul bila akun Owner dan UUID benar.

**B. Tambah produk contoh (satu kali saja):**

```javascript
const businessId = businesses[0].id;
const { data: newProductId, error: createError } = await authClient.rpc(
  'flocktow_create_product', {
    p_business_id: businessId,
    p_sku: 'FTW-TEST-001',
    p_name: 'Kaos Oversize Basic',
    p_barcode: '8990000000001',
    p_variant: 'Hitam',
    p_size: 'L',
    p_category: 'Fashion',
    p_location: 'Gudang Utama',
    p_initial_stock: 20,
    p_min_stock: 5,
    p_cost_price: 55000,
    p_selling_price: 119000
  });
console.log({ newProductId, createError });
```

Seharusnya `newProductId` berisi UUID. Jika script dijalankan dua kali, SKU yang sama akan gagal (ini benar; SKU harus unik per bisnis).

**C. Uji stok masuk:**

```javascript
const { data: stockAfter, error: stockError } = await authClient.rpc(
  'flocktow_change_stock', {
    p_product_id: newProductId,
    p_delta: 7,
    p_reason: 'Restock contoh',
    p_kind: 'stock_in',
    p_reference: 'TEST-RESTOCK-001'
  });
console.log({ stockAfter, stockError });
```

Jika stok awal 20, `stockAfter` harus **27**. Jalankan hanya sekali untuk menghindari restock ganda.

**D. Lihat data produk dan jejak mutasi:**

```javascript
console.log(await authClient.from('products')
  .select('id,sku,name,stock_qty,min_stock,cost_price,selling_price'));
console.log(await authClient.from('stock_movements')
  .select('movement_type,qty_delta,before_qty,after_qty,note,created_at')
  .order('created_at', { ascending: false }));
```

Seharusnya muncul mutasi `opening` (0 → 20) dan `stock_in` (20 → 27).

**E. Tes pembatasan akses:**

```javascript
console.log(await authClient.from('products')
  .update({ stock_qty: 999 }).eq('id', newProductId));
```

Permintaan ini **harus ditolak** dengan error izin (karena client tidak punya hak UPDATE kolom `stock_qty`). Tidak adanya error berarti harus dicek ulang, jangan lanjut.

**F. Pengujian akun lain:** Buat user uji terpisah tanpa ownership bisnis, lalu login dengan akun itu melalui app; query `products` seharusnya mengembalikan array kosong. User yang logout tidak boleh bisa membaca produk.

## Aturan bisnis dan batas tahap ini

- Hanya akun **Owner** yang ditambahkan pada langkah 2 dapat membaca produk, mengedit atribut master produk, dan memanggil fungsi stok.
- `products.stock_qty` tidak bisa diubah langsung oleh browser; semua perubahan melalui `flocktow_change_stock`.
- `stock_movements` bisa dibaca Owner, tidak bisa diedit/hapus lewat client.
- Perubahan stok dan mutasinya terjadi **dalam satu transaksi database**; PostgreSQL mengunci row stok saat memperbarui.
- Penghapusan produk dibuat sebagai **nonaktifkan** (`is_active=false`) agar jejak mutasi tidak rusak.
- Jenis mutasi `sale` dan `sale_cancel` sudah dicadangkan, tetapi **belum ada RPC penjualan**; jangan memakai fungsi penyesuaian sebagai implementasi penjualan.
- Belum ada role Admin/Host dan belum ada sinkronisasi dashboard demo. Skema dan policy ini baru Owner-only; di sprint selanjutnya bisa menambah `business_members`.
- Aplikasi HTML saat ini tetap menggunakan `localStorage` untuk semua modul sampai fungsi UI dihubungkan dengan data Supabase. Jadi tes di Console tidak otomatis mengubah tabel UI yang sudah ada.

## Korespondensi fields frontend lama → Supabase

| Data di HTML lama | Data pada Supabase |
|---|---|
| `id` string dummy | `id` UUID |
| `stock` | `stock_qty` |
| `minimum` | `min_stock` |
| `cost` | `cost_price` |
| `price` | `selling_price` |
| `active` | `is_active` |
| `movements` | tabel `stock_movements` |

Sebelum mengganti sumber data UI, buat adapter pemetaan kolom dan hapus operasi yang langsung mengubah `db.products` pada modul stok.
