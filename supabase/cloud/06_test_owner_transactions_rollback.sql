-- SQL Editor administrator, setelah migrasi 6G.1 (multi_shift) dan skrip 03.
-- UJI TULIS SEMENTARA. Jalankan utuh hanya pada bisnis sintetis yang disetujui.
-- Isi dua UID hanya di SQL Editor. Akses Owner yang sudah aktif dipertahankan.
-- Hanya akun uji khusus yang belum terhubung boleh menerima akses sementara.
-- Simulasi RLS/RPC dalam satu sesi; tidak menguji login atau konkurensi jaringan.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
do $test$
declare
  utama uuid := null;    -- UID flocktow-dev@example.invalid
  tambahan uuid := null; -- UID Owner tambahan bisnis uji atau flocktow-member@example.invalid
  bisnis uuid;
  sudah_aktif boolean;
  produk uuid;
  pesanan uuid;
  biaya uuid;
  aset uuid;
  host_baru uuid;
  absensi uuid;
  sore uuid;
  kunci uuid := gen_random_uuid();
  isi jsonb;
  selesai boolean := false;
begin
  if md5(replace(pg_get_functiondef(to_regprocedure(
    'flocktow_private.write_sale(uuid,uuid,uuid,integer,jsonb,boolean)')), E'\r\n', E'\n'))
      is distinct from 'ae66ede6e6aa424b64e968e1c682c6fd' then
    raise exception 'Periksa pemasangan sale_retry dengan audit 01.';
  end if;
  if not exists(select from pg_attribute where attrelid=to_regclass('public.host_attendance') and attname='location' and not attisdropped) then
    raise exception 'Pasang migrasi 6G.1 (multi_shift) sebelum menjalankan uji ini.';
  end if;
  select b.id into bisnis from public.businesses b join auth.users u on u.id=b.owner_id
    where u.id=utama and lower(u.email)='flocktow-dev@example.invalid' and u.email_confirmed_at is not null
      and b.name='Flocktow Development (sintetis)' for update of b;
  sudah_aktif := exists(select from public.business_members where business_id=bisnis
    and user_id=tambahan and role='owner' and revoked_at is null);
  if bisnis is null or not exists (select from auth.users where id=tambahan and role='authenticated'
      and (sudah_aktif or lower(email)='flocktow-member@example.invalid') and email_confirmed_at is not null
      and not coalesce(is_anonymous,false) and deleted_at is null and (banned_until is null or banned_until<=now()))
      or exists (select from public.businesses where owner_id=tambahan)
      or exists (select from public.business_members where user_id=tambahan and business_id<>bisnis and revoked_at is null) then
    raise exception 'Periksa UID, bisnis uji 03 dan akun tambahan uji.';
  end if;

  -- Batalkan subtransaksi juga bila blok DO dijalankan tanpa ROLLBACK luar.
  begin
    if not sudah_aktif then
      if flocktow_private.set_owner_access(utama,tambahan,'tambah') is distinct from 'OWNER_DITAMBAHKAN' then
        raise exception 'Pemberian akses uji gagal.';
      end if;
    end if;
    set local role authenticated;
    perform set_config('request.jwt.claim.sub',tambahan::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',tambahan,'role','authenticated')::text,true);
    if (select id from public.businesses) is distinct from bisnis or
       (select user_id from public.business_members) is distinct from tambahan then
      raise exception 'RLS akun tambahan tidak sesuai.';
    end if;
    produk := public.flocktow_create_product(bisnis,'UJI-'||kunci,'Produk uji',p_initial_stock=>5,p_cost_price=>10);
    isi := jsonb_build_object('date','2026-01-01','customer','Uji','platform','Offline','state','Selesai',
      'shipStatus','Dikirim','payStatus','Lunas','method','Tunai','discount',0,'fee',0,'notes','',
      'items',jsonb_build_array(jsonb_build_object('productId',produk,'qty',2,'price',15,'expectedCost',10)));
    pesanan := public.flocktow_create_sale(bisnis,kunci,isi);
    if public.flocktow_create_sale(bisnis,kunci,isi) is distinct from pesanan
       or (select stock_qty from public.products where id=produk) is distinct from 3
       or (select count(*) from public.stock_movements where product_id=produk and movement_type='sale'
           and actor_id=tambahan and qty_delta=-2)<>1 then
      raise exception 'Retry atau mutasi penjualan tidak sesuai.';
    end if;
    isi := jsonb_build_object('kind','create','request',gen_random_uuid(),'expense',
      '{"date":"2026-01-01","description":"Kemasan","category":"Packing","amount":100000,"method":"Tunai","status":"Belum Dibayar"}'::jsonb);
    biaya := public.flocktow_save_expense(bisnis,isi);
    if public.flocktow_save_expense(bisnis,isi) is distinct from biaya then raise exception 'Retry biaya gagal.'; end if;
    isi := jsonb_build_object('kind','create','request',gen_random_uuid(),'asset',
      '{"date":"2026-01-01","name":"Kamera","category":"Peralatan Live","location":"Studio","cost":3750,"life":1,"residual":100,"status":"Aktif"}'::jsonb);
    aset := public.flocktow_save_asset(bisnis,isi);
    if public.flocktow_save_asset(bisnis,isi) is distinct from aset then raise exception 'Retry aset gagal.'; end if;
    -- Jumat: 13.00-16.00 di studio, lalu 19.00-03.00 dari rumah.
    isi := jsonb_build_object('kind','createHost','request',gen_random_uuid(),'name','Host uji','platform','TikTok','active',true,'shifts',
      '[{"shiftStart":"13:00","shiftEnd":"16:00","days":[5],"location":"Studio"},{"shiftStart":"19:00","shiftEnd":"03:00","days":[5],"location":"Rumah"}]'::jsonb);
    begin
      perform public.flocktow_save_attendance(bisnis,jsonb_set(isi,'{shifts,0,shiftEnd}','"19:01"'));
      raise exception 'Shift bertumpuk diterima.';
    exception when invalid_parameter_value then null;
    end;
    host_baru := public.flocktow_save_attendance(bisnis,isi);
    sore := public.flocktow_save_attendance(bisnis,jsonb_build_object('kind','record','request',gen_random_uuid(),'hostId',host_baru,'hostVersion',1,
      'shiftStart','13:00','date','2026-01-02','status','Selesai','checkIn','2026-01-02T13:00:00+07:00','checkOut','2026-01-02T16:00:00+07:00'));
    isi := jsonb_build_object('kind','record','request',gen_random_uuid(),'hostId',host_baru,'hostVersion',1,'shiftStart','19:00',
      'date','2026-01-02','status','Selesai','checkIn','2026-01-02T19:05:00+07:00','checkOut','2026-01-03T03:00:00+07:00');
    absensi := public.flocktow_save_attendance(bisnis,isi);
    if public.flocktow_save_attendance(bisnis,isi) is distinct from absensi then raise exception 'Retry absensi gagal.'; end if;
    if (select count(*) from public.host_attendance where host_id=host_baru and work_date='2026-01-02')<>2
       or (select location from public.host_attendance where id=sore) is distinct from 'Studio'
       or (select location from public.host_attendance where id=absensi) is distinct from 'Rumah' then
      raise exception 'Dua shift sehari tidak tercatat terpisah.';
    end if;

    perform set_config('request.jwt.claim.sub',utama::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',utama,'role','authenticated')::text,true);
    if (select id from public.businesses) is distinct from bisnis
       or not exists(select from public.sales_orders where id=pesanan and created_by=tambahan)
       or not exists(select from public.operating_expense_entries where record_id=biaya and amount=100000 and status='Belum Dibayar')
       or not exists(select from public.assets where id=aset and cost=3750 and residual=100 and life=1)
       or (select actor from public.operating_expense_changes where expense_id=biaya) is distinct from tambahan
       or (select actor from public.asset_changes where asset_id=aset) is distinct from tambahan
       or (select actor from public.host_attendance_changes where attendance_id=absensi) is distinct from tambahan then
      raise exception 'Data bersama atau pelaku audit tidak sesuai.';
    end if;
    perform public.flocktow_save_attendance(bisnis,jsonb_build_object('kind','correct','request',gen_random_uuid(),
      'id',absensi,'version',1,'reason','Koreksi uji','status','Selesai',
      'checkIn','2026-01-02T19:06:00+07:00','checkOut','2026-01-03T03:00:00+07:00'));
    perform public.flocktow_cancel_sale(bisnis,pesanan,1);
    perform public.flocktow_cancel_sale(bisnis,pesanan,1);
    if (select actor from public.host_attendance_changes where attendance_id=absensi and action='correct') is distinct from utama
       or (select actor_id from public.stock_movements where product_id=produk and movement_type='sale_cancel') is distinct from utama
       or (select stock_qty from public.products where id=produk) is distinct from 5 then
      raise exception 'Koreksi atau kompensasi tidak sesuai.';
    end if;

    if not sudah_aktif then
      reset role;
      if flocktow_private.set_owner_access(utama,tambahan,'cabut') is distinct from 'AKSES_DICABUT' then
        raise exception 'Pencabutan akses uji gagal.';
      end if;
      set local role authenticated;
      perform set_config('request.jwt.claim.sub',tambahan::text,true);
      perform set_config('request.jwt.claims',jsonb_build_object('sub',tambahan,'role','authenticated')::text,true);
      if exists(select from public.businesses) or exists(select from public.business_members)
         or exists(select from public.products where id=produk) or exists(select from public.sales_orders where id=pesanan)
         or exists(select from public.operating_expense_entries where record_id=biaya)
         or exists(select from public.assets where id=aset) or exists(select from public.host_attendance where id=absensi) then
        raise exception 'Data masih dapat dibaca setelah akses dicabut.';
      end if;
      begin
        perform public.flocktow_save_attendance(bisnis,isi);
        raise exception 'RPC masih dapat digunakan setelah akses dicabut.';
      exception when insufficient_privilege then null;
      end;
    end if;
    selesai := true;
    raise sqlstate 'FT006' using message='Batalkan seluruh perubahan uji.';
  exception when sqlstate 'FT006' then
    if not selesai then raise; end if;
  end;
  if exists(select from public.products where id=produk) or sudah_aktif is distinct from exists(
      select from public.business_members where business_id=bisnis and user_id=tambahan and revoked_at is null) then
    raise exception 'Pembatalan uji gagal.';
  end if;
  perform set_config('flocktow.test_result',case when sudah_aktif then 'UJI_OWNER_AKTIF_OK'
    else 'UJI_OWNER_TRANSAKSI_OK' end,true);
end $test$;
select current_setting('flocktow.test_result') as status_uji;
rollback;
