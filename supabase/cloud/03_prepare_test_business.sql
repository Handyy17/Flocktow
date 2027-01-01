-- Opsional; MENULIS data. Jalankan setelah skema Tahap 5 diverifikasi dan
-- pemilik menyetujui penyiapan akun uji pada proyek Cloud yang sama.
-- Buat akun flocktow-dev@example.invalid melalui Auth > Users > Add user
-- (email confirmed), password khusus milik pengguna. Isi UUID akun itu saja.
-- Tidak memakai seed.sql, UUID fixture lama, produk, transaksi atau mutasi.
begin;
do $$
declare
  test_owner uuid := '00000000-0000-0000-0000-000000000000'; -- ganti UUID akun uji
  business uuid;
  title text;
begin
  if to_regclass('public.import_undos') is null or
    to_regprocedure('public.flocktow_undo_import(uuid,uuid,boolean,text)') is null then
    raise exception 'Lengkapi dan verifikasi skema Tahap 5 terlebih dahulu.';
  end if;
  perform 1 from auth.users where id=test_owner for update;
  if not exists(select from auth.users where id=test_owner
    and lower(email)='flocktow-dev@example.invalid' and email_confirmed_at is not null) then
    raise exception 'Isi UUID akun uji terkonfirmasi flocktow-dev@example.invalid.';
  end if;
  if exists(select from auth.users where id=test_owner and raw_app_meta_data ? 'flocktow_host') then
    raise exception 'Gunakan akun Owner uji terpisah dari akun Host.';
  end if;
  if to_regclass('public.host_accounts') is not null then
    if exists(select from public.host_accounts where user_id=test_owner) then
      raise exception 'Akun Host tidak dapat menjadi Owner uji.';
    end if;
  end if;
  if to_regclass('public.business_members') is not null then
    if exists(select from public.business_members where user_id=test_owner and revoked_at is null) then
      raise exception 'Akun ini sudah menjadi Owner tambahan. Gunakan akun uji terpisah.';
    end if;
  end if;
  select id,name into business,title from public.businesses where owner_id=test_owner for update;
  if business is not null and title<>'Flocktow Development (sintetis)' then
    raise exception 'Akun uji sudah memiliki bisnis berbeda. Tidak ada perubahan.';
  end if;
  if business is null then
    insert into public.businesses(owner_id,name) values(test_owner,'Flocktow Development (sintetis)') returning id into business;
  end if;
  insert into public.import_settings(business_id) values(business) on conflict(business_id) do nothing;
  insert into public.marketplace_stores(business_id,platform,name)
    select business,v.platform,v.name from (values('Shopee','Shopee Uji'),('TikTok','TikTok Uji')) v(platform,name)
    where not exists(select from public.marketplace_stores s where s.business_id=business and s.platform=v.platform and s.name=v.name);
end $$;
commit;
