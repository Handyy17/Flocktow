-- Tahap 6G.3, setelah host_accounts. Absensi mandiri Host dan QR studio.
-- Audit 01 dan cadangkan dahulu. Jalankan utuh satu kali di SQL Editor,
-- bersamaan dengan kode aplikasi 6G.3. Tidak membuat akun Auth dan tidak
-- mengubah jadwal atau catatan absensi yang sudah ada.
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
    ('public.flocktow_host_accounts(uuid)','b237cc20948e72cf6875ab7df9de4b42'),
    ('public.flocktow_host_leftover(uuid,text)','9b41cbb6e84a9efec9a0f61ed248dd10'),
    ('flocktow_private.set_owner_access(uuid,uuid,text)','188d48637dd1b0f20da4c6f738d50f9b')
  ) as known(signature,fingerprint) loop
    if md5(replace(pg_get_functiondef(to_regprocedure(f.signature)),E'\r\n',E'\n')) is distinct from f.fingerprint then
      raise exception 'Definisi tidak cocok dengan audit 6G.2: %. Periksa audit 01 sebelum melanjutkan.', f.signature;
    end if;
  end loop;
  -- QR codes are signed inside the database. pgcrypto ships with Supabase.
  if to_regprocedure('extensions.hmac(bytea,bytea,text)') is null or to_regprocedure('extensions.gen_random_bytes(integer)') is null then
    raise exception 'Ekstensi pgcrypto belum tersedia di skema extensions.';
  end if;
end $$;

-- One row per studio device that shows the QR. The signing key never leaves the
-- database: no grant, no policy, and no function returns it.
create table public.studio_screens (
  id uuid primary key,
  business_id uuid not null references public.businesses,
  name text not null check (length(name) between 1 and 60 and name ~ '[^[:space:]]'),
  qr_key bytea not null default extensions.gen_random_bytes(32) check (length(qr_key)=32),
  created_by uuid not null references auth.users,
  created_at timestamptz not null default clock_timestamp(),
  revoked_by uuid references auth.users,
  revoked_at timestamptz,
  check ((revoked_at is null) = (revoked_by is null)),
  unique (business_id,id)
);
create unique index studio_screens_name on public.studio_screens(business_id,lower(btrim(name))) where revoked_at is null;
alter table public.studio_screens enable row level security;
revoke all on public.studio_screens from public, anon, authenticated;

-- A screen signs in like a Host, but belongs to no host. Neither one is an Owner.
alter table public.host_accounts
  alter column host_id drop not null,
  add column screen_id uuid,
  add constraint host_accounts_subject_check check (num_nonnulls(host_id,screen_id)=1),
  add constraint host_accounts_screen_fkey foreign key (business_id,screen_id)
    references public.studio_screens(business_id,id) on delete restrict;
create unique index host_accounts_active_screen on public.host_accounts(business_id,screen_id) where revoked_at is null;

-- Self attendance joins the same receipts. Only a check-in that fills the
-- Owner's "Belum Hadir" has something to keep from before.
alter table public.host_attendance_changes
  drop constraint host_attendance_changes_action_check,
  add constraint host_attendance_changes_action_check check (action in
    ('createHost','editHost','record','correct','createAccount','resetPassword','revokeAccount','checkIn','checkOut')),
  drop constraint host_attendance_changes_check,
  add constraint host_attendance_changes_check check
    ((action in ('record','correct','checkIn','checkOut')) = (attendance_id is not null)),
  drop constraint host_attendance_changes_check1,
  add constraint host_attendance_changes_check1 check
    (action='checkIn' or (action in ('editHost','correct','checkOut')) = (before_data is not null));

-- A night shift ends on the next day. Shift times are WIB.
create function flocktow_private.shift_end_at(p_date date,p_start time,p_end time) returns timestamptz
language sql immutable strict set search_path='' as $$
  select ((p_date+case when p_end<p_start then 1 else 0 end)+p_end) at time zone 'Asia/Jakarta'
$$;

-- For overlap checks an open record ends with its shift, so a forgotten
-- check-out does not block later shifts. Null means still open-ended.
create function flocktow_private.open_until(p_date date,p_start time,p_end time,p_check_in timestamptz,p_now timestamptz) returns timestamptz
language sql immutable strict set search_path='' as $$
  select case when p_now>=flocktow_private.shift_end_at(p_date,p_start,p_end)
    then greatest(flocktow_private.shift_end_at(p_date,p_start,p_end),p_check_in+interval '1 minute') end
$$;

-- Screen ID, 30-second step and a truncated HMAC, as 48 URL-safe characters.
create function flocktow_private.studio_code(p_screen uuid,p_key bytea,p_step integer) returns text
language sql immutable strict set search_path='' as $$
  select translate(encode(m.body || substring(extensions.hmac(convert_to('flocktow-studio-qr','UTF8') || m.body,p_key,'sha256')
    from 1 for 16),'base64'),'+/','-_') from (select uuid_send(p_screen) || int4send(p_step) as body) m
$$;

-- The screen that showed this code, if it serves the business and the code is at
-- most 90 seconds old: its own step and the two after it.
create function flocktow_private.studio_code_screen(p_business uuid,p_code text,p_now timestamptz) returns uuid
language plpgsql stable set search_path='' as $$
declare
  raw bytea;
  step integer;
  current_step integer := floor(extract(epoch from p_now)/30);
  screen public.studio_screens%rowtype;
begin
  if p_code is null or p_code !~ '^[A-Za-z0-9_-]{48}$' then return null; end if;
  raw := decode(translate(p_code,'-_','+/'),'base64');
  step := ('x'||encode(substring(raw from 17 for 4),'hex'))::bit(32)::integer;
  if step<current_step-2 or step>current_step then return null; end if;
  select * into screen from public.studio_screens s
    where s.id=encode(substring(raw from 1 for 16),'hex')::uuid and s.business_id=p_business and s.revoked_at is null;
  if not found or flocktow_private.studio_code(screen.id,screen.qr_key,step) is distinct from p_code then return null; end if;
  return screen.id;
end $$;

-- The screen behind the calling login, while its session is alive.
create function flocktow_private.screen_account() returns uuid
language sql stable security definer set search_path='' as $$
  select s.id from public.host_accounts a
  join public.studio_screens s on s.business_id=a.business_id and s.id=a.screen_id and s.revoked_at is null
  join auth.users u on u.id=a.user_id
  where a.user_id=auth.uid() and a.revoked_at is null and u.deleted_at is null
    and (u.banned_until is null or u.banned_until<=now())
    and exists(select from auth.sessions t where t.user_id=a.user_id and t.id::text=auth.jwt()->>'session_id')
$$;

-- For the studio screen only: the current code, never the key.
create function public.flocktow_studio_display()
returns table(screen_name text,business_name text,code text,server_time timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare
  screen uuid := flocktow_private.screen_account();
begin
  if screen is null then raise exception 'Layar tidak aktif.' using errcode='42501'; end if;
  return query select s.name,b.name,
      flocktow_private.studio_code(s.id,s.qr_key,floor(extract(epoch from statement_timestamp())/30)::integer),statement_timestamp()
    from public.studio_screens s join public.businesses b on b.id=s.business_id where s.id=screen;
end $$;

create function public.flocktow_studio_screens(p_business_id uuid)
returns table(screen_id uuid,name text,user_id uuid,email text,created_at timestamptz,last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not coalesce(p_business_id=flocktow_private.owner_business(),false) then
    raise exception 'Akses ditolak.' using errcode='42501';
  end if;
  return query select s.id,s.name,a.user_id,u.email::text,s.created_at,u.last_sign_in_at
    from public.studio_screens s
    join public.host_accounts a on a.business_id=s.business_id and a.screen_id=s.id and a.revoked_at is null
    join auth.users u on u.id=a.user_id
    where s.business_id=p_business_id and s.revoked_at is null
    order by s.created_at,s.id;
end $$;

-- A lost device is revoked and replaced, so a screen needs no password reset.
create function public.flocktow_save_studio_screen(p_business_id uuid,p_command jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  op text := p_command->>'kind';
  keys text[];
  screen uuid;
  member uuid;
  title text;
  mark text;
  existing public.studio_screens%rowtype;
begin
  perform 1 from public.businesses b where b.id=p_business_id and b.id=flocktow_private.owner_business() for update;
  if not found then raise exception 'Akses ditolak.' using errcode='42501'; end if;
  if jsonb_typeof(p_command) is distinct from 'object' or op is null or op not in ('createScreen','revokeScreen') then
    raise exception 'Perintah tidak valid.' using errcode='22023';
  end if;
  keys := case when op='createScreen' then array['kind','screenId','name','userId'] else array['kind','screenId'] end;
  if not (p_command ?& keys) or p_command-keys <> '{}'::jsonb
     or exists(select from jsonb_each(p_command) f where jsonb_typeof(f.value)<>'string') then
    raise exception 'Kolom perintah tidak valid.' using errcode='22023';
  end if;
  screen := (p_command->>'screenId')::uuid;
  select * into existing from public.studio_screens where business_id=p_business_id and id=screen;

  if op='revokeScreen' then
    if existing.id is null then raise exception 'Akses layar ditolak.' using errcode='42501'; end if;
    update public.studio_screens set revoked_at=clock_timestamp(),revoked_by=caller where id=screen and revoked_at is null;
    update public.host_accounts set revoked_at=clock_timestamp()
      where business_id=p_business_id and screen_id=screen and revoked_at is null;
    return screen;
  end if;

  member := (p_command->>'userId')::uuid;
  title := btrim(p_command->>'name');
  if existing.id is not null then
    -- Sent again after a lost answer.
    if existing.revoked_at is null and existing.name=title and exists(select from public.host_accounts
        where business_id=p_business_id and screen_id=screen and user_id=member and revoked_at is null) then
      return screen;
    end if;
    raise exception 'Permintaan sudah digunakan.' using errcode='23505';
  end if;
  if length(title) not between 1 and 60 or title !~ '[^[:space:]]' then
    raise exception 'Nama layar tidak valid.' using errcode='22023';
  end if;
  if (select count(*) from public.studio_screens where business_id=p_business_id and revoked_at is null)>=10 then
    raise exception 'Batas layar.' using errcode='54000';
  end if;
  -- As with Host accounts, only the server holding the secret key can write
  -- these marks, so an Owner can never turn someone else's login into a screen.
  select flocktow_private.password_mark(u.encrypted_password) into mark from auth.users u
    where u.id=member and u.role='authenticated' and u.email_confirmed_at is not null
      and u.deleted_at is null and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until<=now())
      and u.raw_app_meta_data->>'flocktow_business'=p_business_id::text
      and u.raw_app_meta_data->>'flocktow_screen'=screen::text;
  if mark is null or exists(select from public.businesses b where b.owner_id=member)
     or exists(select from public.business_members m where m.user_id=member) then
    raise exception 'Akun tidak dibuat untuk layar ini.' using errcode='42501';
  end if;
  insert into public.studio_screens(id,business_id,name,created_by) values(screen,p_business_id,title,caller);
  insert into public.host_accounts(user_id,business_id,screen_id,temporary_password_mark,revision)
    values(member,p_business_id,screen,mark,screen);
  return screen;
end $$;

-- A Host checks in and out for today. The database decides who, which shift,
-- the server time and, for a studio shift, the QR code.
create function public.flocktow_host_punch(p_command jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  op text := p_command->>'kind';
  keys text[];
  biz uuid;
  host uuid;
  request_key uuid;
  receipt public.host_attendance_changes%rowtype;
  schedule public.host_shifts%rowtype;
  entry public.host_attendance%rowtype;
  previous jsonb;
  work_day date;
  starts time;
  ends time;
  place text;
  ends_at timestamptz;
  clock_now timestamptz;
  moment timestamptz;
  -- A later check-out is treated as forgotten and needs the Owner.
  grace constant interval := interval '2 hours';
begin
  -- The same business lock as every attendance write. Access is read only after
  -- waiting for it, so a revoked account cannot slip through.
  select a.business_id into biz from public.host_accounts a where a.user_id=caller and a.revoked_at is null and a.host_id is not null;
  perform 1 from public.businesses b where b.id=biz for update;
  host := flocktow_private.host_account();
  if biz is null or host is null then raise exception 'Akses ditolak.' using errcode='42501'; end if;
  clock_now := statement_timestamp();
  moment := date_trunc('minute',clock_now);
  if jsonb_typeof(p_command) is distinct from 'object' or op is null or op not in ('checkIn','checkOut') then
    raise exception 'Perintah tidak valid.' using errcode='22023';
  end if;
  keys := array['kind','request','code'] || case when op='checkIn' then array['date','shiftStart'] else array['id'] end;
  if not (p_command ?& keys) or p_command-keys <> '{}'::jsonb or exists(select from jsonb_each(p_command) f
      where jsonb_typeof(f.value)<>'string' and not (f.key='code' and f.value='null'::jsonb)) then
    raise exception 'Kolom perintah tidak valid.' using errcode='22023';
  end if;
  request_key := (p_command->>'request')::uuid;
  select * into receipt from public.host_attendance_changes where business_id=biz and request_id=request_key;
  if found then
    if receipt.actor<>caller or receipt.command is distinct from p_command then
      raise exception 'Permintaan sudah digunakan.' using errcode='23505';
    end if;
    return receipt.attendance_id;
  end if;

  if op='checkIn' then
    if p_command->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or p_command->>'shiftStart' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'Tanggal atau shift tidak valid.' using errcode='22023';
    end if;
    work_day := (p_command->>'date')::date;
    select * into schedule from public.host_shifts s where s.business_id=biz and s.host_id=host
      and s.shift_start=(p_command->>'shiftStart')::time and extract(isodow from work_day)::integer=any(s.days);
    if not found then raise exception 'Shift tidak terjadwal.' using errcode='22023'; end if;
    -- Only the Owner's "Belum Hadir" for this very shift may be filled in.
    if exists(select from public.host_attendance a where a.business_id=biz and a.host_id=host and a.work_date=work_day
        and (schedule.shift_end<schedule.shift_start or a.shift_start<schedule.shift_end)
        and (a.shift_end<a.shift_start or schedule.shift_start<a.shift_end)
        and not (a.status='Belum Hadir' and a.shift_start=schedule.shift_start)) then
      raise exception 'Shift sudah dicatat.' using errcode='QA004';
    end if;
    select * into entry from public.host_attendance a where a.business_id=biz and a.host_id=host and a.work_date=work_day
      and a.shift_start=schedule.shift_start for update;
    starts := coalesce(entry.shift_start,schedule.shift_start);
    ends := coalesce(entry.shift_end,schedule.shift_end);
    place := coalesce(entry.location,schedule.location);
    ends_at := flocktow_private.shift_end_at(work_day,starts,ends);
    if clock_now<((work_day+starts) at time zone 'Asia/Jakarta')-interval '30 minutes' or clock_now>=ends_at then
      raise exception 'Di luar waktu check-in.' using errcode='QA003';
    end if;
    if exists(select from public.host_attendance a where a.business_id=biz and a.host_id=host and a.check_in is not null
        and a.check_out is null and clock_now<flocktow_private.shift_end_at(a.work_date,a.shift_start,a.shift_end)) then
      raise exception 'Check-out dahulu.' using errcode='QA005';
    end if;
  else
    select * into entry from public.host_attendance a where a.business_id=biz and a.host_id=host and a.id=(p_command->>'id')::uuid for update;
    if not found then raise exception 'Akses catatan ditolak.' using errcode='42501'; end if;
    if entry.check_in is null or entry.check_out is not null then raise exception 'Shift sudah dicatat.' using errcode='QA004'; end if;
    place := entry.location;
    ends_at := flocktow_private.shift_end_at(entry.work_date,entry.shift_start,entry.shift_end);
    if (clock_now>=ends_at and (clock_now>=ends_at+grace or exists(select from public.host_attendance l
          where l.business_id=biz and l.host_id=host and l.check_in>entry.check_in)))
       or moment>entry.check_in+interval '24 hours' or (moment at time zone 'Asia/Jakarta')::date>entry.work_date+1 then
      raise exception 'Catatan perlu dikoreksi Owner.' using errcode='QA007';
    end if;
    if moment<=entry.check_in then raise exception 'Terlalu cepat.' using errcode='QA006'; end if;
  end if;

  -- Records without a location predate 6G.1 and count as studio shifts.
  if place is distinct from 'Rumah' then
    if p_command->>'code' is null then raise exception 'Pindai QR studio.' using errcode='QA002'; end if;
    if flocktow_private.studio_code_screen(biz,p_command->>'code',clock_now) is null then
      raise exception 'Kode QR tidak berlaku.' using errcode='QA001';
    end if;
  end if;
  if exists(select from public.host_attendance a where a.business_id=biz and a.host_id=host and a.id is distinct from entry.id
      and a.check_in is not null
      and tstzrange(a.check_in,coalesce(a.check_out,flocktow_private.open_until(a.work_date,a.shift_start,a.shift_end,a.check_in,clock_now)),'[)')
        && tstzrange(coalesce(entry.check_in,moment),case when op='checkOut' then moment end,'[)')) then
    raise exception 'Waktu kerja bertumpang tindih.' using errcode='23P01';
  end if;

  if op='checkOut' then
    previous := to_jsonb(entry);
    update public.host_attendance set check_out=moment,status='Selesai',version=version+1,updated_at=clock_timestamp()
      where business_id=biz and id=entry.id returning * into entry;
  elsif entry.id is null then
    if (select count(*) from public.host_attendance where business_id=biz)>=10000 then
      raise exception 'Batas absensi.' using errcode='54000';
    end if;
    insert into public.host_attendance(business_id,host_id,work_date,shift_start,shift_end,location,check_in,status)
      values(biz,host,work_day,starts,ends,place,moment,'Sedang Bekerja') returning * into entry;
  else
    previous := to_jsonb(entry);
    update public.host_attendance set check_in=moment,location=place,status='Sedang Bekerja',version=version+1,updated_at=clock_timestamp()
      where business_id=biz and id=entry.id returning * into entry;
  end if;
  insert into public.host_attendance_changes(business_id,host_id,attendance_id,actor,action,request_id,command,before_data,after_data)
    values(biz,host,entry.id,caller,op,request_key,p_command,previous,to_jsonb(entry));
  return entry.id;
end $$;

-- Owner writes follow the same two rules: a check-in may come up to 30 minutes
-- early, and an open record whose shift has ended no longer blocks later work.
create or replace function public.flocktow_save_attendance(p_business_id uuid,p_command jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  op text := p_command->>'kind';
  keys text[];
  request_key uuid;
  receipt public.host_attendance_changes%rowtype;
  profile public.hosts%rowtype;
  schedule public.host_shifts%rowtype;
  entry public.host_attendance%rowtype;
  previous jsonb;
  result jsonb;
  expected integer;
  target uuid;
  item jsonb;
  item_keys constant text[] := array['shiftStart','shiftEnd','days','location'];
  item_number smallint := 0;
  workdays integer[];
  shift_from time;
  shift_to time;
  work_day date;
  arrival timestamptz;
  departure timestamptz;
  state text := p_command->>'status';
  explanation text;
  clock_now timestamptz;
  hhmm constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
  stamp constant text := '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]:00[+]07:00$';
begin
  -- All writes use the same business lock, including the overlap and retry checks.
  perform 1 from public.businesses b where b.id=p_business_id and b.id=flocktow_private.owner_business() for update;
  if not found then raise exception 'Akses ditolak.' using errcode='42501'; end if;
  clock_now := clock_timestamp();
  if jsonb_typeof(p_command) is distinct from 'object' or op is null or op not in ('createHost','editHost','record','correct')
     or jsonb_typeof(p_command->'request') is distinct from 'string' then
    raise exception 'Perintah tidak valid.' using errcode='22023';
  end if;
  keys := array['kind','request'];
  if op in ('editHost','correct') then keys := keys || array['id','version']; end if;
  if op in ('createHost','editHost') then
    keys := keys || array['name','platform','active','shifts'];
  else
    keys := keys || array['status','checkIn','checkOut'];
    keys := keys || case when op='record' then array['date','hostId','hostVersion','shiftStart'] else array['reason'] end;
  end if;
  if not (p_command ?& keys) or p_command-keys <> '{}'::jsonb or exists(
    select from jsonb_each(p_command) f where jsonb_typeof(f.value) <>
      case when f.key in ('version','hostVersion') then 'number'
           when f.key='shifts' then 'array' when f.key='active' then 'boolean'
           when f.key in ('checkIn','checkOut') and f.value='null'::jsonb then 'null' else 'string' end
  ) then raise exception 'Kolom perintah tidak valid.' using errcode='22023'; end if;

  request_key := (p_command->>'request')::uuid;
  select * into receipt from public.host_attendance_changes where business_id=p_business_id and request_id=request_key;
  if found then
    if receipt.actor<>caller or receipt.command is distinct from p_command then
      raise exception 'Permintaan sudah digunakan.' using errcode='23505';
    end if;
    return coalesce(receipt.attendance_id,receipt.host_id);
  end if;

  if op <> 'createHost' then
    if coalesce(p_command->>'version',p_command->>'hostVersion') !~ '^[1-9][0-9]{0,9}$' then
      raise exception 'Versi tidak valid.' using errcode='22023';
    end if;
    expected := coalesce(p_command->>'version',p_command->>'hostVersion')::integer;
    target := coalesce(p_command->>'id',p_command->>'hostId')::uuid;
    if op='correct' then
      select * into entry from public.host_attendance where business_id=p_business_id and id=target for update;
      if not found then raise exception 'Akses catatan ditolak.' using errcode='42501'; end if;
      if entry.version<>expected then raise exception 'Absensi berubah.' using errcode='40001'; end if;
      previous := to_jsonb(entry);
      target := entry.host_id;
    else
      -- Every edit replaces the whole schedule and raises this version, so the
      -- profile version also protects its shifts.
      select * into profile from public.hosts where business_id=p_business_id and id=target for update;
      if not found then raise exception 'Akses host ditolak.' using errcode='42501'; end if;
      if profile.version<>expected then raise exception 'Host atau jadwal berubah.' using errcode='40001'; end if;
    end if;
  end if;

  if op in ('createHost','editHost') then
    if length(p_command->>'name') not between 1 and 100 or p_command->>'name' !~ '[^[:space:]]'
      or p_command->>'platform' not in ('TikTok','Shopee','Instagram')
      or jsonb_array_length(p_command->'shifts') not between 1 and 21 then
      raise exception 'Profil atau jumlah shift tidak valid.' using errcode='22023';
    end if;
    if op='createHost' then
      if (select count(*) from public.hosts where business_id=p_business_id)>=10000 then
        raise exception 'Batas host.' using errcode='54000';
      end if;
      insert into public.hosts(business_id,name,platform,active)
        values(p_business_id,btrim(p_command->>'name'),p_command->>'platform',(p_command->>'active')::boolean)
        returning * into profile;
      target := profile.id;
    else
      previous := jsonb_build_object('host',to_jsonb(profile),'shifts',(select jsonb_agg(to_jsonb(s) order by s.position)
        from public.host_shifts s where s.business_id=p_business_id and s.host_id=target));
      update public.hosts set name=btrim(p_command->>'name'),platform=p_command->>'platform',active=(p_command->>'active')::boolean,
        version=version+1,updated_at=clock_now where business_id=p_business_id and id=target returning * into profile;
      -- Attendance keeps its own copy of the hours and never references these rows.
      delete from public.host_shifts where business_id=p_business_id and host_id=target;
    end if;

    for item in select s.value from jsonb_array_elements(p_command->'shifts') with ordinality s(value,n) order by s.n loop
      if jsonb_typeof(item)<>'object' then raise exception 'Shift tidak valid.' using errcode='22023'; end if;
      if not (item ?& item_keys) or item-item_keys <> '{}'::jsonb or exists(
        select from jsonb_each(item) f where jsonb_typeof(f.value) <> case when f.key='days' then 'array' else 'string' end
      ) then raise exception 'Kolom shift tidak valid.' using errcode='22023'; end if;
      if item->>'shiftStart' !~ hhmm or item->>'shiftEnd' !~ hhmm or item->>'shiftStart'=item->>'shiftEnd'
        or item->>'location' not in ('Studio','Rumah')
        or jsonb_array_length(item->'days') not between 1 and 7
        or exists(select from jsonb_array_elements(item->'days') d where jsonb_typeof(d)<>'number' or d::text !~ '^[1-7]$') then
        raise exception 'Jam, hari atau lokasi shift tidak valid.' using errcode='22023';
      end if;
      select array_agg(distinct d::integer order by d::integer) into workdays from jsonb_array_elements_text(item->'days') d;
      if cardinality(workdays)<>jsonb_array_length(item->'days') then
        raise exception 'Hari rangkap.' using errcode='22023';
      end if;
      item_number := item_number+1;
      insert into public.host_shifts(business_id,host_id,position,shift_start,shift_end,days,location,version)
        values(p_business_id,target,item_number,(item->>'shiftStart')::time,(item->>'shiftEnd')::time,workdays,item->>'location',profile.version);
    end loop;

    -- Minutes since Monday 00:00. A Sunday night shift continues into Monday,
    -- so compare each pair with the previous and the next week as well.
    if exists(
      with span as (
        select s.position, (d-1)*1440+extract(epoch from s.shift_start)::integer/60 as starts,
          (d-1)*1440+extract(epoch from s.shift_end)::integer/60+case when s.shift_end<s.shift_start then 1440 else 0 end as ends
        from public.host_shifts s cross join unnest(s.days) d where s.business_id=p_business_id and s.host_id=target
      )
      select from span a join span b on a.position<b.position cross join (values (-10080),(0),(10080)) w(offset_minutes)
        where a.starts<b.ends+w.offset_minutes and b.starts+w.offset_minutes<a.ends
    ) then raise exception 'Shift bertumpuk.' using errcode='22023'; end if;
    if (select count(*) from public.host_shifts where business_id=p_business_id)>10000 then
      raise exception 'Batas jadwal.' using errcode='54000';
    end if;
    result := jsonb_build_object('host',to_jsonb(profile),'shifts',(select jsonb_agg(to_jsonb(s) order by s.position)
      from public.host_shifts s where s.business_id=p_business_id and s.host_id=target));
  else
    if op='record' then
      if not profile.active or p_command->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or p_command->>'shiftStart' !~ hhmm then
        raise exception 'Host nonaktif, tanggal atau shift tidak valid.' using errcode='22023';
      end if;
      work_day := (p_command->>'date')::date;
      -- Shifts never overlap, so the weekday and the start identify one of them.
      select * into schedule from public.host_shifts s where s.business_id=p_business_id and s.host_id=target
        and s.shift_start=(p_command->>'shiftStart')::time and extract(isodow from work_day)::int=any(s.days);
      if not found or work_day > (clock_now at time zone 'Asia/Jakarta')::date then
        raise exception 'Tanggal belum tiba atau shift tidak terjadwal.' using errcode='22023';
      end if;
      shift_from := schedule.shift_start;
      shift_to := schedule.shift_end;
    else
      -- Even after deactivation or a schedule change the original shift is authoritative.
      work_day := entry.work_date;
      shift_from := entry.shift_start;
      shift_to := entry.shift_end;
      explanation := btrim(p_command->>'reason');
      if length(explanation) not between 1 and 500 or explanation !~ '[^[:space:]]' then
        raise exception 'Alasan wajib diisi.' using errcode='22023';
      end if;
    end if;
    if p_command->>'checkIn' !~ stamp or p_command->>'checkOut' !~ stamp then
      raise exception 'Jam harus dalam WIB.' using errcode='22023';
    end if;
    arrival := (p_command->>'checkIn')::timestamptz;
    departure := (p_command->>'checkOut')::timestamptz;
    if state not in ('Belum Hadir','Sedang Bekerja','Selesai','Izin','Tidak Hadir')
       or (arrival is not null) <> (state in ('Sedang Bekerja','Selesai'))
       or (departure is not null) <> (state='Selesai')
       or arrival > clock_now or departure > clock_now or departure <= arrival or departure > arrival + interval '24 hours'
       -- The work date, or 30 minutes before a shift that starts around midnight.
       or (arrival at time zone 'Asia/Jakarta') < least(work_day::timestamp, work_day+shift_from-interval '30 minutes')
       or (arrival at time zone 'Asia/Jakarta') >= (work_day+1) + (case when shift_to<shift_from then shift_to else time '00:00' end)
       or (departure at time zone 'Asia/Jakarta')::date > work_day+1 then
      raise exception 'Status atau waktu tidak valid.' using errcode='22023';
    end if;
    -- One record per shift and date. A schedule changed after the shift was
    -- recorded must not open the same hours for a second record.
    if op='record' and exists(select from public.host_attendance a
      where a.business_id=p_business_id and a.host_id=target and a.work_date=work_day
        and (shift_to<shift_from or a.shift_start<shift_to)
        and (a.shift_end<a.shift_start or shift_from<a.shift_end)
    ) then raise exception 'Absensi sudah ada.' using errcode='23505'; end if;
    if arrival is not null and exists(
      select from public.host_attendance a where a.business_id=p_business_id and a.host_id=target
        and a.id is distinct from entry.id and a.check_in is not null
        and tstzrange(a.check_in,coalesce(a.check_out,flocktow_private.open_until(a.work_date,a.shift_start,a.shift_end,a.check_in,clock_now)),'[)')
          && tstzrange(arrival,coalesce(departure,flocktow_private.open_until(work_day,shift_from,shift_to,arrival,clock_now)),'[)')
    ) then raise exception 'Waktu kerja bertumpang tindih.' using errcode='23P01'; end if;
    if op='record' then
      if (select count(*) from public.host_attendance where business_id=p_business_id)>=10000 then
        raise exception 'Batas absensi.' using errcode='54000';
      end if;
      insert into public.host_attendance(business_id,host_id,work_date,shift_start,shift_end,location,check_in,check_out,status)
        values(p_business_id,target,work_day,shift_from,shift_to,schedule.location,arrival,departure,state) returning * into entry;
    else
      update public.host_attendance set check_in=arrival,check_out=departure,status=state,version=version+1,updated_at=clock_now
        where business_id=p_business_id and id=entry.id returning * into entry;
    end if;
    result := to_jsonb(entry);
  end if;
  insert into public.host_attendance_changes(business_id,host_id,attendance_id,actor,action,request_id,command,reason,before_data,after_data)
    values(p_business_id,target,entry.id,caller,op,request_key,p_command,explanation,previous,result);
  return coalesce(entry.id,target);
end $$;

-- Kelola Host lists Host logins only.
create or replace function public.flocktow_host_accounts(p_business_id uuid)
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
    where a.business_id = p_business_id and a.revoked_at is null and a.host_id is not null
    order by a.created_at, a.user_id;
end $$;

-- A half-made screen login also frees its email again.
create or replace function public.flocktow_host_leftover(p_business_id uuid, p_email text)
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
      and u.raw_app_meta_data ?| array['flocktow_host','flocktow_screen']
      and not exists(select from public.businesses b where b.owner_id=u.id)
      and not exists(select from public.business_members m where m.user_id=u.id)
      and (a.user_id is null or (a.business_id=p_business_id and a.revoked_at is not null));
end $$;

-- Nor does a screen login ever become an Owner.
do $$
declare
  definition constant text := replace(pg_get_functiondef('flocktow_private.set_owner_access(uuid,uuid,text)'::regprocedure),E'\r\n',E'\n');
  anchor constant text := $a$raw_app_meta_data ? 'flocktow_host'$a$;
begin
  if cardinality(string_to_array(definition,anchor)) <> 2 then
    raise exception 'Definisi set_owner_access tidak sesuai. Periksa audit 01.';
  end if;
  execute replace(definition,anchor,$a$raw_app_meta_data ?| array['flocktow_host','flocktow_screen']$a$);
end $$;

revoke all on function flocktow_private.shift_end_at(date,time,time),
  flocktow_private.open_until(date,time,time,timestamptz,timestamptz), flocktow_private.studio_code(uuid,bytea,integer),
  flocktow_private.studio_code_screen(uuid,text,timestamptz), flocktow_private.screen_account(),
  public.flocktow_studio_display(), public.flocktow_studio_screens(uuid), public.flocktow_save_studio_screen(uuid,jsonb),
  public.flocktow_host_punch(jsonb) from public, anon, authenticated;
grant execute on function public.flocktow_studio_display(), public.flocktow_studio_screens(uuid),
  public.flocktow_save_studio_screen(uuid,jsonb), public.flocktow_host_punch(jsonb) to authenticated;
do $$ begin
  if to_regrole('service_role') is not null then
    revoke all on public.studio_screens from service_role;
    revoke all on function public.flocktow_studio_display(), public.flocktow_studio_screens(uuid),
      public.flocktow_save_studio_screen(uuid,jsonb), public.flocktow_host_punch(jsonb) from service_role;
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
