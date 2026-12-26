-- Setelah audit 01 memastikan ketiga tabel inventaris tersedia.
-- Jalankan sebelum dan setelah upgrade; simpan hasil di luar Git.
-- Tidak mengeluarkan email, UUID, nama produk, SKU atau barcode.
begin transaction isolation level repeatable read read only;
set local statement_timeout = '30s';

with balances as (
  select product_id, sum(qty_delta::bigint) as quantity
  from public.stock_movements group by product_id
)
select jsonb_build_object(
  'audit', 'flocktow-inventory-6.0',
  'businesses', (select count(*) from public.businesses),
  'owners_missing_auth', (select count(*) from public.businesses b left join auth.users u on u.id=b.owner_id where u.id is null),
  'products', (select count(*) from public.products),
  'active_products', (select count(*) from public.products where is_active),
  'units', (select coalesce(sum(stock_qty::bigint),0) from public.products),
  'inventory_cost', (select coalesce(sum(stock_qty::numeric*cost_price),0) from public.products),
  'movements', (select count(*) from public.stock_movements),
  'movement_units', (select coalesce(sum(qty_delta::bigint),0) from public.stock_movements),
  'stock_ledger_mismatches', (select count(*) from public.products p left join balances b on b.product_id=p.id
    where p.stock_qty<>coalesce(b.quantity,0)),
  'cross_business_movements', (select count(*) from public.stock_movements m join public.products p on p.id=m.product_id
    where m.business_id<>p.business_id),
  'case_insensitive_sku_duplicates', (select count(*) from (
    select business_id,upper(sku) from public.products group by business_id,upper(sku) having count(*)>1
  ) d),
  'business_fingerprint', (select md5(coalesce(string_agg(to_jsonb(b)::text,E'\n' order by b.id),'')) from public.businesses b),
  'product_fingerprint', (select md5(coalesce(string_agg(to_jsonb(p)::text,E'\n' order by p.id),'')) from public.products p),
  'movement_fingerprint', (select md5(coalesce(string_agg(to_jsonb(m)::text,E'\n' order by m.id),'')) from public.stock_movements m)
) as inventory_audit;

rollback;
