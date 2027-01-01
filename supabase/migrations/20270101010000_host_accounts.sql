-- Tahap 6G.2, setelah multi_shift. Akun masuk untuk Host, terpisah dari Owner.
-- Audit 01 dan cadangkan dahulu. Jalankan utuh satu kali di SQL Editor.
-- Tidak membuat akun Auth dan tidak mengubah jadwal atau catatan absensi.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog, public;

-- Never build on a drifted definition. This also rejects a second installation.
do $$
declare
  f record;
begin
  for f in select * from (values
    ('public.flocktow_save_attendance(uuid,jsonb)','d8e3b02b198e3772aaf51e6ce89db7e5'),
    ('flocktow_private.owner_business()','1c2a0a7a9f209bde17e67369d6926a28'),
    ('flocktow_private.set_owner_access(uuid,uuid,text)','1bf011fbe83c47df144a9fa6105899e2')
  ) as known(signature,fingerprint) loop
    if md5(replace(pg_get_functiondef(to_regprocedure(f.signature)),E'\r\n',E'\n')) is distinct from f.fingerprint then
      raise exception 'Definisi tidak cocok dengan audit 6G.1: %. Periksa audit 01 sebelum melanjutkan.', f.signature;
    end if;
  end loop;
  -- Host access relies on these parts of Supabase Auth. Fail here instead of on
  -- the first Host login when this project cannot read them.
  perform encrypted_password,raw_app_meta_data,deleted_at,banned_until,last_sign_in_at from auth.users limit 1;
  perform id,user_id from auth.sessions limit 1;
  perform auth.jwt();
end $$;

-- One login per active host. Only this link opens Host data, never the Auth
-- account or its email alone. Revoked rows stay as history. The mark is a
-- SHA-256 of the Auth hash of the password the Owner handed over: while both
-- still match, the Host has not chosen a password and cannot read any data.
create table public.host_accounts (
  user_id uuid primary key references auth.users(id) on delete restrict,
  business_id uuid not null,
  host_id uuid not null,
  temporary_password_mark text not null check (temporary_password_mark ~ '^[0-9a-f]{64}$'),
  -- A new revision on every creation and completed reset. It identifies what
  -- the Owner saw without sending an Auth user ID to the browser.
  revision uuid not null,
  reset_request uuid,
  reset_actor uuid,
  reset_started_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz check (revoked_at >= created_at),
  check (num_nonnulls(reset_request,reset_actor,reset_started_at) in (0,3)),
  foreign key (business_id,host_id) references public.hosts(business_id,id) on delete restrict
);
create unique index host_accounts_active_host on public.host_accounts(business_id,host_id) where revoked_at is null;
-- No policy and no grant: reachable only through the functions below.
alter table public.host_accounts enable row level security;
revoke all on public.host_accounts from public, anon, authenticated;

create function flocktow_private.password_mark(p_hash text) returns text
language sql stable strict set search_path='' as $$
  select encode(sha256(convert_to(nullif(p_hash,''),'UTF8')),'hex')
$$;

-- Who is calling, and may they continue. An access token stays valid for up to
-- an hour after a sign-out or password reset, so its session must still exist.
create function public.flocktow_host_profile()
returns table(host_id uuid, name text, active boolean, must_change_password boolean)
language sql stable security definer set search_path='' as $$
  select h.id, h.name, h.active,
    coalesce(flocktow_private.password_mark(u.encrypted_password) = a.temporary_password_mark, true)
  from public.host_accounts a
  join public.hosts h on h.business_id = a.business_id and h.id = a.host_id
  join auth.users u on u.id = a.user_id
  where a.user_id = auth.uid() and a.revoked_at is null and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now())
    -- Auth and PostgREST are separate transactions. A reset interrupted after
    -- Auth must never look like the Host chose a personal password.
    and coalesce(u.raw_app_meta_data->>'flocktow_reset',a.revision::text) = a.revision::text
    and exists (select from auth.sessions s where s.user_id = a.user_id and s.id::text = auth.jwt()->>'session_id')
$$;

-- The only gate for Host reads. It is separate from owner_business(), which
-- keeps returning null for a Host and so keeps every Owner policy and RPC shut.
create function flocktow_private.host_account() returns uuid
language sql stable security definer set search_path='' as $$
  select p.host_id from public.flocktow_host_profile() p where p.active and not p.must_change_password
$$;

create policy host_read_self on public.hosts for select to authenticated
  using (id = (select flocktow_private.host_account()));
create policy host_read_self on public.host_shifts for select to authenticated
  using (host_id = (select flocktow_private.host_account()));
create policy host_read_self on public.host_attendance for select to authenticated
  using (host_id = (select flocktow_private.host_account()));

-- For Kelola Host. Never returns the mark or anything else about the password.
create function public.flocktow_host_accounts(p_business_id uuid)
returns table(host_id uuid, user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz,
  must_change_password boolean, revision uuid, reset_pending boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not coalesce(p_business_id = flocktow_private.owner_business(), false) then
    raise exception 'Akses ditolak.' using errcode='42501';
  end if;
  return query select a.host_id, a.user_id, u.email::text, a.created_at, u.last_sign_in_at,
      coalesce(flocktow_private.password_mark(u.encrypted_password) = a.temporary_password_mark, true), a.revision,
      a.reset_request is not null or coalesce(u.raw_app_meta_data->>'flocktow_reset',a.revision::text) <> a.revision::text
    from public.host_accounts a join auth.users u on u.id = a.user_id
    where a.business_id = p_business_id and a.revoked_at is null
    order by a.created_at, a.user_id;
end $$;

-- An Auth account made for this business that opens nothing: its creation or
-- revocation was interrupted halfway and its email is still taken. Any other
-- account is never reported, not even that it exists.
create function public.flocktow_host_leftover(p_business_id uuid, p_email text)
returns table(user_id uuid, revoked boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not coalesce(p_business_id = flocktow_private.owner_business(), false) then
    raise exception 'Akses ditolak.' using errcode='42501';
  end if;
  return query select u.id, a.user_id is not null
    from auth.users u left join public.host_accounts a on a.user_id = u.id
    where u.email = lower(btrim(p_email)) and u.deleted_at is null
      and u.raw_app_meta_data->>'flocktow_business' = p_business_id::text
      and u.raw_app_meta_data ? 'flocktow_host'
      and not exists(select from public.businesses b where b.owner_id=u.id)
      and not exists(select from public.business_members m where m.user_id=u.id)
      and (a.user_id is null or (a.business_id=p_business_id and a.revoked_at is not null));
end $$;

-- The receipts of 6C now also record who managed which account.
alter table public.host_attendance_changes
  drop constraint host_attendance_changes_action_check,
  add constraint host_attendance_changes_action_check check (action in
    ('createHost','editHost','record','correct','createAccount','resetPassword','revokeAccount'));

-- Only a reset needs a reservation across the two calls to Auth and PostgREST.
-- Creation has the unique active link; revocation closes access before Auth.
create function public.flocktow_save_host_account(p_business_id uuid,p_command jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  op text := p_command->>'kind';
  keys text[] := array['kind','request','hostId','userId'];
  request_key uuid;
  member uuid;
  receipt public.host_attendance_changes%rowtype;
  profile public.hosts%rowtype;
  account public.host_accounts%rowtype;
  mark text;
  auth_reset text;
begin
  -- The same business lock as every attendance write.
  perform 1 from public.businesses b where b.id=p_business_id and b.id=flocktow_private.owner_business() for update;
  if not found then raise exception 'Akses ditolak.' using errcode='42501'; end if;
  if jsonb_typeof(p_command) is distinct from 'object' or op is null or op not in ('createAccount','beginReset','resetPassword','revokeAccount') then
    raise exception 'Perintah tidak valid.' using errcode='22023';
  end if;
  if op <> 'createAccount' then keys := array_append(keys,'revision'); end if;
  if not (p_command ?& keys) or p_command-keys <> '{}'::jsonb
     or exists(select from jsonb_each(p_command) f where jsonb_typeof(f.value)<>'string') then
    raise exception 'Kolom perintah tidak valid.' using errcode='22023';
  end if;
  request_key := (p_command->>'request')::uuid;
  member := (p_command->>'userId')::uuid;
  select * into receipt from public.host_attendance_changes where business_id=p_business_id and request_id=request_key;
  if found then
    if receipt.actor<>caller or receipt.command is distinct from p_command then
      raise exception 'Permintaan sudah digunakan.' using errcode='23505';
    end if;
    if op<>'revokeAccount' and not exists(select from public.host_accounts
      where user_id=member and revision=request_key and revoked_at is null and reset_request is null) then
      raise exception 'Akun Host berubah.' using errcode='40001';
    end if;
    return member;
  end if;
  select * into profile from public.hosts where business_id=p_business_id and id=(p_command->>'hostId')::uuid;
  if not found then raise exception 'Akses host ditolak.' using errcode='42501'; end if;

  if op='createAccount' then
    if not profile.active then raise exception 'Host nonaktif.' using errcode='22023'; end if;
    -- Only the server holding the secret key writes app_metadata, for a login it
    -- has just created for this host. Without this check an Owner could link any
    -- account in the project and then reset its password.
    select flocktow_private.password_mark(u.encrypted_password) into mark from auth.users u
      where u.id=member and u.role='authenticated' and u.email_confirmed_at is not null
        and u.deleted_at is null and not coalesce(u.is_anonymous,false)
        and (u.banned_until is null or u.banned_until<=now())
        and u.raw_app_meta_data->>'flocktow_business'=p_business_id::text
        and u.raw_app_meta_data->>'flocktow_host'=profile.id::text;
    if mark is null or exists(select from public.businesses b where b.owner_id=member)
       or exists(select from public.business_members m where m.user_id=member) then
      raise exception 'Akun tidak dibuat untuk host ini.' using errcode='42501';
    end if;
    insert into public.host_accounts(user_id,business_id,host_id,temporary_password_mark,revision)
      values(member,p_business_id,profile.id,mark,request_key) returning * into account;
  else
    select * into account from public.host_accounts
      where user_id=member and business_id=p_business_id and host_id=profile.id and revoked_at is null
        and revision=(p_command->>'revision')::uuid for update;
    if not found then raise exception 'Akun Host berubah.' using errcode='40001'; end if;
    if op='revokeAccount' then
      update public.host_accounts set revoked_at=clock_timestamp(),reset_request=null,reset_started_at=null,reset_actor=null
        where user_id=member returning * into account;
    elsif op='beginReset' then
      -- The retry of a lost response must not extend the reservation. A dead
      -- worker can be replaced after a minute (Auth timeout: 12 seconds).
      if account.reset_request=request_key and account.reset_actor=caller then return member; end if;
      if account.reset_started_at > clock_timestamp()-interval '1 minute' then
        raise exception 'Penggantian kata sandi sedang berlangsung.' using errcode='55P03';
      end if;
      update public.host_accounts set reset_request=request_key,reset_started_at=clock_timestamp(),reset_actor=caller
        where user_id=member;
      return member;
    else
      if account.reset_request is distinct from request_key or account.reset_actor is distinct from caller then
        raise exception 'Penggantian kata sandi berubah.' using errcode='40001';
      end if;
      select flocktow_private.password_mark(u.encrypted_password),u.raw_app_meta_data->>'flocktow_reset'
        into mark,auth_reset from auth.users u where u.id=member and u.deleted_at is null;
      if mark is null or auth_reset is distinct from request_key::text then
        -- No confirmed password change. Release the reservation without a
        -- successful receipt. A late Auth update still fails the profile check.
        update public.host_accounts set reset_request=null,reset_started_at=null,reset_actor=null where user_id=member;
        return null;
      end if;
      update public.host_accounts set temporary_password_mark=mark,revision=request_key,
        reset_request=null,reset_started_at=null,reset_actor=null where user_id=member returning * into account;
    end if;
  end if;
  insert into public.host_attendance_changes(business_id,host_id,actor,action,request_id,command,after_data)
    values(p_business_id,profile.id,caller,op,request_key,p_command,
      to_jsonb(account)-array['temporary_password_mark','reset_request','reset_started_at','reset_actor']);
  return member;
end $$;

-- A login made for a Host never becomes an Owner by pasting the wrong UID.
do $$
declare
  definition constant text := replace(pg_get_functiondef('flocktow_private.set_owner_access(uuid,uuid,text)'::regprocedure),E'\r\n',E'\n');
  anchor constant text := '  if exists(select from public.businesses where owner_id=p_member_uid) then';
begin
  if cardinality(string_to_array(definition,anchor)) <> 2 then
    raise exception 'Definisi set_owner_access tidak sesuai. Periksa audit 01.';
  end if;
  execute replace(definition,anchor,$guard$  if exists(select from public.host_accounts where user_id=p_member_uid)
     or exists(select from auth.users where id=p_member_uid and raw_app_meta_data ? 'flocktow_host') then
    raise exception 'Akun Host tidak dapat menjadi Owner.' using errcode='22023';
  end if;
$guard$||anchor);
end $$;

revoke all on function flocktow_private.password_mark(text), flocktow_private.host_account(),
  public.flocktow_host_profile(), public.flocktow_host_accounts(uuid), public.flocktow_host_leftover(uuid,text),
  public.flocktow_save_host_account(uuid,jsonb) from public, anon, authenticated;
grant execute on function flocktow_private.host_account(),
  public.flocktow_host_profile(), public.flocktow_host_accounts(uuid), public.flocktow_host_leftover(uuid,text),
  public.flocktow_save_host_account(uuid,jsonb) to authenticated;
-- The secret key only manages Supabase Auth. Supabase may grant it new public
-- objects by default.
do $$ begin
  if to_regrole('service_role') is not null then
    revoke all on public.host_accounts from service_role;
    revoke all on function public.flocktow_host_profile(), public.flocktow_host_accounts(uuid),
      public.flocktow_host_leftover(uuid,text), public.flocktow_save_host_account(uuid,jsonb) from service_role;
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
