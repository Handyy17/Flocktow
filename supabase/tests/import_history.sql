begin;
set local search_path=public,extensions;
do $$ begin
  if to_regprocedure('extensions.plan(integer)') is null then create extension if not exists pgtap with schema extensions; end if;
end $$;
select plan(93);
create function pg_temp.b() returns uuid language sql as $$select '20000000-0000-4000-8000-000000000005'::uuid$$;
create function pg_temp.sid(n int) returns uuid language sql as $$select ('71000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.rev() returns int language sql as $$select revision from import_settings where business_id=pg_temp.b()$$;
create function pg_temp.load(n int,rows jsonb,csv boolean default false) returns int language plpgsql as $$
declare rev int:=pg_temp.rev();
begin
  perform flocktow_stage_import(pg_temp.b(),pg_temp.sid(n),rev,1,1,jsonb_array_length(rows),'["uji.csv"]',rows);
  if csv then return flocktow_import_csv(pg_temp.b(),pg_temp.sid(n),rev); end if;
  return flocktow_import_sales(pg_temp.b(),pg_temp.sid(n),rev);
end $$;
create function pg_temp.preview(n int,ex boolean default false) returns jsonb language sql as $$
  select flocktow_preview_undo(pg_temp.b(),pg_temp.sid(n),ex)
$$;
create function pg_temp.undo(n int,ex boolean default false) returns boolean language sql as $$
  select flocktow_undo_import(pg_temp.b(),pg_temp.sid(n),ex,pg_temp.preview(n,ex)->>'guard')
$$;
create function pg_temp.row_of(k text,ref text default 'A') returns jsonb language sql as $$
  select payload||jsonb_build_object('ref',ref) from import_examples where payload->>'kind'=k and payload->>'ref'='261201FTD23620'
$$;
create function pg_temp.ad(amount int) returns jsonb language sql as $$
  select jsonb_build_object('kind','ad','name','Uji','amount',amount,'date','2026-12-01',
    'store','80000000-0000-4000-8000-000000000001','ref','261201FTD23620','platform','Shopee')
$$;
create function pg_temp.new_sku(sku text) returns jsonb language sql as $$
  select jsonb_set(pg_temp.row_of('order',sku),'{items,0}',pg_temp.row_of('order')#>'{items,0}'||
    jsonb_build_object('sku',sku,'sourceSku',sku,'productId',null))
$$;
set local role anon;
select throws_ok('select * from import_batches','42501',null,'Anon tidak membaca riwayat');
select throws_ok('select * from import_undos','42501',null,'Anon tidak membaca pembatalan');
select throws_ok('select pg_temp.preview(1)','42501',null,'Anon tidak meninjau dampak');
select throws_ok('select pg_temp.undo(1)','42501',null,'Anon tidak membatalkan');
select throws_ok('select flocktow_import_csv(null,null,0)','42501',null,'Anon tidak mengimpor CSV');
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000005';
select throws_ok('insert into import_undos default values','42501',null,'Status Undo tidak bisa dipalsukan');
select throws_ok('update import_changes set expected_version=1','42501',null,'Versi dan snapshot terlindungi');
select throws_ok('select pg_temp.preview(1)','P0001',null,'Sesi tidak tersedia');
select is(pg_temp.load(1,(select jsonb_agg(payload) from import_examples)||
  jsonb_build_array(pg_temp.ad(1000),pg_temp.row_of('order'))),45,'Contoh dan data lain dalam satu transaksi');
select is((select created from import_batches where sample),24::bigint,'24 pesanan contoh');
select is((select ledger from import_batches where sample),19::bigint,'19 rincian contoh');
select is((select jsonb_array_length(refs) from import_batches where sample),24,'ID unik per toko');
select ok(pg_temp.preview(1,true) ? 'guard','Pratinjau contoh tersedia');
select is(pg_temp.rev(),1,'Pratinjau tidak mengubah revisi');
select throws_ok($$select flocktow_undo_import(pg_temp.b(),pg_temp.sid(1),true,pg_temp.preview(1)->>'guard')$$,
  'P0001',null,'Dampak satu kelompok tidak dapat dipakai untuk kelompok lain');
select is(pg_temp.load(2,jsonb_build_array(pg_temp.ad(3000))),1,'Ubah biaya iklan saja');
select ok(pg_temp.preview(1) ? 'blocked','Iklan versi baru melindungi kelompok terkait');
select ok(pg_temp.undo(1,true),'Batalkan hanya contoh, meskipun ID iklan sama');
select is((select count(*) from marketplace_orders),1::bigint,'Pesanan lain dipertahankan');
select is((select count(*) from marketplace_cash),0::bigint,'Pencairan dan koreksi terhapus');
select is((select amount from marketplace_expenses),3000::numeric,'Biaya terbaru dipertahankan');
select is((select count(*) from import_changes where sample),43::bigint,'Audit tetap utuh');
select ok((select undone_at is not null from import_batches where sample),'Waktu pembatalan tersimpan');
select is(flocktow_undo_import(pg_temp.b(),pg_temp.sid(1),true,'retry'),false,'Retry tidak menggandakan efek');
select ok(pg_temp.undo(2),'Pulihkan biaya sebelumnya');
select is((select amount from marketplace_expenses),1000::numeric,'Nominal iklan pulih');
select ok(pg_temp.undo(1),'Batalkan kelompok kedua secara terpisah');
select is((select count(*) from stock_movements),0::bigint,'Tidak ada mutasi historis');

-- An order and its settlements may arrive in either order. Reverse the
-- newest changes first and compare all monetary fields after reconciliation.
select pg_temp.load(3,jsonb_build_array(pg_temp.row_of('income')));
select pg_temp.load(4,jsonb_build_array(pg_temp.row_of('order')));
select pg_temp.load(5,jsonb_build_array(pg_temp.row_of('order')||'{"discount":2000}',pg_temp.row_of('income')||'{"net":40000}'));
select pg_temp.load(6,jsonb_build_array(pg_temp.row_of('order')||'{"discount":3000}',pg_temp.row_of('income')||'{"net":39000}'));
select ok(pg_temp.preview(3) ? 'blocked','Penghasilan awal menunggu Undo atas pesanan terkait');
select throws_ok('select pg_temp.undo(4)','P0001',null,'RPC menolak urutan terbalik');
select ok(pg_temp.undo(6),'Undo pembaruan terakhir');
select is((select net_revenue from sales_orders),48000::numeric,'Diskon sebelumnya pulih');
select is((select amount from marketplace_cash),40000::numeric,'Dana sebelumnya pulih');
select ok(pg_temp.undo(5),'Undo kedua setelah versi dipulihkan');
select is((select fee from sales_orders),7750::numeric,'Biaya efektif dihitung ulang');
select is((select version from sales_orders),5,'Versi pesanan terus meningkat');
select ok(pg_temp.undo(4),'Undo pesanan dahulu');
select is((select count(*) from marketplace_reports),1::bigint,'Pencairan kembali menunggu pasangan');
select ok(pg_temp.undo(3),'Undo pencairan tertunda');
select pg_temp.load(7,jsonb_build_array(pg_temp.row_of('order')));
select pg_temp.load(8,jsonb_build_array(pg_temp.row_of('income')||'{"refund":1000}'));
select flocktow_correct_return(pg_temp.b(),'80000000-0000-4000-8000-000000000001','A',pg_temp.rev(),array[1]);
select ok(pg_temp.preview(8) ? 'error','Koreksi HPP melindungi impor yang hanya berisi laporan');
select throws_ok('select pg_temp.undo(8)','P0001',null,'Koreksi tidak ditimpa lewat RPC langsung');
select is((select returned_units from sales_order_items),1,'Koreksi manual dipertahankan');

select pg_temp.load(15,jsonb_build_array(pg_temp.row_of('order','B'),pg_temp.row_of('order','C')));
select pg_temp.load(16,jsonb_build_array(pg_temp.row_of('income','B')));
select ok(pg_temp.preview(15) ? 'blocked','Pencairan baru melindungi pesanan walau versi pesanan tetap');
savepoint changed_report;
reset role;
update marketplace_reports set event_key='Lain' where external_id='B';
set local role authenticated;
select ok(pg_temp.preview(16) ? 'error','Perubahan identitas pencairan tanpa perubahan nominal');
rollback to changed_report;
reset role;
delete from marketplace_reports where external_id='B';
set local role authenticated;
select ok(pg_temp.preview(16) ? 'error','Pencairan yang sudah dihapus memblokir Undo');
rollback to changed_report;
select ok(pg_temp.undo(16),'Undo laporan terpisah');
select is((select fee from sales_orders where external_id='B'),0::numeric,'Biaya lama pulih setelah Undo laporan');
savepoint changed;
reset role;
update sales_orders set version=version+1 where external_id='B';
set local role authenticated;
select ok(pg_temp.preview(15) ? 'error','Konflik versi walau isi identik');
rollback to changed;
reset role;
update sales_orders set customer='Disunting' where external_id='C';
set local role authenticated;
select ok(pg_temp.preview(15) ? 'error','Perubahan isi di luar payload tanpa perubahan versi');
rollback to changed;
reset role;
delete from sales_order_items where order_id=(select id from sales_orders where external_id='C');
set local role authenticated;
select throws_ok('select pg_temp.undo(15)','P0001',null,'Item hilang memblokir seluruh pembatalan');
select is((select count(*) from marketplace_orders where external_id in ('B','C')),2::bigint,'Pesanan lain di grup konflik tetap utuh');
rollback to changed;
select ok(pg_temp.undo(15),'Undo pesanan tanpa perubahan setelah konflik dibatalkan');
select is((select returned_units from sales_order_items),1,'Koreksi pesanan independen tetap ada');

select pg_temp.load(9,jsonb_build_array(pg_temp.new_sku('FREE'),pg_temp.new_sku('EDIT'),pg_temp.new_sku('USED')));
select is(pg_temp.preview(9)->>'removed','3','Tiga SKU baru belum dipakai');
create temporary table ticket as select pg_temp.preview(9)->>'guard' as guard;
update products set name='Perubahan manual' where sku='EDIT';
select flocktow_change_stock((select id from products where sku='USED'),3,'Masuk setelah impor','stock_in');
select throws_ok('select flocktow_undo_import(pg_temp.b(),pg_temp.sid(9),false,(select guard from ticket))',
  'P0001',null,'Perubahan SKU sejak pratinjau memerlukan persetujuan baru');
select is(pg_temp.preview(9)->'preserved','["EDIT","USED"]'::jsonb,'Tampilkan SKU yang akan dipertahankan');
select ok(pg_temp.undo(9),'Batalkan tanpa mengubah master yang telah dipakai');
select is((select count(*) from products where sku='FREE'),0::bigint,'Hapus hanya SKU yang belum dipakai');
select is((select name from products where sku='EDIT'),'Perubahan manual','Edit master tetap ada');
select is((select stock_qty from products where sku='USED'),3,'Stok baru tetap ada');

-- Session 17 adds a SKU. Session 18 uses it for another order; 19 replaces
-- that basket. Undo 17 must not break restoration of 18 by Undo 19.
select pg_temp.load(17,jsonb_build_array(pg_temp.new_sku('LINK')));
select pg_temp.load(18,jsonb_build_array((select payload from marketplace_orders where external_id='LINK')||'{"ref":"OTHER"}'));
select is(pg_temp.preview(17)->'preserved','["LINK"]'::jsonb,'SKU dipakai pesanan lain');
select pg_temp.load(19,jsonb_build_array(pg_temp.row_of('order','OTHER')));
select is(pg_temp.preview(17)->'preserved','["LINK"]'::jsonb,'SKU masih diperlukan untuk mengembalikan pesanan lama');
select ok(pg_temp.undo(17),'Batalkan pembuat SKU secara independen');
update products set cost_price=99999, is_active=false where sku='LINK';
select ok(pg_temp.undo(19),'Pulihkan keranjang dengan SKU lama yang dinonaktifkan');
select is((select i.unit_cost from sales_order_items i join sales_orders o on o.id=i.order_id
  where o.external_id='OTHER' and i.sku='LINK'),32000::numeric,'HPP mengikuti pesanan sebelum pembaruan');
select is((select cost_price from products where sku='LINK'),99999::numeric,'HPP katalog terbaru tidak berubah');
select ok(pg_temp.undo(18),'Pesanan lama dapat dibatalkan setelah pemulihan');

create function pg_temp.csv(ref text, qty int) returns jsonb language sql as $$
  select jsonb_build_object('kind','csv','ref',ref,'date','2026-12-19','customer','Uji','platform','Offline',
    'payStatus','Lunas','shipStatus','Dikirim','discount',0,'fee',100,'items',
    jsonb_build_array(jsonb_build_object('productId',id,'sku',sku,'qty',qty,'price',40000,'expectedCost',cost_price)))
  from public.products where sku='USED'
$$;
select throws_ok($$select pg_temp.load(10,jsonb_build_array(pg_temp.csv('001',1),pg_temp.csv('002',4)),true)$$,
  'P0001',null,'Stok tidak cukup membatalkan semua pesanan CSV');
select is((select stock_qty from products where sku='USED'),3,'Potongan pertama di-rollback');
select throws_ok($$select pg_temp.load(20,jsonb_build_array(pg_temp.csv('001',1),pg_temp.ad(500)),true)$$,
  'P0001',null,'RPC CSV menolak campuran jenis data');
select throws_ok($$select pg_temp.load(21,jsonb_build_array(jsonb_set(pg_temp.csv('001',1),'{items,0,expectedCost}','10')),true)$$,
  'P0001',null,'CSV tidak menerima HPP yang berbeda dari master');
select is((select count(*) from stock_movements where movement_type='sale'),0::bigint,'Tidak ada pemotongan dari CSV yang ditolak');
select is(pg_temp.load(11,jsonb_build_array(pg_temp.csv('001',2)),true),1,'Penjualan CSV selesai');
select is(flocktow_import_csv(pg_temp.b(),pg_temp.sid(11),pg_temp.rev()-1),1,'Retry konfirmasi CSV mengembalikan hasil sebelumnya');
select is((select stock_qty from products where sku='USED'),1,'Dua unit dipotong');
select throws_ok($$select pg_temp.load(12,jsonb_build_array(pg_temp.csv('001',1)),true)$$,'P0001',null,'Duplikat CSV ditolak');
savepoint changed_csv;
reset role;
update sales_order_items set qty=3 where sku='USED';
set local role authenticated;
select ok(pg_temp.preview(11) ? 'error','Jumlah item CSV yang berubah memblokir kompensasi');
select throws_ok('select pg_temp.undo(11)','P0001',null,'Tolak kompensasi bila kuantitas dipalsukan');
rollback to changed_csv;
select flocktow_change_stock((select id from products where sku='USED'),5,'Mutasi di luar impor','stock_in');
reset role;
create function pg_temp.fail_audit() returns trigger language plpgsql as $$begin raise exception 'Gagal simpan audit'; end$$;
create trigger fail_audit before insert on import_undos for each row execute function pg_temp.fail_audit();
set local role authenticated;
select throws_ok('select pg_temp.undo(11)','P0001','Gagal simpan audit','Kegagalan saat menulis status Undo');
select is((select stock_qty from products where sku='USED'),6,'Tidak ada kompensasi parsial');
select is((select count(*) from sales_orders where source='flocktow_csv'),1::bigint,'Pesanan CSV tetap tersedia');
reset role;
drop trigger fail_audit on public.import_undos;
set local role authenticated;
select ok(pg_temp.undo(11),'Undo CSV setelah mutasi lain');
select is(flocktow_undo_import(pg_temp.b(),pg_temp.sid(11),false,'retry'),false,'Retry kompensasi ditolak');
select is((select stock_qty from products where sku='USED'),8,'Hanya unit dari CSV yang dikembalikan');
select is((select count(*) from stock_movements where movement_type='sale_cancel' and reference='001'),1::bigint,'Satu mutasi kompensasi');
select is(pg_temp.load(22,jsonb_build_array(pg_temp.csv('001',1)),true),1,'Nomor CSV dapat diimpor ulang setelah Undo');
select is(flocktow_undo_import(pg_temp.b(),pg_temp.sid(11),false,'retry'),false,'Retry Undo lama tidak membatalkan impor baru');
select is((select stock_qty from products where sku='USED'),7,'Hanya pemotongan terbaru yang masih berlaku');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000006';
select is((select count(*) from import_batches),0::bigint,'Owner lain tidak membaca riwayat');
select is((select count(*) from import_undos),0::bigint,'Owner lain tidak membaca jejak Undo');
select throws_ok('select pg_temp.preview(7)','42501',null,'Owner lain tidak memeriksa dampak');
select throws_ok('select flocktow_undo_import(pg_temp.b(),pg_temp.sid(7),false,null)','42501',null,'Owner lain tidak melakukan Undo');
select throws_ok('select flocktow_import_csv(pg_temp.b(),pg_temp.sid(11),0)','42501',null,'Owner lain tidak menulis CSV');
select * from finish();
rollback;
