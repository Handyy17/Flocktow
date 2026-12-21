-- FLOCKTOW / 01_schema_rls.sql
-- Tahap 1: Database Produk + Stok dan RLS, akses Owner saja.
-- Jalankan di Supabase > SQL Editor > New query > Run.
-- Aman untuk project BARU / belum mempunyai tabel dengan nama yang sama.
-- Jangan jalankan pada database berisi data produksi tanpa backup dan review.
-- Script tidak menghapus tabel/data yang sudah ada.

begin;

-- 1. Satu bisnis milik satu owner untuk fase awal. Akun harus sudah ada di Auth > Users.
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  owner_id uuid not null unique references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

-- 2. Master produk (stok tersedia disimpan pada stock_qty).
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  barcode text,
  sku text not null check (length(btrim(sku)) > 0),
  name text not null check (length(btrim(name)) > 0),
  variant text not null default '',
  size text not null default '',
  color text not null default '',
  category text not null default 'Lainnya',
  location text not null default 'Gudang',
  stock_qty integer not null default 0 check (stock_qty >= 0),
  min_stock integer not null default 5 check (min_stock >= 0),
  cost_price numeric(16,2) not null default 0 check (cost_price >= 0),
  selling_price numeric(16,2) not null default 0 check (selling_price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_unique_sku_per_business unique (business_id, sku)
);

-- Barcode boleh NULL, tetapi jika ada harus unik di dalam satu bisnis.
create unique index if not exists products_unique_barcode_per_business
  on public.products (business_id, barcode)
  where barcode is not null and barcode <> '';
create index if not exists products_business_id_idx
  on public.products (business_id);
create index if not exists products_business_status_idx
  on public.products (business_id, is_active);

-- 3. Buku riwayat stok: tidak dapat diedit/hapus lewat frontend.
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  actor_id uuid not null references auth.users(id) on delete restrict,
  movement_type text not null check (
    movement_type in ('opening', 'stock_in', 'adjustment', 'sale', 'sale_cancel')
  ),
  qty_delta integer not null check (qty_delta <> 0),
  before_qty integer not null check (before_qty >= 0),
  after_qty integer not null check (after_qty >= 0),
  reference text,
  note text not null check (length(btrim(note)) > 0),
  created_at timestamptz not null default now(),
  constraint stock_movement_balance_check check (after_qty = before_qty + qty_delta)
);
create index if not exists stock_movements_product_created_idx
  on public.stock_movements (product_id, created_at desc);
create index if not exists stock_movements_business_created_idx
  on public.stock_movements (business_id, created_at desc);

-- 4. Updated_at otomatis: frontend tidak diberi hak mengubahnya.
create or replace function public.flocktow_set_product_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $body$
begin
  new.updated_at := now();
  return new;
end;
$body$;

drop trigger if exists flocktow_products_touch_updated_at on public.products;
create trigger flocktow_products_touch_updated_at
  before update on public.products
  for each row execute function public.flocktow_set_product_updated_at();

-- 5. Enable RLS pada setiap tabel yang diekspos lewat API.
alter table public.businesses enable row level security;
alter table public.products enable row level security;
alter table public.stock_movements enable row level security;

-- Privilege: anon tidak dapat mengakses tabel ini sama sekali.
revoke all on table public.businesses from public, anon, authenticated;
revoke all on table public.products from public, anon, authenticated;
revoke all on table public.stock_movements from public, anon, authenticated;

grant usage on schema public to authenticated;
grant select on table public.businesses to authenticated;
grant select on table public.products to authenticated;
grant select on table public.stock_movements to authenticated;

-- Pemilik boleh mengedit data produk saja, BUKAN stock_qty / business_id / id.
-- Stok masuk/penyesuaian dilakukan melalui RPC di bawah.
grant update (
  barcode, sku, name, variant, size, color, category,
  location, min_stock, cost_price, selling_price, is_active
) on table public.products to authenticated;

-- Policy hanya SELECT bisnis milik user yang login.
drop policy if exists flocktow_owner_read_business on public.businesses;
create policy flocktow_owner_read_business
  on public.businesses for select to authenticated
  using (owner_id = (select auth.uid()));

-- Policy untuk membaca dan memperbarui kolom master produk.
drop policy if exists flocktow_owner_read_products on public.products;
create policy flocktow_owner_read_products
  on public.products for select to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = (select auth.uid())
    )
  );

drop policy if exists flocktow_owner_edit_product_master on public.products;
create policy flocktow_owner_edit_product_master
  on public.products for update to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = (select auth.uid())
    )
  );

-- Hanya baca riwayat stok. Insert/update/delete diblokir bagi client.
drop policy if exists flocktow_owner_read_movements on public.stock_movements;
create policy flocktow_owner_read_movements
  on public.stock_movements for select to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = (select auth.uid())
    )
  );

-- 6. RPC: buat produk dengan stok awal dan mutasi awal sekaligus.
-- SECURITY DEFINER diperlukan karena client TIDAK punya INSERT ke tabel.
-- auth.uid() wajib diperiksa di dalam fungsi.
create or replace function public.flocktow_create_product(
  p_business_id uuid,
  p_sku text,
  p_name text,
  p_barcode text default null,
  p_variant text default '',
  p_size text default '',
  p_color text default '',
  p_category text default 'Lainnya',
  p_location text default 'Gudang',
  p_initial_stock integer default 0,
  p_min_stock integer default 5,
  p_cost_price numeric default 0,
  p_selling_price numeric default 0
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_user uuid := auth.uid();
  v_product_id uuid;
begin
  if v_user is null then
    raise exception 'Harus login terlebih dahulu' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.businesses b
    where b.id = p_business_id and b.owner_id = v_user
  ) then
    raise exception 'Bisnis tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;
  if nullif(btrim(p_sku), '') is null or nullif(btrim(p_name), '') is null then
    raise exception 'SKU dan nama produk wajib diisi';
  end if;
  if p_initial_stock is null or p_initial_stock < 0 or
     p_min_stock is null or p_min_stock < 0 or
     p_cost_price is null or p_cost_price < 0 or
     p_selling_price is null or p_selling_price < 0 then
    raise exception 'Stok, minimal stok, HPP, dan harga jual harus non-negatif';
  end if;

  insert into public.products (
    business_id, sku, barcode, name, variant, size, color, category,
    location, stock_qty, min_stock, cost_price, selling_price
  ) values (
    p_business_id, btrim(p_sku), nullif(btrim(p_barcode), ''), btrim(p_name),
    coalesce(p_variant, ''), coalesce(p_size, ''), coalesce(p_color, ''),
    coalesce(nullif(btrim(p_category), ''), 'Lainnya'),
    coalesce(nullif(btrim(p_location), ''), 'Gudang'),
    p_initial_stock, p_min_stock, p_cost_price, p_selling_price
  ) returning id into v_product_id;

  if p_initial_stock > 0 then
    insert into public.stock_movements (
      business_id, product_id, actor_id, movement_type,
      qty_delta, before_qty, after_qty, reference, note
    ) values (
      p_business_id, v_product_id, v_user, 'opening',
      p_initial_stock, 0, p_initial_stock, 'OPENING', 'Stok awal produk'
    );
  end if;

  return v_product_id;
end;
$body$;

-- 7. RPC: stok masuk/penyesuaian dijalankan atomik dalam satu transaksi.
-- SELECT ... FOR UPDATE mencegah perubahan konkuren kehilangan update.
create or replace function public.flocktow_change_stock(
  p_product_id uuid,
  p_delta integer,
  p_reason text,
  p_kind text default 'adjustment',
  p_reference text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_user uuid := auth.uid();
  v_business_id uuid;
  v_before integer;
  v_after integer;
begin
  if v_user is null then
    raise exception 'Harus login terlebih dahulu' using errcode = '42501';
  end if;
  if p_delta is null or p_delta = 0 then
    raise exception 'Perubahan stok harus berupa bilangan bulat bukan nol';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'Alasan mutasi stok wajib diisi';
  end if;
  if coalesce(p_kind, '') not in ('stock_in', 'adjustment') then
    raise exception 'Jenis mutasi hanya stock_in atau adjustment pada tahap ini';
  end if;
  if p_kind = 'stock_in' and p_delta < 0 then
    raise exception 'Stok masuk harus bernilai positif';
  end if;

  select p.business_id, p.stock_qty
    into v_business_id, v_before
    from public.products p
    join public.businesses b on b.id = p.business_id
   where p.id = p_product_id and b.owner_id = v_user
     and p.is_active = true
     for update of p;

  if not found then
    raise exception 'Produk tidak ditemukan, nonaktif, atau akses ditolak' using errcode = '42501';
  end if;

  v_after := v_before + p_delta;
  if v_after < 0 then
    raise exception 'Stok tidak cukup. Stok saat ini: %', v_before;
  end if;

  update public.products
     set stock_qty = v_after
   where id = p_product_id;

  insert into public.stock_movements (
    business_id, product_id, actor_id, movement_type,
    qty_delta, before_qty, after_qty, reference, note
  ) values (
    v_business_id, p_product_id, v_user, p_kind,
    p_delta, v_before, v_after,
    nullif(btrim(p_reference), ''), btrim(p_reason)
  );

  return v_after;
end;
$body$;

-- Fungsi SECURITY DEFINER jangan bisa dieksekusi oleh anon atau PUBLIC.
revoke all on function public.flocktow_set_product_updated_at() from public, anon, authenticated;
revoke all on function public.flocktow_create_product(
  uuid, text, text, text, text, text, text, text, text, integer, integer, numeric, numeric
) from public, anon, authenticated;
revoke all on function public.flocktow_change_stock(uuid, integer, text, text, text)
  from public, anon, authenticated;

grant execute on function public.flocktow_create_product(
  uuid, text, text, text, text, text, text, text, text, integer, integer, numeric, numeric
) to authenticated;
grant execute on function public.flocktow_change_stock(uuid, integer, text, text, text)
  to authenticated;

commit;

-- Selanjutnya jalankan 02_bootstrap_owner.sql setelah mengganti UUID Owner.
