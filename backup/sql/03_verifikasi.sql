-- FLOCKTOW / 03_verifikasi.sql
-- Jalankan di SQL Editor untuk mengecek tabel, policy, dan kepemilikan.
-- CATATAN: SQL Editor memakai akses administratif; ini bukan pengujian RLS
-- dengan peran 'authenticated'. Uji RLS juga dari browser setelah login.

select id, name, owner_id, created_at from public.businesses;

select schemaname, tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('businesses', 'products', 'stock_movements')
order by tablename, policyname;

select relname as table_name, relrowsecurity as rls_enabled
from pg_class
where relnamespace = 'public'::regnamespace
  and relname in ('businesses', 'products', 'stock_movements')
order by table_name;

select product_id, qty_delta, before_qty, after_qty, note, created_at
from public.stock_movements
order by created_at desc
limit 10;
