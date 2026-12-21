-- Run against the disposable local database only. No dependency on seed.sql.
begin;
set local search_path = public, extensions;
do $$
begin
  if to_regprocedure('extensions.plan(integer)') is null then
    create extension if not exists pgtap with schema extensions;
  end if;
end $$;
select plan(32);

insert into auth.users(id) values
  ('40000000-0000-4000-8000-000000000001'), ('40000000-0000-4000-8000-000000000002');
insert into businesses(id,name,owner_id) values
  ('50000000-0000-4000-8000-000000000001','Uji A','40000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000002','Uji B','40000000-0000-4000-8000-000000000002');

set local role anon;
select throws_ok('select * from businesses', '42501', null, 'Anon tidak dapat membaca bisnis');
select throws_ok('select * from products', '42501', null, 'Anon tidak dapat membaca produk');
select throws_ok('select * from stock_movements', '42501', null, 'Anon tidak dapat membaca mutasi');
select throws_ok($$select flocktow_create_product('50000000-0000-4000-8000-000000000001','S','X')$$,
  '42501',null,'Anon tidak dapat membuat produk');
select throws_ok($$select flocktow_change_stock(gen_random_uuid(),1,'Masuk')$$,
  '42501',null,'Anon tidak dapat mengubah stok');

set local role authenticated;
set local request.jwt.claims = '{"sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is((select count(*) from businesses),1::bigint,'Hanya satu bisnis terlihat oleh A');
select throws_ok($$select flocktow_create_product('50000000-0000-4000-8000-000000000002','X','X')$$,
  '42501',null,'A tidak bisa membuat produk di B');
select lives_ok($$select flocktow_create_product('50000000-0000-4000-8000-000000000001',
  'A-01','Produk A','001',p_initial_stock=>8)$$,'Pembuatan dengan stok awal');
select is((select count(*) from stock_movements where movement_type='opening' and qty_delta=8
  and before_qty=0 and after_qty=8 and actor_id=auth.uid()),1::bigint,'Tepat satu mutasi pembukaan');
select throws_ok($$select flocktow_create_product('50000000-0000-4000-8000-000000000001','A-01','X')$$,
  '23505',null,'SKU unik per bisnis');
select throws_ok($$select flocktow_create_product('50000000-0000-4000-8000-000000000001','A-02','X','001')$$,
  '23505',null,'Barcode unik per bisnis');
select throws_ok('update products set stock_qty=99','42501',null,'Stok tidak dapat diedit langsung');
select throws_ok('update products set business_id=gen_random_uuid()','42501',null,'Pemilik produk tidak dapat dipindahkan');
select throws_ok('delete from stock_movements','42501',null,'Buku mutasi tidak dapat dihapus');
select is(flocktow_change_stock((select id from products),-3,'Audit','adjustment','TEST-01'),5,'Saldo setelah pengurangan');
select is((select count(*) from stock_movements where movement_type='adjustment' and qty_delta=-3
  and before_qty=8 and after_qty=5 and reference='TEST-01' and actor_id=auth.uid()),1::bigint,'Tepat satu mutasi penyesuaian');
select throws_ok($$select flocktow_change_stock((select id from products),-6,'Kurang')$$,
  'P0001',null,'Saldo negatif ditolak');
select is((select stock_qty from products),5,'Kegagalan tidak mengubah saldo');
select is((select count(*) from stock_movements),2::bigint,'Kegagalan tidak menulis mutasi');
select set_config('test.product', (select id::text from products),true);

set local request.jwt.claims = '{"sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*) from products),0::bigint,'B tidak melihat produk A');
select is((select count(*) from stock_movements),0::bigint,'B tidak melihat mutasi A');
select is_empty($$update products set name='Ganti' where id=current_setting('test.product')::uuid returning id$$,
  'B tidak dapat mengedit master A');
select throws_ok($$select flocktow_change_stock(current_setting('test.product')::uuid,1,'Masuk','stock_in')$$,
  '42501',null,'B tidak dapat memanggil RPC untuk produk A');
select lives_ok($$select flocktow_create_product('50000000-0000-4000-8000-000000000002',
  'A-01','Produk B','001')$$,'SKU dan barcode yang sama boleh dipakai bisnis lain');
select is((select count(*) from stock_movements),0::bigint,'Stok awal nol tanpa mutasi kosong');
select throws_ok($$select flocktow_change_stock((select id from products),0,'Nol')$$,
  'P0001',null,'Delta nol ditolak');
select throws_ok($$select flocktow_change_stock((select id from products),1,'  ')$$,
  'P0001',null,'Alasan kosong ditolak');
select throws_ok($$select flocktow_change_stock((select id from products),1,'Jual','sale')$$,
  'P0001',null,'RPC persediaan tidak mencatat penjualan');
select throws_ok($$select flocktow_change_stock((select id from products),-1,'Masuk','stock_in')$$,
  'P0001',null,'Stok masuk negatif ditolak');
update products set is_active=false;
select throws_ok($$select flocktow_change_stock((select id from products),1,'Masuk','stock_in')$$,
  '42501',null,'Produk nonaktif tidak menerima penyesuaian');
select throws_ok('insert into stock_movements default values','42501',null,'Insert langsung ke buku mutasi ditolak');
select is((select count(*) from stock_movements),0::bigint,'Tidak ada mutasi dari edit master atau input gagal');

reset role;
select * from finish();
rollback;
