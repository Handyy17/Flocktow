-- Local fixtures only. Never include this file in a deployment migration.
begin;
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token,
  recovery_token, email_change, email_change_token_new
)
select '00000000-0000-0000-0000-000000000000'::uuid, uid::uuid, 'authenticated', 'authenticated',
  email, extensions.crypt('flocktow-local-2', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
from (values
  ('10000000-0000-4000-8000-000000000001', 'owner@example.invalid'),
  ('10000000-0000-4000-8000-000000000002', 'other@example.invalid'),
  ('10000000-0000-4000-8000-000000000003', 'empty@example.invalid'),
  ('10000000-0000-4000-8000-000000000004', 'sales@example.invalid'),
  ('10000000-0000-4000-8000-000000000005', 'import@example.invalid'),
  ('10000000-0000-4000-8000-000000000006', 'sales-import@example.invalid'),
  ('10000000-0000-4000-8000-000000000007', 'sales-member@example.invalid')
) as fixtures(uid, email);

insert into auth.identities (user_id, provider_id, identity_data, provider, created_at, updated_at)
select id, id::text, jsonb_build_object('sub',id::text,'email',email,'email_verified',true),
  'email', now(), now()
from auth.users where id in (
  '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000006',
  '10000000-0000-4000-8000-000000000007'
);
insert into public.businesses (id, name, owner_id) values
  ('20000000-0000-4000-8000-000000000001', 'Flocktow Uji A', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002', 'Flocktow Uji B', '10000000-0000-4000-8000-000000000002'),
  ('20000000-0000-4000-8000-000000000004', 'Flocktow Uji Penjualan', '10000000-0000-4000-8000-000000000004'),
  ('20000000-0000-4000-8000-000000000005', 'Flocktow Uji Impor', '10000000-0000-4000-8000-000000000005'),
  ('20000000-0000-4000-8000-000000000006', 'Flocktow Uji November', '10000000-0000-4000-8000-000000000006');

select flocktow_private.set_owner_access('10000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000007', 'tambah');

insert into public.import_settings(business_id) values ('20000000-0000-4000-8000-000000000005');
insert into public.marketplace_stores(id,business_id,platform,name) values
  ('80000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000005','Shopee','Shopee Uji'),
  ('80000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000005','TikTok','TikTok Uji');

insert into public.products (business_id, id, sku, barcode, name, variant, size, color,
  category, location, stock_qty, min_stock, cost_price, selling_price)
select '20000000-0000-4000-8000-000000000001'::uuid, pid::uuid, sku, barcode, name, size || ' / Hitam',
  size, 'Hitam', category, location, qty, 5, cost, price
from (values
  ('30000000-0000-4000-8000-000000000001','FLK-0001','001234','Basic Tee','M','T-Shirt','Gudang A',12,32000,53000),
  ('30000000-0000-4000-8000-000000000002','FLK-0002','001235','Basic Tee','L','T-Shirt','Etalase',3,32000,53000),
  ('30000000-0000-4000-8000-000000000003','FLK-0003',null,'Hoodie','XL','Outerwear','Gudang A',0,58000,110000)
) as fixtures(pid,sku,barcode,name,size,category,location,qty,cost,price);

insert into public.stock_movements (business_id, actor_id, product_id, created_at, movement_type,
  qty_delta, before_qty, after_qty, reference, note)
select '20000000-0000-4000-8000-000000000001'::uuid, '10000000-0000-4000-8000-000000000001'::uuid,
  pid::uuid, dt::timestamptz, kind, delta, before_qty, before_qty + delta, ref, note
from (values
  ('30000000-0000-4000-8000-000000000001','2026-12-18 09:00+07','opening',10,0,'OPENING','Stok awal produk'),
  ('30000000-0000-4000-8000-000000000002','2026-12-18 09:15+07','opening',3,0,'OPENING','Stok awal produk'),
  ('30000000-0000-4000-8000-000000000001','2026-12-19 10:00+07','stock_in',2,10,'IN-001','Stok masuk dari pemasok')
) as fixtures(pid,dt,kind,delta,before_qty,ref,note);

-- Independent visual fixture. Create its products and sales through the real
-- RPCs so the opening balances, snapshots and ledger agree with each other.
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}';
do $$
declare
  business uuid := '20000000-0000-4000-8000-000000000004';
  first_id uuid;
  second_id uuid;
begin
  first_id := public.flocktow_create_product(business,'FLK-0001','Basic Tee','001234','M / Hitam',
    p_initial_stock=>12, p_cost_price=>32000, p_selling_price=>53000);
  second_id := public.flocktow_create_product(business,'FLK-0002','Basic Tee','001235','L / Hitam',
    p_initial_stock=>3, p_cost_price=>32000, p_selling_price=>53000);
  perform public.flocktow_create_product(business,'FLK-0003','Hoodie',p_variant=>'XL / Hitam',
    p_cost_price=>58000, p_selling_price=>110000);
  perform public.flocktow_create_sale(business,'11111111-1111-4111-8111-111111111111',
    jsonb_build_object('date','2026-12-19','customer','Toko Uji','platform','Shopee','state','Selesai',
      'discount',0,'fee',2000,'shipStatus','Dikirim','payStatus','Lunas','method','QRIS','notes','',
      'items',jsonb_build_array(jsonb_build_object('productId',first_id,'qty',1,'price',34000,'expectedCost',32000))));
  perform public.flocktow_create_sale(business,'22222222-2222-4222-8222-222222222222',
    jsonb_build_object('date','2026-12-19','customer','Pelanggan Uji','platform','TikTok','state','Selesai',
      'discount',1000,'fee',9000,'shipStatus','Belum Dikirim','payStatus','Belum Lunas','method','Transfer Bank','notes','Pesanan uji',
      'items',jsonb_build_array(jsonb_build_object('productId',first_id,'qty',2,'price',35000,'expectedCost',32000),
        jsonb_build_object('productId',second_id,'qty',1,'price',36000,'expectedCost',32000))));
end $$;
reset role;
commit;
