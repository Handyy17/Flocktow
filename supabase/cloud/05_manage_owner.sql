-- KHUSUS ADMIN PROYEK. Jalankan setelah migrasi Multi-Owner dan audit.
-- Edit salinan ini hanya di SQL Editor proyek yang benar.
-- Tambahkan akun melalui Supabase → Authentication → Users → Add user
-- atau gunakan akun yang sudah tersedia. Pastikan emailnya terkonfirmasi.
-- Salin dua UID dari Users. Jangan menyimpan identitas asli di Git.
-- 'tambah' memberi akses penuh ke data bisnis. Ganti dengan 'cabut' untuk
-- mencabut akses tambahan tanpa menghapus akun, stok atau riwayat.
select flocktow_private.set_owner_access(
  p_primary_uid => '00000000-0000-0000-0000-000000000000', -- UID Owner utama yang sudah melihat stok
  p_member_uid  => '00000000-0000-0000-0000-000000000000', -- UID akun tambahan
  p_action      => 'tambah'
) as status_owner;
