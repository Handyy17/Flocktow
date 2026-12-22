-- Uses only the dedicated synthetic account, stores and trusted seed reports.
begin;
set local search_path=public,extensions;
do $$ begin
  if to_regprocedure('extensions.plan(integer)') is null then create extension if not exists pgtap with schema extensions; end if;
end $$;
select plan(70);
create function pg_temp.business() returns uuid language sql as $$select '20000000-0000-4000-8000-000000000005'::uuid$$;
create function pg_temp.sid(n int) returns uuid language sql as $$select ('70000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.examples(orders boolean) returns jsonb language sql as $$
  select jsonb_agg(payload order by payload->>'ref') from public.import_examples where (payload->>'kind'='order')=orders
$$;
create function pg_temp.stage(n int,rev int,rows jsonb,part int default 1,parts int default 1,amount int default null)
returns boolean language sql as $$
  select public.flocktow_stage_import(pg_temp.business(),pg_temp.sid(n),rev,part,parts,
    coalesce(amount,jsonb_array_length(rows)),'["uji.xlsx"]',rows)
$$;
create function pg_temp.save(n int,rev int) returns integer language sql as $$
  select public.flocktow_import_sales(pg_temp.business(),pg_temp.sid(n),rev)
$$;
set local role anon;
select throws_ok('select * from import_staging','42501',null,'Anon tidak membaca staging');
select throws_ok('select pg_temp.save(1,0)','42501',null,'Anon tidak mengonfirmasi impor');
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000005';
select is(jsonb_array_length(pg_temp.examples(true)),24,'Data uji: 24 pesanan');
select is(jsonb_array_length(pg_temp.examples(false)),19,'Data uji: 19 rincian');
select throws_ok('delete from import_settings','42501',null,'Pengguna tidak bisa mengubah aktivasi impor');
select throws_ok('insert into import_staging default values','42501',null,'Tidak boleh menulis langsung ke staging');
select pg_temp.stage(20,0,pg_temp.examples(false)||pg_temp.examples(true));
update products set cost_price=33000 where sku='FLK-1001';
select throws_ok('select pg_temp.save(20,0)','P0001','Katalog atau HPP berubah. Muat ulang Penjualan.','HPP master berubah setelah pratinjau');
select is((select count(*) from import_changes),0::bigint,'Konflik katalog tidak menyisakan audit parsial');
select is((select revision from import_settings),0,'Revisi tetap ketika impor gagal');
update products set cost_price=32000 where sku='FLK-1001';
select pg_temp.stage(21,0,jsonb_build_array(jsonb_set(pg_temp.examples(true)->0,'{items,0,price}','1')));
select throws_ok('select pg_temp.save(21,0)','P0001','Subtotal tidak sesuai.','RPC memeriksa harga meski dipanggil langsung');
select pg_temp.stage(22,0,jsonb_build_array(pg_temp.examples(false)->0||'{"admin":-1}'));
select throws_ok('select pg_temp.save(22,0)','P0001','Nominal tidak valid.','Biaya negatif dari RPC langsung ditolak');
select pg_temp.stage(23,0,jsonb_build_array(pg_temp.examples(false)->0||'{"net":1.001}'));
select throws_ok('select pg_temp.save(23,0)','P0001','Nominal tidak valid.','Presisi uang di database maksimal dua desimal');
-- An unrelated campaign can share even the exact same external ID as an example.
create function pg_temp.mixed() returns jsonb language sql as $$
  select pg_temp.examples(false)||jsonb_build_array(jsonb_build_object('kind','ad','name','Uji','amount',12000,
    'date','2026-12-01','store','80000000-0000-4000-8000-000000000001','ref','261201FTD23620','platform','Shopee'))
$$;
select is(pg_temp.stage(1,0,pg_temp.mixed(),2,2,44),false,'Bagian kedua boleh masuk lebih dulu');
select is(pg_temp.stage(1,0,pg_temp.mixed(),2,2,44),false,'Pengiriman ulang aman');
select throws_ok($$select pg_temp.stage(1,0,'[{}]',2,2,44)$$,'P0001',null,'Bagian berbeda dengan nomor sama ditolak');
select throws_ok('select pg_temp.save(1,0)','P0001','Bagian impor belum lengkap.','Bagian hilang');
select is((select count(*) from marketplace_reports),0::bigint,'Staging tidak menulis penghasilan');
select is(pg_temp.stage(1,0,pg_temp.examples(true),1,2,44),false,'Lengkapi pesanan');
select is(pg_temp.save(1,0),44,'Satu transaksi untuk semua laporan');
select is(pg_temp.save(1,0),44,'Konfirmasi ulang mengembalikan status yang sama');
select is((select count(*) from sales_orders),24::bigint,'24 pesanan unik');
select is((select count(*) from sales_orders where state='Selesai'),18::bigint,'18 selesai');
select is((select sum(net_revenue) from sales_orders),3292000::numeric,'Penjualan neto');
select is((select sum(fee) from sales_orders),375885::numeric,'Biaya efektif');
select is((select sum((payload->>'refund')::numeric) from marketplace_reports),205000::numeric,'Refund dari penghasilan');
select is((select sum((payload->>'admin')::numeric) from marketplace_reports),253645::numeric,'Admin termasuk biaya efektif');
select is((select sum(amount) from marketplace_cash),2916115::numeric,'Pencairan dan koreksi dari kas bertanggal');
select is((select amount from marketplace_cash where cash_date='2026-12-18' and kind='adjust'),-2000::numeric,'Koreksi ongkir pada tanggalnya');
select is((select sum(unit_cost*qty) from sales_order_items i join sales_orders o on i.order_id=o.id
  where o.state='Selesai'),1936000::numeric,'HPP saat transaksi');
select is((select sum(coalesce((payload->>'net')::numeric,(payload->>'adj')::numeric)) from marketplace_reports),
  2916115::numeric,'Dana neto setelah koreksi');
select is((select changes from import_batches where sample),43::bigint,'Contoh dipisahkan berdasarkan isi');
select is((select changes from import_batches where not sample and id=pg_temp.sid(1)),1::bigint,'Iklan disimpan di kelompok terpisah pada sesi yang sama');
select is((select amount from marketplace_expenses),12000::numeric,'Pengeluaran iklan tidak mengurangi dana marketplace dua kali');
select is((select count(*) from import_staging where session_id=pg_temp.sid(1) and payload is not null),0::bigint,'Staging dibersihkan');
select is(pg_temp.stage(1,0,pg_temp.examples(true),1,2,44),true,'Retry setelah commit tetap aman');
select pg_temp.stage(2,1,pg_temp.examples(true)||pg_temp.mixed());
select is(pg_temp.save(2,1),0,'File identik dengan sesi baru tidak menggandakan laporan');
select is((select count(*) from import_batches),2::bigint,'Impor identik tanpa entri riwayat baru');
select pg_temp.stage(3,1,jsonb_build_array(pg_temp.examples(false)->0||'{"ref":"PENDING"}',
  jsonb_set(pg_temp.examples(true)->0||'{"ref":"INVALID"}','{items,0,expectedCost}','0')));
select throws_ok('select pg_temp.save(3,1)','P0001',null,'HPP berbeda menolak seluruh transaksi');
select is((select count(*) from marketplace_reports where external_id='PENDING'),0::bigint,'Rollback baris awal');
select throws_ok($$select flocktow_cancel_sale(pg_temp.business(),(select id from sales_orders limit 1),1)$$,
  '42501',null,'RPC manual tidak dapat membatalkan impor');
reset role;
insert into marketplace_stores(id,business_id,name,platform)
  select pg_temp.sid(case platform when 'Shopee' then 10 else 11 end),business_id,'Kedua',platform from marketplace_stores
  where business_id=pg_temp.business();
create function pg_temp.second_shop(orders boolean) returns jsonb language sql as $$
  select jsonb_agg(jsonb_set(value,'{store}',to_jsonb(pg_temp.sid(case value->>'platform' when 'Shopee' then 10 else 11 end))))
  from jsonb_array_elements(pg_temp.examples(orders))
$$;
set local role authenticated;
select pg_temp.stage(4,1,pg_temp.second_shop(false));
select is(pg_temp.save(4,1),19,'Boleh menyimpan penghasilan terlebih dahulu');
select is((select count(distinct r.external_id) from marketplace_reports r left join sales_orders o
  using(store_id,external_id) where o.id is null),18::bigint,'18 nomor belum cocok, toko pertama tidak tersentuh');
select is((select count(*) from marketplace_cash where store_id in (pg_temp.sid(10),pg_temp.sid(11))),
  0::bigint,'Kas menunggu pesanan yang cocok');
select pg_temp.stage(5,2,pg_temp.second_shop(true));
select is(pg_temp.save(5,2),24,'Pesanan masuk sesudah penghasilan');
select is((select count(*) from marketplace_reports r left join sales_orders o using(store_id,external_id)
  where o.id is null),0::bigint,'Semua cocok di toko masing-masing');
select is((select sum(net_revenue-fee) from sales_orders where store_id in (pg_temp.sid(10),pg_temp.sid(11))),
  2916115::numeric,'Hasil tetap sama tanpa memperhatikan urutan');
select pg_temp.stage(6,2,pg_temp.examples(true));
select throws_ok('select pg_temp.save(6,2)','P0001',null,'Revisi pratinjau kedaluwarsa');
select pg_temp.stage(7,3,jsonb_build_array(pg_temp.examples(true)->0||'{"store":"70000000-0000-4000-8000-000000000099"}'));
select throws_ok('select pg_temp.save(7,3)','42501',null,'Toko asing ditolak');
select pg_temp.stage(8,3,jsonb_build_array(pg_temp.examples(false)->0||'{"net":40000}'));
select is(pg_temp.save(8,3),1,'Perbarui pencairan yang identitasnya sama');
select is((select before_data->>'net' from import_changes where session_id=pg_temp.sid(8)),'42250','Snapshot sebelum pembaruan');
select is((select after_version from import_changes where session_id=pg_temp.sid(8)),2,'Versi baru untuk pemeriksaan Undo');
select is((select sample from import_changes where session_id=pg_temp.sid(8)),false,'Isi berbeda tidak dianggap dummy');
select is((select sum(amount) from marketplace_cash where external_id='261201FTD23620'
  and store_id='80000000-0000-4000-8000-000000000001'),40000::numeric,'Kas diperbarui tepat sekali');
select pg_temp.stage(9,4,jsonb_build_array(pg_temp.examples(true)->0||'{"state":"Batal"}'));
select is(pg_temp.save(9,4),1,'Perbarui pesanan historis');
select is((select net_revenue from sales_orders where external_id='261201FTD23620'
  and store_id='80000000-0000-4000-8000-000000000001'),0::numeric,'Batal tidak menambah omzet');
reset role;
update import_sessions set expires_at=now()-interval '1 hour' where id=pg_temp.sid(7);
set local role authenticated;
select throws_ok('select pg_temp.save(7,3)','P0001','Sesi impor kedaluwarsa.','Sesi kedaluwarsa ditolak');
select pg_temp.stage(10,5,pg_temp.examples(true));
select is((select count(*) from import_staging where session_id=pg_temp.sid(7)),0::bigint,'Bagian yang kedaluwarsa dibersihkan');
select is((select count(*) from stock_movements),0::bigint,'Nol mutasi stok');
select is((select sum(stock_qty) from products),0::bigint,'Nol perubahan saldo');
select is((select count(*) from import_changes where session_id in (pg_temp.sid(4),pg_temp.sid(5)) and sample),
  0::bigint,'Toko lain tidak dianggap dummy walau laporan sama');
select pg_temp.stage(11,5,jsonb_build_array(pg_temp.examples(true)->0,pg_temp.examples(false)->0));
select is(pg_temp.save(11,5),2,'Memperbarui dua baris yang pernah berubah');
select is((select count(*) from import_changes where session_id=pg_temp.sid(11) and sample),
  0::bigint,'Nilai lama yang berbeda mencegah pengelompokan sebagai dummy');
select throws_ok($$select flocktow_correct_return(pg_temp.business(),'80000000-0000-4000-8000-000000000001',
  '261201FTD23620',6,array[1])$$,'P0001','Retur tidak tersedia.','Koreksi HPP tanpa retur atau refund ditolak');
select is((select revision from import_settings),6,'Koreksi yang ditolak tidak mengubah versi');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
select is((select count(*) from import_staging),0::bigint,'Owner lain tidak membaca staging');
select is((select count(*) from import_changes),0::bigint,'Owner lain tidak membaca audit');
select is((select count(*) from marketplace_orders),0::bigint,'View menghormati RLS');
select throws_ok($$select pg_temp.stage(7,0,'[{}]')$$,'42501',null,'Owner lain tidak mengunggah bagian');
select throws_ok('select pg_temp.save(1,0)','42501',null,'Owner lain tidak mengonfirmasi impor');
select throws_ok($$select flocktow_correct_return(pg_temp.business(),'80000000-0000-4000-8000-000000000001',
  '261201FTD23620',6,array[1])$$,'42501',null,'Owner lain tidak mengoreksi retur');
select * from finish();
rollback;
