-- Synthetic identities in a disposable database only. Never run on Cloud.
begin;
set local search_path = public, extensions;
do $$ begin
  if to_regprocedure('extensions.plan(integer)') is null then create extension if not exists pgtap with schema extensions; end if;
end $$;
select no_plan();
create function pg_temp.k(n int) returns uuid language sql as $$
  select ('72000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.manage(primary_user int,member int,action text) returns text language sql as $$
  select flocktow_private.set_owner_access(pg_temp.k(primary_user),pg_temp.k(member),action)
$$;
insert into auth.users(id,email,role,email_confirmed_at,is_anonymous,banned_until,deleted_at)
  select pg_temp.k(n),'multi-'||n||'@example.invalid','authenticated',case when n<>6 then now() end,
    n=7,case when n=8 then now()+interval '1 day' end,case when n=9 then now() end
  from generate_series(1,9) n;
insert into businesses(id,name,owner_id) values
  (pg_temp.k(11),'A',pg_temp.k(1)),(pg_temp.k(12),'B',pg_temp.k(2));
insert into import_settings(business_id) values(pg_temp.k(11)),(pg_temp.k(12));
insert into marketplace_stores(id,business_id,platform,name) values(pg_temp.k(13),pg_temp.k(11),'Shopee','Uji');
insert into products(business_id,id,name,sku) values(pg_temp.k(12),pg_temp.k(14),'B','B');

select throws_ok($$select pg_temp.manage(1,1,'cabut')$$,'22023',null,'Owner utama terlindungi');
select throws_ok($$select pg_temp.manage(1,2,'tambah')$$,'23505',null,'Tidak mengambil Owner utama bisnis lain');
select throws_ok($$select pg_temp.manage(3,4,'tambah')$$,'22023',null,'Sumber harus Owner utama');
select throws_ok($$select pg_temp.manage(1,3,'lain')$$,'22023',null,'Tindakan eksplisit');
select throws_ok(format('select pg_temp.manage(1,%s,''tambah'')',n),'22023',null,'Akun tidak layak: '||n)
  from generate_series(6,10) n;
select is_empty('select * from business_members where business_id=pg_temp.k(11)','Tidak ada grant otomatis');
select is(pg_temp.manage(1,3,'tambah'),'OWNER_DITAMBAHKAN','Owner tambahan melalui UID');
select is(pg_temp.manage(1,3,'tambah'),'SUDAH_AKTIF','Tambah ulang idempoten');
select is(pg_temp.manage(1,4,'tambah'),'OWNER_DITAMBAHKAN','Beberapa Owner tambahan di A');
select throws_ok($$select pg_temp.manage(2,3,'tambah')$$,'23505',null,'Akses aktif tidak bisa pindah bisnis');
select is(pg_temp.manage(2,3,'cabut'),'TIDAK_AKTIF_DI_BISNIS_INI','Pencabutan tidak lintas bisnis');
select is((select count(*) from business_members where business_id=pg_temp.k(11)),2::bigint,'Tidak ada grant rangkap');
select ok(not has_schema_privilege('authenticated','flocktow_private','USAGE'),'Skema privat tetap tertutup');
select ok(not has_function_privilege('authenticated','flocktow_private.set_owner_access(uuid,uuid,text)','EXECUTE'),
  'Fungsi admin tidak bisa dieksekusi akun aplikasi');
select ok(not has_function_privilege('anon','flocktow_private.owner_business()','EXECUTE'),'Anon tidak dapat menjalankan pemeriksaan privat');

create function pg_temp.sale() returns jsonb language sql as $$
  select jsonb_build_object('date','2026-01-01','customer','Uji','platform','Shopee','state','Selesai',
    'shipStatus','Dikirim','payStatus','Lunas','method','Tunai','discount',0,'fee',0,'notes','',
    'items',jsonb_build_array(jsonb_build_object('productId',current_setting('test.product'),'qty',2,'price',15,'expectedCost',10)))
$$;
create function pg_temp.expense() returns jsonb language sql as $$
  select jsonb_build_object('kind','create','request',pg_temp.k(22),'expense',
    '{"date":"2026-01-01","description":"Kemasan","category":"Packing","amount":100,"method":"Tunai","status":"Lunas"}'::jsonb)
$$;
create function pg_temp.asset() returns jsonb language sql as $$
  select jsonb_build_object('kind','create','request',pg_temp.k(23),'asset',
    '{"date":"2026-01-01","name":"Kamera","category":"Peralatan Live","location":"Studio","cost":100,"life":1,"residual":0,"status":"Aktif"}'::jsonb)
$$;
create function pg_temp.host() returns jsonb language sql as $$
  select jsonb_build_object('request',pg_temp.k(24)) ||
    '{"kind":"createHost","name":"Host A","platform":"TikTok","active":true,
      "shifts":[{"shiftStart":"09:00","shiftEnd":"12:00","days":[1,2],"location":"Studio"},{"shiftStart":"19:00","shiftEnd":"22:00","days":[1],"location":"Rumah"}]}'
$$;
create function pg_temp.stage() returns boolean language sql as $$
  select flocktow_stage_import(pg_temp.k(11),pg_temp.k(25),0,1,1,1,'["iklan.xlsx"]',
    jsonb_build_array(jsonb_build_object('kind','ad','ref','REF01','store',pg_temp.k(13),
      'platform','Shopee','date','2026-01-01','name','Iklan','amount',25)))
$$;

set local role anon;
select throws_ok('select * from business_members','42501',null,'Anon tidak membaca keanggotaan');
select throws_ok($$select pg_temp.manage(1,5,'tambah')$$,'42501',null,'Anon tidak mengundang');
set local role authenticated;
select is_empty('select * from businesses','Sesi tanpa UID ditolak');
set local request.jwt.claim.sub='72000000-0000-4000-8000-000000000005';
select is_empty('select * from businesses','Akun Auth saja tidak cukup');
select is_empty('select * from business_members','Daftar Owner tidak terbuka');
select throws_ok('insert into business_members default values','42501',null,'Tidak bisa mengangkat diri');
select throws_ok($$select pg_temp.manage(1,5,'tambah')$$,'42501',null,'Tidak bisa memanggil fungsi admin');
set local request.jwt.claim.sub='72000000-0000-4000-8000-000000000001';
select is((select id from businesses),pg_temp.k(11),'Owner utama tetap di A');
select throws_ok($$select pg_temp.manage(1,3,'cabut')$$,'42501',null,'Owner aplikasi tidak mengelola akses');
select is_empty('select * from business_members','Keanggotaan tambahan hanya terlihat oleh akun terkait');
select set_config('test.product',flocktow_create_product(pg_temp.k(11),'Produk-A','A',p_initial_stock=>5,p_cost_price=>10)::text,true);

set local request.jwt.claim.sub='72000000-0000-4000-8000-000000000003';
select is((select id from businesses),pg_temp.k(11),'Akun tambahan melihat A saja');
select is((select owner_id from businesses),pg_temp.k(1),'UID utama tidak ditimpa');
select is((select user_id from business_members),auth.uid(),'Hanya satu keanggotaan milik sendiri');
select is((select b.id from business_members m join businesses b on b.id=m.business_id
  where m.user_id=auth.uid() and m.role='owner' and m.revoked_at is null),pg_temp.k(11),'Kueri aplikasi cocok');
select throws_ok('update business_members set revoked_at=null','42501',null,'Tidak bisa mengaktifkan ulang sendiri');
select throws_ok('delete from business_members','42501',null,'Tidak bisa menghapus grant');
select throws_ok('update businesses set owner_id=auth.uid()','42501',null,'Tidak bisa mengambil alih');
select is((select count(*) from products),1::bigint,'Katalog A dibagikan');
update products set name='Produk bersama';
select is((select name from products),'Produk bersama','Owner tambahan bisa mengedit master');
select throws_ok('update products set stock_qty=99','42501',null,'Tidak dapat mengedit saldo langsung');
select throws_ok($$select flocktow_change_stock(pg_temp.k(14),1,'B')$$,'42501',null,'Penyesuaian stok B ditolak');
select throws_ok($$select flocktow_create_product(pg_temp.k(12),'X','X')$$,'42501',null,'Pembuatan produk B ditolak');
select is(flocktow_change_stock(current_setting('test.product')::uuid,3,'Masuk'),8,'Owner tambahan mengubah stok A');
select lives_ok($$select flocktow_create_product(pg_temp.k(11),'A-2','Baru')$$,'Owner tambahan membuat produk');
select set_config('test.sale',flocktow_create_sale(pg_temp.k(11),pg_temp.k(21),pg_temp.sale())::text,true);
select is((select created_by from sales_orders),auth.uid(),'Pesanan mencatat akun aktual');
select is((select count(*) from stock_movements where actor_id=auth.uid()),2::bigint,'Mutasi mencatat akun aktual');
select is((select stock_qty from products where sku='Produk-A'),6,'Pesanan mengurangi stok bisnis A');
select lives_ok('select flocktow_save_expense(pg_temp.k(11),pg_temp.expense())','Pencatatan pengeluaran');
select lives_ok('select flocktow_save_asset(pg_temp.k(11),pg_temp.asset())','Pencatatan aset');
select lives_ok('select flocktow_save_attendance(pg_temp.k(11),pg_temp.host())','Pencatatan host');
select is((select actor from operating_expense_changes),auth.uid(),'Audit pengeluaran');
select is((select actor from asset_changes),auth.uid(),'Audit aset');
select is((select actor from host_attendance_changes),auth.uid(),'Audit host');
select set_config('test.attendance',flocktow_save_attendance(pg_temp.k(11),jsonb_build_object(
  'kind','record','request',pg_temp.k(26),'hostId',(select id from hosts),'hostVersion',1,
  'shiftStart','19:00','date','2024-02-26','status','Tidak Hadir','checkIn',null,'checkOut',null))::text,true);
select is((select actor from host_attendance_changes where action='record'),auth.uid(),'Audit pencatat kehadiran');
select is(pg_temp.stage(),false,'Owner tambahan dapat menyiapkan impor');
select is((select actor from import_sessions),auth.uid(),'Pengunggah dapat membaca drafnya');
select is((select count(*) from import_staging),1::bigint,'Pengunggah dapat membaca bagian unggahannya');

set local request.jwt.claim.sub='72000000-0000-4000-8000-000000000001';
select is_empty('select * from import_sessions','Draf Owner lain tidak dibagikan');
select is_empty('select * from import_staging','Staging Owner lain tidak dibagikan');
select throws_ok('select pg_temp.stage()','P0001',null,'Tidak mengambil sesi staging Owner lain');
select throws_ok('select flocktow_import_sales(pg_temp.k(11),pg_temp.k(25),0)','P0001',null,'Sesi impor terikat pada pengunggah');
select throws_ok('select flocktow_create_sale(pg_temp.k(11),pg_temp.k(21),pg_temp.sale())','P0001',null,'Retry penjualan terikat pada pelaku');
select throws_ok('select flocktow_save_expense(pg_temp.k(11),pg_temp.expense())','P0001',null,'Retry biaya terikat pada pelaku');
select throws_ok('select flocktow_save_asset(pg_temp.k(11),pg_temp.asset())','23505',null,'Retry aset terikat pada pelaku');
select throws_ok('select flocktow_save_attendance(pg_temp.k(11),pg_temp.host())','23505',null,'Retry host terikat pada pelaku');
select is((select count(*) from host_shifts),2::bigint,'Kedua shift terlihat oleh Owner utama');
select is((select count(*) from assets),1::bigint,'Aset terlihat oleh Owner utama');
select is((select count(*) from operating_expense_entries),1::bigint,'Biaya terlihat oleh Owner utama');
select is(flocktow_save_attendance(pg_temp.k(11),jsonb_build_object('kind','correct','request',pg_temp.k(27),
  'id',current_setting('test.attendance'),'version',1,'status','Izin','checkIn',null,'checkOut',null,'reason','Sakit')),
  current_setting('test.attendance')::uuid,'Owner utama dapat mengoreksi kehadiran yang dicatat akun lain');
select is((select actor from host_attendance_changes where action='correct'),auth.uid(),'Audit koreksi menyimpan pelaku baru');
select lives_ok($$select flocktow_cancel_sale(pg_temp.k(11),current_setting('test.sale')::uuid,1)$$,'Owner utama dapat membatalkan pesanan');
select is((select stock_qty from products where sku='Produk-A'),8,'Saldo pulih sekali');
select is((select actor_id from stock_movements where movement_type='sale_cancel'),auth.uid(),'Pelaku pembatalan aktual');

set local request.jwt.claim.sub='72000000-0000-4000-8000-000000000003';
select throws_ok($$select flocktow_save_attendance(pg_temp.k(11),jsonb_build_object('kind','correct','request',pg_temp.k(28),
  'id',current_setting('test.attendance'),'version',1,'status','Tidak Hadir','checkIn',null,'checkOut',null,'reason','Terlambat'))$$,
  '40001',null,'Versi lama dari akun pertama tidak menimpa koreksi Owner lain');
select is((select status from host_attendance),'Izin','Koreksi akun lain tetap tersimpan');
select is(flocktow_import_sales(pg_temp.k(11),pg_temp.k(25),0),1,'Konfirmasi impor Owner tambahan');
select is((select actor from import_batches),auth.uid(),'Pelaku impor aktual');
set local request.jwt.claim.sub='72000000-0000-4000-8000-000000000004';
select is((select actor from import_batches),pg_temp.k(3),'Riwayat bersama tersedia setelah konfirmasi');
select is_empty('select * from import_staging','Staging tetap milik pengunggah setelah konfirmasi');
select is((select count(*) from marketplace_expenses),1::bigint,'Owner tambahan kedua melihat biaya iklan');
select ok(flocktow_undo_import(pg_temp.k(11),pg_temp.k(25),false,
  flocktow_preview_undo(pg_temp.k(11),pg_temp.k(25),false)->>'guard'),'Undo impor oleh Owner lain pada bisnis sama');
select is((select actor from import_undos),auth.uid(),'Audit Undo milik pelaku sebenarnya');
set local request.jwt.claim.sub='72000000-0000-4000-8000-000000000002';
select is((select id from businesses),pg_temp.k(12),'Bisnis B tetap terisolasi');
select is((select name from products),'B','Edit A tidak mengubah produk B');
select is_empty('select * from operating_expense_entries','B tidak melihat biaya A');
select is_empty('select * from import_batches','B tidak melihat impor A');
select is_empty('select * from asset_changes','B tidak melihat audit aset A');
select is_empty('select * from host_attendance_changes','B tidak melihat audit host A');
select is_empty('select * from sales_order_items','B tidak melihat rincian A');

reset role;
select is(pg_temp.manage(1,3,'cabut'),'AKSES_DICABUT','Cabut akses tambahan saja');
select is(pg_temp.manage(1,3,'cabut'),'TIDAK_AKTIF_DI_BISNIS_INI','Cabut ulang idempoten');
set local role authenticated;
set local request.jwt.claim.sub='72000000-0000-4000-8000-000000000003';
select is_empty('select * from business_members','Akun dicabut tidak punya grant aktif');
select is_empty('select * from businesses','Sesi lama langsung kehilangan bisnis');
select is_empty('select * from products','Katalog ditutup');
select is_empty('update products set name=''X'' returning id','Master tidak bisa diedit');
select throws_ok($$select flocktow_create_product(pg_temp.k(11),'X','X')$$,'42501',null,'Cabut: buat produk');
select throws_ok($$select flocktow_change_stock(current_setting('test.product')::uuid,1,'X')$$,'42501',null,'Cabut: stok');
select throws_ok('select flocktow_create_sale(pg_temp.k(11),pg_temp.k(21),pg_temp.sale())','42501',null,'Cabut: buat pesanan');
select throws_ok('select flocktow_update_sale(pg_temp.k(11),pg_temp.k(21),1,null)','42501',null,'Cabut: edit pesanan');
select throws_ok('select flocktow_cancel_sale(pg_temp.k(11),pg_temp.k(21),1)','42501',null,'Cabut: batal pesanan');
select throws_ok('select pg_temp.stage()','42501',null,'Cabut: staging');
select throws_ok('select flocktow_import_sales(pg_temp.k(11),pg_temp.k(25),0)','42501',null,'Cabut: impor');
select throws_ok('select flocktow_import_csv(pg_temp.k(11),pg_temp.k(25),0)','42501',null,'Cabut: CSV');
select throws_ok('select flocktow_correct_return(pg_temp.k(11),null,null,0,null)','42501',null,'Cabut: retur');
select throws_ok('select flocktow_preview_undo(pg_temp.k(11),pg_temp.k(25),false)','42501',null,'Cabut: pratinjau');
select throws_ok('select flocktow_undo_import(pg_temp.k(11),pg_temp.k(25),false,null)','42501',null,'Cabut: Undo');
select throws_ok('select flocktow_save_expense(pg_temp.k(11),pg_temp.expense())','42501',null,'Cabut: biaya');
select throws_ok('select flocktow_save_asset(pg_temp.k(11),pg_temp.asset())','42501',null,'Cabut: aset');
select throws_ok('select flocktow_save_attendance(pg_temp.k(11),pg_temp.host())','42501',null,'Cabut: host');
set local request.jwt.claim.sub='72000000-0000-4000-8000-000000000004';
select is((select count(*) from products),2::bigint,'Owner tambahan lain tetap aktif');
set local request.jwt.claim.sub='72000000-0000-4000-8000-000000000001';
select is((select stock_qty from products where sku='Produk-A'),8,'Saldo Owner utama tetap');
select is((select actor from asset_changes),pg_temp.k(3),'Audit bertahan setelah akses dicabut');
reset role;
select is(pg_temp.manage(1,3,'tambah'),'OWNER_DITAMBAHKAN','Aktifkan kembali');
select is((select count(*) from business_members where user_id=pg_temp.k(3)),2::bigint,'Riwayat pemberian dan pencabutan utuh');
-- Simulate an administrator bypassing the UID scripts. Never pick a business
-- automatically when both primary and additional memberships exist.
insert into businesses(id,name,owner_id) values(pg_temp.k(15),'C',pg_temp.k(3));
set local role authenticated;
set local request.jwt.claim.sub='72000000-0000-4000-8000-000000000003';
select is_empty('select * from businesses','Akses bisnis ganda ditolak');
select is_empty('select * from business_members','Keanggotaan ambigu ditolak');
select throws_ok($$select flocktow_create_product(pg_temp.k(11),'X','X')$$,'42501',null,'Akses ganda menolak RPC bisnis tambahan');
select throws_ok($$select flocktow_create_product(pg_temp.k(15),'X','X')$$,'42501',null,'Akses ganda menolak RPC bisnis utama');
select * from finish();
rollback;
