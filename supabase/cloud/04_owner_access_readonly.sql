-- Masuk ulang di Next.js lalu jalankan seluruh berkas ini tanpa mengeditnya
-- di SQL Editor proyek Flocktow lama. Hanya menguji akun yang terakhir masuk.
-- Pada proyek multiakun, login lain dapat mengubah akun yang diperiksa.
-- Hasil ini tidak boleh digunakan untuk mengalihkan kepemilikan bisnis.
-- Tidak membuat bisnis, mengubah Owner, menulis tabel, atau mengubah policy.
-- Yang dikembalikan hanya kode status. Semua pengaturan berlaku lokal.
begin transaction isolation level repeatable read read only;
set local statement_timeout = '15s';

do $$
declare
  akun uuid;
  terakhir timestamptz;
  status text;
begin
  select u.id,u.last_sign_in_at into akun,terakhir from auth.users u
  where u.last_sign_in_at is not null order by u.last_sign_in_at desc limit 1;

  status := case
    when akun is null then 'BELUM_ADA_LOGIN'
    when exists(select from auth.users u where u.last_sign_in_at=terakhir and u.id<>akun) then 'LOGIN_BERSAMAAN'
    when not exists (select from public.businesses) then 'BISNIS_KOSONG'
    when not exists (select from public.businesses b where b.owner_id = akun) then 'LOGIN_TERAKHIR_BUKAN_OWNER'
    when (select count(*) from public.businesses b where b.owner_id = akun) > 1 then 'BISNIS_GANDA'
    when not has_table_privilege('authenticated','public.businesses','SELECT') then 'SELECT_DITOLAK'
    when not (select relrowsecurity from pg_class where oid='public.businesses'::regclass) then 'RLS_NONAKTIF'
    else 'UJI_RLS'
  end;
  perform set_config('flocktow.owner_check',status,true);
  if status = 'UJI_RLS' then
    -- SQL Editor biasanya tidak memiliki JWT aplikasi. Simulasikan hanya
    -- klaim yang dibutuhkan policy Owner di transaksi baca-saja ini.
    perform set_config('request.jwt.claim.sub',akun::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',akun,'role','authenticated')::text,true);
  end if;
end $$;

set local role authenticated;
do $$
declare
  terlihat integer;
  sesuai integer;
begin
  if current_setting('flocktow.owner_check') <> 'UJI_RLS' then return; end if;
  select count(*),count(*) filter (where b.owner_id = auth.uid())
    into terlihat,sesuai from public.businesses b;
  perform set_config('flocktow.owner_check',case
    when terlihat = 0 then 'RLS_MENOLAK'
    when terlihat <> 1 or sesuai <> 1 then 'RLS_TIDAK_SESUAI'
    else 'AKSES_OK'
  end,true);
exception when insufficient_privilege then
  perform set_config('flocktow.owner_check','SELECT_DITOLAK',true);
end $$;
select current_setting('flocktow.owner_check') as status_owner;
rollback;
