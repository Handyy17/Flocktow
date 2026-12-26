-- Di SQL Editor, isi variabel akun dengan UID Auth yang hendak diperiksa.
-- Jika dibiarkan null, hanya menguji login terakhir di seluruh proyek.
-- Hasil ini tidak boleh digunakan untuk mengalihkan kepemilikan bisnis.
-- Tidak membuat bisnis, mengubah Owner, menulis tabel, atau mengubah policy.
-- Yang dikembalikan hanya kode status. Semua pengaturan berlaku lokal.
begin transaction isolation level repeatable read read only;
set local statement_timeout = '15s';

do $$
declare
  akun uuid := null; -- opsional: ganti null dengan 'UID_DARI_AUTHENTICATION'
  terakhir timestamptz;
  tujuan uuid;
  tambahan boolean := false;
  jumlah integer;
  status text;
begin
  if akun is null then
    select u.id,u.last_sign_in_at into akun,terakhir from auth.users u
    where u.last_sign_in_at is not null order by u.last_sign_in_at desc limit 1;
  end if;
  select id into tujuan from public.businesses where owner_id=akun;
  select count(*) into jumlah from public.businesses where owner_id=akun;
  if to_regclass('public.business_members') is not null then
    select jumlah+count(*) into jumlah from public.business_members
      where user_id=akun and role='owner' and revoked_at is null;
    if tujuan is null then
      select business_id into tujuan from public.business_members
        where user_id=akun and role='owner' and revoked_at is null;
      tambahan := tujuan is not null;
    end if;
  end if;

  status := case
    when akun is null then 'BELUM_ADA_LOGIN'
    when not exists(select from auth.users u where u.id=akun) then 'AKUN_TIDAK_DITEMUKAN'
    when exists(select from auth.users u where u.last_sign_in_at=terakhir and u.id<>akun) then 'LOGIN_BERSAMAAN'
    when not exists (select from public.businesses) then 'BISNIS_KOSONG'
    when jumlah > 1 then 'BISNIS_GANDA'
    when not has_table_privilege('authenticated','public.businesses','SELECT') then 'SELECT_DITOLAK'
    when not (select relrowsecurity from pg_class where oid='public.businesses'::regclass) then 'RLS_NONAKTIF'
    when exists(select from pg_class where oid=to_regclass('public.business_members') and not relrowsecurity) then 'RLS_NONAKTIF'
    else 'UJI_RLS'
  end;
  perform set_config('flocktow.owner_check',status,true);
  if status = 'UJI_RLS' then
    -- SQL Editor biasanya tidak memiliki JWT aplikasi. Simulasikan hanya
    -- klaim yang dibutuhkan policy Owner di transaksi baca-saja ini.
    perform set_config('request.jwt.claim.sub',akun::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',akun,'role','authenticated')::text,true);
    perform set_config('flocktow.target',coalesce(tujuan::text,''),true);
    perform set_config('flocktow.member',tambahan::text,true);
    perform set_config('flocktow.unlinked',case when terakhir is null then 'AKUN_BUKAN_OWNER'
      else 'LOGIN_TERAKHIR_BUKAN_OWNER' end,true);
  end if;
end $$;

set local role authenticated;
do $$
declare
  terlihat integer;
  sesuai integer;
  tujuan uuid;
  tambahan boolean;
  anggota integer := 0;
begin
  if current_setting('flocktow.owner_check') <> 'UJI_RLS' then return; end if;
  tujuan := nullif(current_setting('flocktow.target'),'')::uuid;
  tambahan := current_setting('flocktow.member')::boolean;
  select count(*),count(*) filter (where b.id=tujuan and (tambahan or b.owner_id=auth.uid()))
    into terlihat,sesuai from public.businesses b;
  if to_regclass('public.business_members') is not null then
    select count(*) into anggota from public.business_members;
    if tambahan and not exists(select from public.business_members where business_id=tujuan
       and user_id=auth.uid() and role='owner' and revoked_at is null) then sesuai := 0; end if;
  end if;
  -- Akun tanpa akses, termasuk yang baru dicabut, harus melihat nol baris.
  perform set_config('flocktow.owner_check',case
    when tujuan is null and (terlihat <> 0 or anggota <> 0) then 'RLS_TIDAK_SESUAI'
    when tujuan is null then current_setting('flocktow.unlinked')
    when terlihat = 0 then 'RLS_MENOLAK'
    when terlihat <> 1 or sesuai <> 1 or anggota <> tambahan::integer then 'RLS_TIDAK_SESUAI'
    when tambahan then 'AKSES_OWNER_TAMBAHAN_OK'
    else 'AKSES_OK'
  end,true);
exception when insufficient_privilege then
  perform set_config('flocktow.owner_check','SELECT_DITOLAK',true);
end $$;
select current_setting('flocktow.owner_check') as status_owner;
rollback;
