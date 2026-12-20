-- FLOCKTOW / 02_bootstrap_owner.sql
-- JALANKAN SESUDAH 01_schema_rls.sql BERHASIL.
-- Cari UUID akun Owner: Supabase > Authentication > Users > kolom User UID.
-- Ganti teks GANTI_DENGAN_UUID_OWNER dengan UUID Owner valid (jangan email).
-- Contoh format UUID: 11111111-2222-3333-4444-555555555555
-- Perintah ini mengaitkan bisnis Flocktow ke user Owner pertama.

insert into public.businesses (name, owner_id)
values ('Flocktow', '5f74ada4-921f-4bb2-8388-979511b27083'::uuid)
on conflict (owner_id) do update set name = excluded.name
returning id as business_id, name as business_name, owner_id;

-- SIMPAN business_id pada hasil query: nanti digunakan saat tes produk.
