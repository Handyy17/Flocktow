-- Standalone synthetic baskets. Run only on a disposable local cluster.
begin;
set local search_path = public, extensions;
do $$ begin
  if to_regprocedure('extensions.plan(integer)') is null then
    create extension if not exists pgtap with schema extensions;
  end if;
end $$;
select plan(56);

insert into auth.users(id) values
 ('40000000-0000-4000-8000-000000000001'), ('40000000-0000-4000-8000-000000000002');
insert into businesses(id,name,owner_id) values
 ('50000000-0000-4000-8000-000000000001','Uji A','40000000-0000-4000-8000-000000000001'),
 ('50000000-0000-4000-8000-000000000002','Uji B','40000000-0000-4000-8000-000000000002');
insert into products(id,business_id,name,sku,stock_qty,cost_price) values
 ('60000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','Satu','A1',10,10),
 ('60000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000001','Dua','A2',3,10),
 ('60000000-0000-4000-8000-000000000003','50000000-0000-4000-8000-000000000002','Lain','B1',5,10);
create function pg_temp.biz() returns uuid language sql as $$select '50000000-0000-4000-8000-000000000001'::uuid$$;
create function pg_temp.line(n integer, qty integer) returns jsonb language sql as $$
  select jsonb_build_object('productId','60000000-0000-4000-8000-00000000000'||n,'qty',qty,'price',30.50,'expectedCost',10);
$$;
create function pg_temp.basket(variadic items jsonb[]) returns jsonb language sql as $$
  select jsonb_build_object('date','2026-12-19','customer','Uji','platform','Shopee','state','Selesai',
    'shipStatus','Belum Dikirim','payStatus','Belum Lunas','method','QRIS','discount',1,'fee',2,'notes','','items',items);
$$;
create function pg_temp.original() returns jsonb language sql as $$
  select pg_temp.basket(pg_temp.line(1,2),pg_temp.line(1,1),pg_temp.line(2,1));
$$;
create function pg_temp.saved() returns uuid language sql as $$select current_setting('test.saved')::uuid$$;
create function pg_temp.edited(units integer) returns jsonb language sql as $$
  select pg_temp.basket(pg_temp.line(1,units) || jsonb_build_object('lineId',current_setting('test.line')));
$$;

set local role anon;
select throws_ok('select * from sales_orders','42501',null,'Anon tidak membaca pesanan');
select throws_ok('select * from sales_order_items','42501',null,'Anon tidak membaca rincian');
select throws_ok('select flocktow_create_sale(null,null,null)','42501',null,'Anon tidak memanggil RPC');
set local role authenticated;
set local request.jwt.claims = '{"sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok('insert into sales_orders default values','42501',null,'Insert langsung ditolak');
select throws_ok('update sales_orders set state=''Batal''','42501',null,'Update langsung ditolak');
select throws_ok('delete from sales_orders','42501',null,'Hapus pesanan ditolak');
select throws_ok('update sales_order_items set unit_cost=0','42501',null,'HPP tidak dapat diedit langsung');
select throws_ok('delete from sales_order_items','42501',null,'Rincian tidak dapat dihapus langsung');
select throws_ok('select flocktow_private.sale_stock(null,null,null)','42501',null,'Fungsi stok internal tidak terbuka');
select throws_ok($$select flocktow_create_sale(pg_temp.biz(),gen_random_uuid(),pg_temp.original()||'{"source":"marketplace"}')$$,
 'P0001',null,'RPC manual menolak sumber marketplace');
select throws_ok($$select flocktow_create_sale(pg_temp.biz(),gen_random_uuid(),pg_temp.original()||'{"source":"flocktow_csv"}')$$,
 'P0001',null,'CSV memakai jalur terpisah');
select throws_ok($$select flocktow_create_sale(pg_temp.biz(),gen_random_uuid(),pg_temp.basket(pg_temp.line(3,1)))$$,
 '42501',null,'Produk dari bisnis lain ditolak');
select throws_ok($$select flocktow_create_sale(pg_temp.biz(),gen_random_uuid(),pg_temp.basket(pg_temp.line(1,0)))$$,
 'P0001',null,'Jumlah nol ditolak');
select throws_ok($$select flocktow_create_sale(pg_temp.biz(),gen_random_uuid(),pg_temp.original()||'{"discount":999}')$$,
 'P0001',null,'Diskon tidak melampaui subtotal');
select throws_ok($$select flocktow_create_sale(pg_temp.biz(),gen_random_uuid(),pg_temp.basket(pg_temp.line(1,2)||'{"price":50000000000000}'))$$,
 '22003',null,'Subtotal di luar batas presisi aplikasi ditolak');
select throws_ok($$select flocktow_create_sale(pg_temp.biz(),gen_random_uuid(),pg_temp.basket(pg_temp.line(1,1)||'{"expectedCost":1}'))$$,
 'P0001',null,'HPP yang berbeda dari master ditolak sesudah pengecekan stok');
select throws_ok($$select flocktow_create_sale(pg_temp.biz(),gen_random_uuid(),pg_temp.basket(pg_temp.line(1,1),pg_temp.line(2,4)))$$,
 'P0001',null,'Kekurangan stok pada produk kedua membatalkan transaksi');
select is((select stock_qty from products where sku='A1'),10,'Saldo produk pertama pulih');
select is_empty('select * from sales_orders','Tidak ada pesanan parsial');
select is_empty('select * from sales_order_items','Tidak ada baris parsial');
select is_empty('select * from stock_movements','Tidak ada mutasi parsial');

select set_config('test.request','71000000-0000-4000-8000-000000000001',true);
select set_config('test.saved',flocktow_create_sale(pg_temp.biz(),current_setting('test.request')::uuid,pg_temp.original())::text,true);
select set_config('test.line',(select id::text from sales_order_items where position=1),true);
select is(flocktow_create_sale(pg_temp.biz(),current_setting('test.request')::uuid,pg_temp.original()),pg_temp.saved(),'Retry menghasilkan ID sama');
select throws_ok($$select flocktow_create_sale(pg_temp.biz(),'71000000-0000-4000-8000-000000000002',pg_temp.original())$$,
 '23505','Identitas pesanan sudah digunakan oleh permintaan lain.','Awalan nomor sama dengan UUID berbeda bukan retry');
select is((select count(*) from sales_orders),1::bigint,'Benturan nomor tidak menambah pesanan');
select throws_ok($$select flocktow_create_sale(pg_temp.biz(),current_setting('test.request')::uuid,pg_temp.original()||'{"fee":1}')$$,
 'P0001',null,'Request lama dengan isi lain ditolak');
select is((select count(*) from stock_movements where movement_type='sale' and actor_id=auth.uid()),2::bigint,'Satu mutasi per SKU');
select is((select stock_qty from products where sku='A1'),7,'Dua baris satu SKU digabung');
select is((select count(*) from sales_order_items),3::bigint,'Ketiga baris tetap tersimpan');
select throws_ok('select flocktow_update_sale(pg_temp.biz(),pg_temp.saved(),1,pg_temp.edited(11))','P0001',null,'Edit berlebih ditolak');
select throws_ok($$select flocktow_update_sale(pg_temp.biz(),pg_temp.saved(),1,
  jsonb_set(pg_temp.edited(4),'{items,0,expectedCost}','1'))$$,'P0001',null,'Edit tidak dapat menimpa HPP lama');
select throws_ok($$select flocktow_update_sale(pg_temp.biz(),pg_temp.saved(),1,
  pg_temp.basket(pg_temp.edited(1)#>'{items,0}',pg_temp.edited(2)#>'{items,0}'))$$,'P0001',null,'ID baris tidak boleh dipakai dua kali');
select is((select version from sales_orders),1,'Versi tidak berubah saat gagal');
select is((select count(*) from stock_movements),2::bigint,'Semua perubahan stok dari edit gagal dibatalkan');
update products set cost_price=20, name='Baru' where sku='A1';
select lives_ok('select flocktow_update_sale(pg_temp.biz(),pg_temp.saved(),1,pg_temp.edited(4))','Edit qty dan hapus item lain');
select is((select unit_cost from sales_order_items where name='Satu'),10::numeric,'Nama dan HPP saat transaksi dipertahankan');
select is((select stock_qty from products where sku='A1'),6,'Edit memotong selisih satu');
select is((select stock_qty from products where sku='A2'),3,'Item dilepas dan stok dipulihkan');
select throws_ok('select flocktow_cancel_sale(pg_temp.biz(),pg_temp.saved(),1)','P0001',null,'Versi lama ditolak');
select lives_ok($$select flocktow_update_sale(pg_temp.biz(),pg_temp.saved(),2,pg_temp.edited(4)||'{"state":"Draft"}')$$,'Kembali ke draft');
select is((select stock_qty from products where sku='A1'),10,'Draft tidak mencadangkan stok');
select lives_ok('select flocktow_update_sale(pg_temp.biz(),pg_temp.saved(),3,pg_temp.edited(2))','Selesaikan draft');
update products set is_active=false where sku='A1';
select throws_ok('select flocktow_update_sale(pg_temp.biz(),pg_temp.saved(),4,pg_temp.edited(3))',
 '42501',null,'Produk nonaktif tidak boleh dijual lagi lewat edit');
select lives_ok('select flocktow_cancel_sale(pg_temp.biz(),pg_temp.saved(),4)','Batal mengembalikan stok produk nonaktif');
select lives_ok('select flocktow_cancel_sale(pg_temp.biz(),pg_temp.saved(),4)','Retry pembatalan aman');
select is((select stock_qty from products where sku='A1'),10,'Pembatalan mengembalikan tepat sekali');
select is((select count(*) from stock_movements where note='Pembatalan penjualan'),1::bigint,'Satu mutasi pembatalan');
select throws_ok('select flocktow_update_sale(pg_temp.biz(),pg_temp.saved(),5,pg_temp.edited(1))','P0001',null,'Batal bersifat final');

-- Source fences only: these test rows do not run an importer.
reset role;
insert into sales_orders (id,business_id,created_by,source,order_number,order_date,customer,platform,state,
  ship_status,pay_status,method,discount,fee,notes,item_count)
select id::uuid,pg_temp.biz(),'40000000-0000-4000-8000-000000000001',source,number,'2026-12-18','Uji','Shopee',
  'Selesai','Dikirim','Lunas','QRIS',0,0,'',1
from (values ('70000000-0000-4000-8000-000000000001','marketplace','00012345678901234567890'),
             ('70000000-0000-4000-8000-000000000002','flocktow_csv','CSV-01')) as fixtures(id,source,number);
insert into sales_order_items (business_id,order_id,product_id,position,sku,name,variant,qty,unit_price,unit_cost)
select business_id,id,'60000000-0000-4000-8000-000000000002',1,'A2','Dua','',1,30,10
from sales_orders where business_id=pg_temp.biz() and source <> 'manual';
set local role authenticated;
select throws_ok($$select flocktow_cancel_sale(pg_temp.biz(),'70000000-0000-4000-8000-000000000001',1)$$,
 '42501',null,'Pembatalan manual menolak riwayat marketplace');
select throws_ok($$select flocktow_update_sale(pg_temp.biz(),'70000000-0000-4000-8000-000000000001',1,pg_temp.original())$$,
 '42501',null,'Edit manual menolak riwayat marketplace');
select throws_ok($$select flocktow_cancel_sale(pg_temp.biz(),'70000000-0000-4000-8000-000000000002',1)$$,
 '42501',null,'Pembatalan manual menolak CSV Flocktow');
select throws_ok($$select flocktow_update_sale(pg_temp.biz(),'70000000-0000-4000-8000-000000000002',1,pg_temp.original())$$,
 '42501',null,'Edit manual menolak CSV Flocktow');
select is((select stock_qty from products where sku='A2'),3,'Stok tetap saat RPC manual menerima ID impor');

set local request.jwt.claims = '{"sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is_empty('select * from sales_orders','B tidak melihat pesanan A');
select is_empty('select * from sales_order_items','B tidak melihat rincian A');
select throws_ok('select flocktow_create_sale(pg_temp.biz(),gen_random_uuid(),pg_temp.original())','42501',null,'B tidak menulis ke bisnis A');
select throws_ok($$select flocktow_cancel_sale('50000000-0000-4000-8000-000000000002',pg_temp.saved(),5)$$,
 '42501',null,'B tidak membatalkan pesanan A dari bisnis B');
reset role;
select * from finish();
rollback;
