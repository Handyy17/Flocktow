-- Sesudah 6G.2, 6G.3 atau 6G.4, isi UID Auth Host uji di SQL Editor (jangan gunakan email).
-- Hanya mengembalikan satu kode status. Tidak membuat sesi atau mengubah data.
begin transaction isolation level repeatable read read only;
set local statement_timeout = '20s';

do $$
declare
  akun uuid := null; -- ganti null dengan 'UID_HOST_UJI'
  sesi uuid;
  profil record;
  status text;
  jumlah bigint := 0;
begin
  if akun is null then
    perform set_config('flocktow.host_check','ISI_UID_HOST_UJI',true);
    return;
  end if;
  select a.host_id, a.business_id, a.revoked_at, h.active,
      u.deleted_at is not null or u.banned_until > now() as ditutup,
      coalesce(u.raw_app_meta_data->>'flocktow_reset',a.revision::text) <> a.revision::text as tertunda,
      coalesce(flocktow_private.password_mark(u.encrypted_password)=a.temporary_password_mark,true) as sementara
    into profil from public.host_accounts a join public.hosts h on (h.business_id,h.id)=(a.business_id,a.host_id)
    join auth.users u on u.id=a.user_id where a.user_id=akun;
  if not found then
    perform set_config('flocktow.host_check','AKUN_HOST_TIDAK_DITEMUKAN',true);
    return;
  end if;
  select id into sesi from auth.sessions where user_id=akun order by created_at desc limit 1;
  status := case
    when profil.revoked_at is not null then 'AKSES_DICABUT'
    when profil.ditutup then 'AUTH_DITUTUP'
    when sesi is null then 'TANPA_SESI'
    when profil.tertunda then 'RESET_TERTUNDA'
    when not profil.active then 'HOST_NONAKTIF'
    when profil.sementara then 'WAJIB_GANTI_SANDI'
    else 'HOST_PRIBADI' end;
  perform set_config('flocktow.host_check',status,true);
  perform set_config('flocktow.expected_host',profil.host_id::text,true);
  perform set_config('flocktow.expected_business',profil.business_id::text,true);
  perform set_config('flocktow.expected_shifts',(select count(*) from public.host_shifts where host_id=profil.host_id)::text,true);
  perform set_config('flocktow.expected_records',(select count(*) from public.host_attendance where host_id=profil.host_id)::text,true);
  if to_regclass('public.live_sessions') is not null then
    execute 'select count(*) from public.live_sessions where host_id=$1' into jumlah using profil.host_id;
  end if;
  perform set_config('flocktow.expected_lives',jumlah::text,true);
  perform set_config('request.jwt.claim.sub',akun::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',akun,'role','authenticated','session_id',sesi)::text,true);
end $$;

set local role authenticated;
do $$
declare
  status text := current_setting('flocktow.host_check');
  tujuan uuid;
  bisnis uuid;
  tabel text;
  bocor boolean;
  sesuai boolean;
  sesi_live bigint := 0;
begin
  if status in ('ISI_UID_HOST_UJI','AKUN_HOST_TIDAK_DITEMUKAN') then return; end if;
  tujuan := current_setting('flocktow.expected_host')::uuid;
  bisnis := current_setting('flocktow.expected_business')::uuid;
  perform set_config('flocktow.host_check','ISOLASI_GAGAL',true);
  if has_any_column_privilege('public.host_accounts','SELECT') then return; end if;
  -- Sejak 6G.3: kunci QR tidak terbaca dan Host tidak bisa memakai fungsi layar.
  if to_regclass('public.studio_screens') is not null then
    if has_any_column_privilege('public.studio_screens','SELECT') then return; end if;
    begin
      perform * from public.flocktow_studio_display();
      return;
    exception when insufficient_privilege then null;
    end;
    begin
      perform * from public.flocktow_studio_screens(bisnis);
      return;
    exception when insufficient_privilege then null;
    end;
  end if;
  foreach tabel in array array[
    'businesses','business_members','products','stock_movements','sales_orders','sales_order_items',
    'import_settings','marketplace_stores','marketplace_reports','import_sessions','import_staging',
    'import_changes','import_examples','import_undos','marketplace_orders','marketplace_expenses',
    'marketplace_cash','import_batches','operating_expenses','operating_expense_changes',
    'operating_expense_entries','assets','asset_changes','host_attendance_changes','live_session_changes'
  ] loop
    -- Tabel yang belum dipasang dilewati.
    continue when to_regclass('public.'||tabel) is null;
    if has_table_privilege('public.'||tabel,'SELECT') then
      execute format('select exists(select from public.%I)',tabel) into bocor;
      if bocor then return; end if;
    elsif has_any_column_privilege('public.'||tabel,'SELECT') then return;
    end if;
  end loop;
  begin
    perform * from public.flocktow_host_accounts(bisnis);
    return;
  exception when insufficient_privilege then null;
  end;
  -- Sejak 6G.4: sesi live hanya milik sendiri. Riwayat perubahannya untuk Owner.
  if to_regclass('public.live_sessions') is not null then
    execute 'select count(*) from public.live_sessions' into sesi_live;
    execute 'select exists(select from public.live_sessions where (business_id,host_id)<>($1,$2))' into bocor using bisnis,tujuan;
    if bocor then return; end if;
  end if;
  if sesi_live<>(case when status='HOST_PRIBADI' then current_setting('flocktow.expected_lives')::bigint else 0 end) then return; end if;
  if status='HOST_PRIBADI' then
    sesuai := (select count(*)=1 and bool_and(host_id=tujuan and active and not must_change_password) from public.flocktow_host_profile())
      and (select count(*)=1 and bool_and((business_id,id)=(bisnis,tujuan)) from public.hosts)
      and (select count(*)=current_setting('flocktow.expected_shifts')::bigint and count(*)>0
        and bool_and((business_id,host_id)=(bisnis,tujuan)) from public.host_shifts)
      and (select count(*)=current_setting('flocktow.expected_records')::bigint
        and count(*) filter(where (business_id,host_id)<>(bisnis,tujuan))=0 from public.host_attendance);
    if sesuai is not true then return; end if;
  else
    if exists(select from public.hosts) or exists(select from public.host_shifts) or exists(select from public.host_attendance) then return; end if;
    if status in ('HOST_NONAKTIF','WAJIB_GANTI_SANDI') then
      if not exists(select from public.flocktow_host_profile() where host_id=tujuan and
        case when status='HOST_NONAKTIF' then not active else active and must_change_password end) then return; end if;
    elsif exists(select from public.flocktow_host_profile()) then return;
    end if;
  end if;
  -- Tanpa sesi, JWT lama juga harus kehilangan profil dan data pribadi.
  perform set_config('request.jwt.claims',jsonb_build_object('sub',auth.uid(),'role','authenticated')::text,true);
  if exists(select from public.flocktow_host_profile()) or exists(select from public.hosts)
    or exists(select from public.host_shifts) or exists(select from public.host_attendance) then return; end if;
  if to_regclass('public.live_sessions') is not null then
    execute 'select exists(select from public.live_sessions)' into bocor;
    if bocor then return; end if;
  end if;
  perform set_config('flocktow.host_check',status||'_OK',true);
exception when insufficient_privilege then
  perform set_config('flocktow.host_check','PERIKSA_IZIN_SELECT',true);
end $$;

select current_setting('flocktow.host_check') as status_host;
rollback;
