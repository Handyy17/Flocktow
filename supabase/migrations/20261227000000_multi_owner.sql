-- Multi-Owner, setelah 6C. Tidak menambahkan akun atau memberi akses ke siapa pun.
-- Audit 01/02 dan cadangkan dahulu. Jalankan utuh satu kali di SQL Editor.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog, public;

-- businesses.owner_id tetap sumber Owner utama. Satu akun tambahan hanya
-- boleh aktif di satu bisnis. Pencabutan mempertahankan riwayat akses.
create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  role text not null check (role = 'owner'),
  granted_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz check (revoked_at >= granted_at)
);
create unique index business_members_active_user on public.business_members(user_id) where revoked_at is null;
create index business_members_business on public.business_members(business_id);
alter table public.business_members enable row level security;
revoke all on public.business_members from public, anon, authenticated;
grant select on public.business_members to authenticated;
-- Supabase may grant all privileges on new public tables to the API by default.
do $$ begin
  if to_regrole('service_role') is not null then
    revoke all on public.business_members from service_role;
  end if;
end $$;

-- No input from the client. The table owner resolves the caller without
-- recursively invoking the businesses and business_members policies. Fail
-- closed if a manual edit outside the provisioning scripts creates ambiguity.
create function flocktow_private.owner_business() returns uuid
language sql stable security definer set search_path='' as $$
  select (array_agg(business_id))[1] from (
    select b.id as business_id from public.businesses b where b.owner_id = auth.uid()
    union all
    select m.business_id from public.business_members m
      where m.user_id = auth.uid() and m.role = 'owner' and m.revoked_at is null
  ) as memberships
  having count(*) = 1
$$;
revoke all on function flocktow_private.owner_business() from public, anon, authenticated;
-- RLS stores the function OID. No schema USAGE or public RPC is required.
grant execute on function flocktow_private.owner_business() to authenticated;
create policy member_read_self on public.business_members for select to authenticated
  using (user_id = (select auth.uid()) and role='owner' and revoked_at is null
    and business_id = (select flocktow_private.owner_business()));

-- SQL Editor only. SECURITY INVOKER: even an accidental EXECUTE grant
-- cannot turn application credentials into a membership administrator.
create function flocktow_private.set_owner_access(p_primary_uid uuid, p_member_uid uuid, p_action text)
returns text language plpgsql security invoker set search_path='' as $$
declare
  business uuid;
  previous uuid;
begin
  if p_primary_uid is null or p_member_uid is null or p_primary_uid = p_member_uid
     or p_primary_uid = '00000000-0000-0000-0000-000000000000'
     or p_member_uid = '00000000-0000-0000-0000-000000000000'
     or p_action is null or p_action not in ('tambah','cabut') then
    raise exception 'Isi UID Owner utama, UID akun tambahan yang berbeda, dan tindakan tambah/cabut.' using errcode='22023';
  end if;
  select b.id into business from public.businesses b where b.owner_id=p_primary_uid for update;
  if not found then raise exception 'UID pertama harus milik Owner utama.' using errcode='22023'; end if;

  if p_action='cabut' then
    update public.business_members set revoked_at=clock_timestamp()
    where business_id=business and user_id=p_member_uid and role='owner' and revoked_at is null;
    if found then return 'AKSES_DICABUT'; end if;
    return 'TIDAK_AKTIF_DI_BISNIS_INI';
  end if;

  perform 1 from auth.users u where u.id=p_member_uid and u.role='authenticated'
    and nullif(btrim(u.email),'') is not null and u.email_confirmed_at is not null
    and not coalesce(u.is_anonymous,false) and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now()) for update;
  if not found then
    raise exception 'Pilih akun Auth aktif dengan email terkonfirmasi.' using errcode='22023';
  end if;
  if exists(select from public.businesses where owner_id=p_member_uid) then
    raise exception 'Akun tambahan sudah menjadi Owner utama.' using errcode='23505';
  end if;
  select m.business_id into previous from public.business_members m
    where m.user_id=p_member_uid and m.revoked_at is null for update;
  if previous=business then return 'SUDAH_AKTIF'; end if;
  if previous is not null then
    raise exception 'Akun tambahan sudah aktif di bisnis lain.' using errcode='23505';
  end if;
  insert into public.business_members(business_id,user_id,role) values (business,p_member_uid,'owner');
  return 'OWNER_DITAMBAHKAN';
end $$;
revoke all on function flocktow_private.set_owner_access(uuid,uuid,text) from public, anon, authenticated;

-- Restrict the upgrade to the known 6C policies. Reuse their names, commands
-- and target role. The five security_invoker views inherit these policies.
do $$
declare
  t text;
  policy_name text;
  expected text;
  tables constant text[] := array[
    'businesses','products','stock_movements','sales_orders','sales_order_items',
    'import_settings','marketplace_stores','marketplace_reports','import_sessions',
    'import_staging','import_changes','import_examples','import_undos',
    'operating_expenses','operating_expense_changes','assets','asset_changes',
    'hosts','host_shifts','host_attendance','host_attendance_changes'
  ];
begin
  if has_schema_privilege('anon','flocktow_private','USAGE')
     or has_schema_privilege('authenticated','flocktow_private','USAGE') then
    raise exception 'Izin skema privat tidak sesuai. Periksa audit 01.';
  end if;
  if (select count(*) from pg_policies where schemaname='public' and tablename=any(tables)) <> 22 then
    raise exception 'Jumlah policy berbeda dari 6C. Periksa audit 01.';
  end if;
  foreach t in array tables loop
    policy_name := case t
      when 'businesses' then 'flocktow_owner_read_business'
      when 'products' then 'flocktow_owner_read_products'
      when 'stock_movements' then 'flocktow_owner_read_movements'
      when 'sales_orders' then 'sales_owner_read'
      when 'sales_order_items' then 'sales_items_owner_read'
      else 'owner_read' end;
    expected := case when t='businesses' then '(owner_id = ( SELECT auth.uid() AS uid))'
      else format('(EXISTS ( SELECT %sFROM businesses b WHERE ((b.id = %I.business_id) AND (b.owner_id = ( SELECT auth.uid() AS uid)))))',
        case when t in ('products','stock_movements') then '1 ' else '' end,t) end;
    if not exists(select from pg_class where oid=to_regclass('public.'||t) and relrowsecurity and not relforcerowsecurity)
      or not exists(select from pg_policies where schemaname='public' and tablename=t and policyname=policy_name
        and cmd='SELECT' and roles='{authenticated}' and permissive='PERMISSIVE'
        and regexp_replace(qual,'[[:space:]]+',' ','g')=expected)
      or (t='products' and not exists(select from pg_policies where schemaname='public' and tablename=t
        and policyname='flocktow_owner_edit_product_master' and cmd='UPDATE' and roles='{authenticated}'
        and permissive='PERMISSIVE' and qual=with_check and regexp_replace(qual,'[[:space:]]+',' ','g')=expected)) then
      raise exception 'RLS tidak sesuai skema 6C: %. Periksa audit 01.', t;
    end if;
    if t not in ('import_sessions','import_staging') then
      execute format('alter policy %I on public.%I using (%I = (select flocktow_private.owner_business()))',
        policy_name,t,case when t='businesses' then 'id' else 'business_id' end);
    end if;
  end loop;
end $$;
alter policy flocktow_owner_edit_product_master on public.products
  using (business_id = (select flocktow_private.owner_business()))
  with check (business_id = (select flocktow_private.owner_business()));
-- Only committed imports enter shared history. Drafts stay with the uploader.
alter policy owner_read on public.import_sessions using (
  business_id = (select flocktow_private.owner_business())
  and (actor = (select auth.uid()) or committed_at is not null)
);
alter policy owner_read on public.import_staging using (
  business_id = (select flocktow_private.owner_business())
  and exists (select from public.import_sessions s where s.business_id=import_staging.business_id
    and s.id=import_staging.session_id and s.actor = (select auth.uid()))
);

-- The 14 public RPCs authorize through these seven definitions. Preserve their
-- signatures, locks, audit actors, import session checks and grants. Never
-- rewrite a drifted function: compare the complete 6C definition (LF) first.
do $$
declare
  f record;
  definition text;
begin
  for f in select * from (values
    ('public.flocktow_create_product(uuid,text,text,text,text,text,text,text,text,integer,integer,numeric,numeric)',
     '8c836921bcc793782f37808a1ba130e5','b.owner_id = v_user','b.id = flocktow_private.owner_business()'),
    ('public.flocktow_change_stock(uuid,integer,text,text,text)',
     'e0267fad9f81fffd53339f319d39bbe1','b.owner_id = v_user','b.id = flocktow_private.owner_business()'),
    ('flocktow_private.write_sale(uuid,uuid,uuid,integer,jsonb,boolean)',
     '77a0520d7ccb8b554917a34b2a466717','owner_id = actor','id = flocktow_private.owner_business()'),
    ('flocktow_private.import_owner(uuid)',
     '31ddf3191933fc6b7dedbfdd68754762','m.owner_id=auth.uid()','m.id=flocktow_private.owner_business()'),
    ('public.flocktow_save_expense(uuid,jsonb)',
     '23acc9e37e01fd446bea459c16c4c8aa','b.owner_id=actor','b.id=flocktow_private.owner_business()'),
    ('public.flocktow_save_asset(uuid,jsonb)',
     '7ac68bc830e210e95c57dc0e3c50785f','b.owner_id=caller','b.id=flocktow_private.owner_business()'),
    ('public.flocktow_save_attendance(uuid,jsonb)',
     '76f40a51dc9d0ffb5d065d8406885be9','b.owner_id=caller','b.id=flocktow_private.owner_business()')
  ) as rules(signature,fingerprint,old_check,new_check) loop
    definition := replace(pg_get_functiondef(to_regprocedure(f.signature)), E'\r\n', E'\n');
    if md5(definition) is distinct from f.fingerprint
       or cardinality(string_to_array(definition,f.old_check)) <> 2 then
      raise exception 'Definisi berbeda dari migrasi 6C: %. Hentikan dan periksa audit 01.', f.signature;
    end if;
    definition := replace(definition,f.old_check,f.new_check);
    -- A UUID retry belongs to its creator, even within a shared business.
    if f.signature like 'flocktow_private.write_sale(%' then
      definition := replace(definition,'if sale.request_hash is distinct from fingerprint',
        'if sale.created_by <> actor or sale.request_hash is distinct from fingerprint');
    elsif f.signature='public.flocktow_save_expense(uuid,jsonb)' then
      definition := replace(definition,'if row.request_payload is distinct from payload',
        'if row.created_by <> actor or row.request_payload is distinct from payload');
    end if;
    execute definition;
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;
