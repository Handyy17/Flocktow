-- Sesudah 6G.3 atau 6G.4, isi UID Auth akun Layar QR uji di SQL Editor (jangan gunakan email).
-- Hanya mengembalikan satu kode status. Tidak membuat sesi, mengubah data atau
-- menampilkan kode QR.
begin transaction isolation level repeatable read read only;
set local statement_timeout = '20s';

do $$
declare
  akun uuid := null; -- ganti null dengan 'UID_LAYAR_UJI'
  sesi uuid;
  layar record;
  status text;
begin
  if akun is null then
    perform set_config('flocktow.screen_check','ISI_UID_LAYAR_UJI',true);
    return;
  end if;
  select a.business_id, a.revoked_at is not null or s.revoked_at is not null as dicabut,
      u.deleted_at is not null or u.banned_until > now() as ditutup
    into layar from public.host_accounts a
    join public.studio_screens s on (s.business_id,s.id)=(a.business_id,a.screen_id)
    join auth.users u on u.id=a.user_id where a.user_id=akun;
  if not found then
    perform set_config('flocktow.screen_check','AKUN_LAYAR_TIDAK_DITEMUKAN',true);
    return;
  end if;
  select id into sesi from auth.sessions where user_id=akun order by created_at desc limit 1;
  status := case
    when layar.dicabut then 'AKSES_DICABUT'
    when layar.ditutup then 'AUTH_DITUTUP'
    when sesi is null then 'TANPA_SESI'
    else 'LAYAR_QR' end;
  perform set_config('flocktow.screen_check',status,true);
  perform set_config('flocktow.expected_business',layar.business_id::text,true);
  perform set_config('request.jwt.claim.sub',akun::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',akun,'role','authenticated','session_id',sesi)::text,true);
end $$;

set local role authenticated;
do $$
declare
  status text := current_setting('flocktow.screen_check');
  tabel text;
  bocor boolean;
begin
  if status in ('ISI_UID_LAYAR_UJI','AKUN_LAYAR_TIDAK_DITEMUKAN') then return; end if;
  perform set_config('flocktow.screen_check','ISOLASI_GAGAL',true);
  if has_any_column_privilege('public.host_accounts','SELECT')
    or has_any_column_privilege('public.studio_screens','SELECT') then return; end if;
  foreach tabel in array array[
    'businesses','business_members','products','stock_movements','sales_orders','sales_order_items',
    'import_settings','marketplace_stores','marketplace_reports','import_sessions','import_staging',
    'import_changes','import_examples','import_undos','marketplace_orders','marketplace_expenses',
    'marketplace_cash','import_batches','operating_expenses','operating_expense_changes',
    'operating_expense_entries','assets','asset_changes','hosts','host_shifts','host_attendance',
    'host_attendance_changes','live_sessions','live_session_changes'
  ] loop
    -- Tabel yang belum dipasang dilewati.
    continue when to_regclass('public.'||tabel) is null;
    if has_table_privilege('public.'||tabel,'SELECT') then
      execute format('select exists(select from public.%I)',tabel) into bocor;
      if bocor then return; end if;
    elsif has_any_column_privilege('public.'||tabel,'SELECT') then return;
    end if;
  end loop;
  if exists(select from public.flocktow_host_profile()) then return; end if;
  begin
    perform * from public.flocktow_studio_screens(current_setting('flocktow.expected_business')::uuid);
    return;
  exception when insufficient_privilege then null;
  end;
  -- Kode hanya untuk layar aktif dengan sesi yang masih hidup.
  if status='LAYAR_QR' then
    if (select count(*) from public.flocktow_studio_display())<>1 then return; end if;
  else
    begin
      perform * from public.flocktow_studio_display();
      return;
    exception when insufficient_privilege then null;
    end;
  end if;
  -- Tanpa ID sesi, JWT lama tidak boleh mendapat kode.
  perform set_config('request.jwt.claims',jsonb_build_object('sub',auth.uid(),'role','authenticated')::text,true);
  begin
    perform * from public.flocktow_studio_display();
    return;
  exception when insufficient_privilege then null;
  end;
  perform set_config('flocktow.screen_check',status||'_OK',true);
exception when insufficient_privilege then
  perform set_config('flocktow.screen_check','PERIKSA_IZIN_SELECT',true);
end $$;

select current_setting('flocktow.screen_check') as status_layar;
rollback;
