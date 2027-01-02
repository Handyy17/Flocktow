-- Tahap 6G.4, setelah self_attendance. Sesi live Host di dalam jam kerjanya.
-- Audit 01 dan cadangkan dahulu. Jalankan utuh satu kali di SQL Editor.
-- Tidak mengubah jadwal atau catatan absensi yang sudah ada.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog, public;

-- Never build on a drifted definition. This also rejects a second installation.
do $$
declare
  f record;
begin
  for f in select * from (values
    ('public.flocktow_save_attendance(uuid,jsonb)','78908125604fac8549903ae1e3a91a40'),
    ('public.flocktow_host_punch(jsonb)','6a1e342c3ef70249ad70510e5a402fd2')
  ) as known(signature,fingerprint) loop
    if md5(replace(pg_get_functiondef(to_regprocedure(f.signature)),E'\r\n',E'\n')) is distinct from f.fingerprint then
      raise exception 'Definisi tidak cocok dengan audit 6G.3: %. Periksa audit 01 sebelum melanjutkan.', f.signature;
    end if;
  end loop;
end $$;

-- A session belongs to one attendance record and never leaves its hours. Like
-- those hours it is kept in whole minutes. An open session of a record whose
-- check-out was forgotten stays open until the Owner corrects it.
create table public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  host_id uuid not null,
  attendance_id uuid not null,
  platform text not null check (platform in ('TikTok','Shopee','Instagram')),
  note text check (length(note) between 1 and 500 and note ~ '[^[:space:]]'),
  started_at timestamptz not null,
  ended_at timestamptz check (ended_at > started_at),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  foreign key (business_id,host_id,attendance_id) references public.host_attendance(business_id,host_id,id),
  unique (business_id,id)
);
create unique index live_sessions_running on public.live_sessions(business_id,attendance_id) where ended_at is null;
create index live_sessions_attendance on public.live_sessions(business_id,attendance_id,started_at);

-- Receipts, as for attendance; only corrections require a reason.
create table public.live_session_changes (
  business_id uuid not null,
  session_id uuid not null,
  actor uuid not null references auth.users,
  action text not null check (action in ('startLive','endLive','correctLive')),
  request_id uuid not null,
  command jsonb not null,
  reason text,
  before_data jsonb,
  after_data jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  check ((action='startLive') = (before_data is null)),
  check ((action='correctLive' and reason is not null and length(reason) between 1 and 500 and reason ~ '[^[:space:]]')
      or (action<>'correctLive' and reason is null)),
  primary key (business_id,request_id),
  foreign key (business_id,session_id) references public.live_sessions(business_id,id)
);
create index live_session_history on public.live_session_changes(business_id,session_id,created_at desc,request_id);

alter table public.live_sessions enable row level security;
alter table public.live_session_changes enable row level security;
revoke all on public.live_sessions, public.live_session_changes from public, anon, authenticated;
grant select on public.live_sessions, public.live_session_changes to authenticated;
create policy owner_read on public.live_sessions for select to authenticated
  using (business_id = (select flocktow_private.owner_business()));
create policy host_read_self on public.live_sessions for select to authenticated
  using (host_id = (select flocktow_private.host_account()));
create policy owner_read on public.live_session_changes for select to authenticated
  using (business_id = (select flocktow_private.owner_business()));

-- An open record that the Host can no longer close: two hours after its shift,
-- or as soon as a later shift has started. Only the Owner completes it.
create function flocktow_private.check_out_closed(p_entry public.host_attendance,p_now timestamptz) returns boolean
language sql stable set search_path='' as $$
  select (p_now>=e.ends_at and (p_now>=e.ends_at+interval '2 hours' or exists(select from public.host_attendance l
      where l.business_id=p_entry.business_id and l.host_id=p_entry.host_id and l.check_in>p_entry.check_in)))
    or date_trunc('minute',p_now)>p_entry.check_in+interval '24 hours'
    or (p_now at time zone 'Asia/Jakarta')::date>p_entry.work_date+1
  from (select flocktow_private.shift_end_at(p_entry.work_date,p_entry.shift_start,p_entry.shift_end) as ends_at) e
$$;

-- A Host starts and ends a live session with the server time. Neither needs a
-- QR code: the check-in of the same shift has already proven the place.
create function public.flocktow_host_live(p_command jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  op text := p_command->>'kind';
  keys text[];
  biz uuid;
  host uuid;
  request_key uuid;
  receipt public.live_session_changes%rowtype;
  entry public.host_attendance%rowtype;
  live public.live_sessions%rowtype;
  previous jsonb;
  remark text;
  clock_now timestamptz;
  moment timestamptz;
begin
  -- The same business lock and the same order as flocktow_host_punch, so a
  -- check-out and a second phone both wait for this session.
  select a.business_id into biz from public.host_accounts a where a.user_id=caller and a.revoked_at is null and a.host_id is not null;
  perform 1 from public.businesses b where b.id=biz for update;
  host := flocktow_private.host_account();
  if biz is null or host is null then raise exception 'Akses ditolak.' using errcode='42501'; end if;
  clock_now := statement_timestamp();
  moment := date_trunc('minute',clock_now);
  if jsonb_typeof(p_command) is distinct from 'object' or op is null or op not in ('startLive','endLive') then
    raise exception 'Perintah tidak valid.' using errcode='22023';
  end if;
  keys := array['kind','request','note'] || case when op='startLive' then array['attendanceId','platform'] else array['id'] end;
  if not (p_command ?& keys) or p_command-keys <> '{}'::jsonb or exists(select from jsonb_each(p_command) f
      where jsonb_typeof(f.value)<>'string' and not (f.key='note' and f.value='null'::jsonb)) then
    raise exception 'Kolom perintah tidak valid.' using errcode='22023';
  end if;
  request_key := (p_command->>'request')::uuid;
  select * into receipt from public.live_session_changes where business_id=biz and request_id=request_key;
  if found then
    if receipt.actor<>caller or receipt.command is distinct from p_command then
      raise exception 'Permintaan sudah digunakan.' using errcode='23505';
    end if;
    return receipt.session_id;
  end if;
  remark := nullif(btrim(p_command->>'note',E' \t\r\n'),'');
  if length(remark)>500 or remark !~ '[^[:space:]]' then raise exception 'Catatan tidak valid.' using errcode='22023'; end if;

  if op='startLive' then
    if p_command->>'platform' not in ('TikTok','Shopee','Instagram') then
      raise exception 'Platform tidak valid.' using errcode='22023';
    end if;
    select * into entry from public.host_attendance a where a.business_id=biz and a.host_id=host
      and a.id=(p_command->>'attendanceId')::uuid for update;
  else
    select * into live from public.live_sessions l where l.business_id=biz and l.host_id=host and l.id=(p_command->>'id')::uuid for update;
    select * into entry from public.host_attendance a where a.business_id=biz and a.id=live.attendance_id;
  end if;
  if entry.id is null then raise exception 'Akses catatan ditolak.' using errcode='42501'; end if;
  if live.ended_at is not null or entry.check_in is null or entry.check_out is not null then
    raise exception 'Status sudah berubah.' using errcode='QA010';
  end if;
  if flocktow_private.check_out_closed(entry,clock_now) then
    raise exception 'Catatan perlu dikoreksi Owner.' using errcode='QA007';
  end if;

  if op='startLive' then
    if exists(select from public.live_sessions l where l.business_id=biz and l.attendance_id=entry.id and l.ended_at is null) then
      raise exception 'Sesi live masih berlangsung.' using errcode='QA008';
    end if;
    if (select count(*) from public.live_sessions where business_id=biz)>=10000 then
      raise exception 'Batas sesi live.' using errcode='54000';
    end if;
    insert into public.live_sessions(business_id,host_id,attendance_id,platform,note,started_at)
      values(biz,host,entry.id,p_command->>'platform',remark,moment) returning * into live;
  else
    if moment<=live.started_at then raise exception 'Terlalu cepat.' using errcode='QA006'; end if;
    previous := to_jsonb(live);
    update public.live_sessions set ended_at=moment,note=remark,version=version+1,updated_at=clock_timestamp()
      where business_id=biz and id=live.id returning * into live;
  end if;
  insert into public.live_session_changes(business_id,session_id,actor,action,request_id,command,before_data,after_data)
    values(biz,live.id,caller,op,request_key,p_command,previous,to_jsonb(live));
  return live.id;
end $$;

-- The Owner corrects a session with a reason. An ended session never becomes a
-- running one again; the Host simply starts another.
create function public.flocktow_correct_live(p_business_id uuid,p_command jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  keys constant text[] := array['request','id','version','platform','note','startedAt','endedAt','reason'];
  request_key uuid;
  receipt public.live_session_changes%rowtype;
  entry public.host_attendance%rowtype;
  live public.live_sessions%rowtype;
  previous jsonb;
  remark text;
  explanation text;
  starts timestamptz;
  ends timestamptz;
  latest timestamptz;
  clock_now timestamptz;
  stamp constant text := '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]:00[+]07:00$';
begin
  perform 1 from public.businesses b where b.id=p_business_id and b.id=flocktow_private.owner_business() for update;
  if not found then raise exception 'Akses ditolak.' using errcode='42501'; end if;
  clock_now := clock_timestamp();
  if jsonb_typeof(p_command) is distinct from 'object' then raise exception 'Perintah tidak valid.' using errcode='22023'; end if;
  if not (p_command ?& keys) or p_command-keys <> '{}'::jsonb or exists(select from jsonb_each(p_command) f
      where jsonb_typeof(f.value)<>case when f.key='version' then 'number'
        when f.key in ('note','endedAt') and f.value='null'::jsonb then 'null' else 'string' end)
     or p_command->>'version' !~ '^[1-9][0-9]{0,9}$' then
    raise exception 'Kolom perintah tidak valid.' using errcode='22023';
  end if;
  request_key := (p_command->>'request')::uuid;
  select * into receipt from public.live_session_changes where business_id=p_business_id and request_id=request_key;
  if found then
    if receipt.actor<>caller or receipt.command is distinct from p_command then
      raise exception 'Permintaan sudah digunakan.' using errcode='23505';
    end if;
    return receipt.session_id;
  end if;
  select * into live from public.live_sessions where business_id=p_business_id and id=(p_command->>'id')::uuid for update;
  if not found then raise exception 'Akses sesi ditolak.' using errcode='42501'; end if;
  if live.version<>(p_command->>'version')::bigint then raise exception 'Sesi live berubah.' using errcode='40001'; end if;
  select * into entry from public.host_attendance where business_id=p_business_id and id=live.attendance_id;

  remark := nullif(btrim(p_command->>'note',E' \t\r\n'),'');
  explanation := btrim(p_command->>'reason');
  if p_command->>'platform' not in ('TikTok','Shopee','Instagram') or length(remark)>500 or remark !~ '[^[:space:]]'
     or length(explanation) not between 1 and 500 or explanation !~ '[^[:space:]]'
     or p_command->>'startedAt' !~ stamp or p_command->>'endedAt' !~ stamp then
    raise exception 'Platform, catatan, jam atau alasan tidak valid.' using errcode='22023';
  end if;
  starts := (p_command->>'startedAt')::timestamptz;
  ends := (p_command->>'endedAt')::timestamptz;
  if starts>clock_now or ends>clock_now or ends<=starts or (ends is null and live.ended_at is not null) then
    raise exception 'Waktu sesi tidak valid.' using errcode='22023';
  end if;
  -- Without a check-out the hours may still grow, but never past the limits of
  -- an attendance record or into the next shift of the same Host.
  latest := coalesce(entry.check_out,least(clock_now,entry.check_in+interval '24 hours',
    (entry.work_date+2)::timestamp at time zone 'Asia/Jakarta'-interval '1 minute',
    (select min(a.check_in) from public.host_attendance a where a.business_id=p_business_id and a.host_id=live.host_id
      and a.check_in>entry.check_in)));
  if starts<entry.check_in or coalesce(ends,starts)>latest then
    raise exception 'Sesi live di luar jam kerja.' using errcode='QA009';
  end if;
  if exists(select from public.live_sessions l where l.business_id=p_business_id and l.attendance_id=entry.id and l.id<>live.id
      and tstzrange(l.started_at,l.ended_at,'[)') && tstzrange(starts,ends,'[)')) then
    raise exception 'Sesi live bertumpang tindih.' using errcode='23P01';
  end if;
  previous := to_jsonb(live);
  update public.live_sessions set platform=p_command->>'platform',note=remark,started_at=starts,ended_at=ends,
    version=version+1,updated_at=clock_now where business_id=p_business_id and id=live.id returning * into live;
  insert into public.live_session_changes(business_id,session_id,actor,action,request_id,command,reason,before_data,after_data)
    values(p_business_id,live.id,caller,'correctLive',request_key,p_command,explanation,previous,to_jsonb(live));
  return live.id;
end $$;

-- Check-outs and attendance corrections now look at the sessions as well. Only
-- these parts of the 6G.3 definitions change; each must be found exactly once.
do $$
declare
  f record;
  definition text;
begin
  for f in select * from (values
    (1,'public.flocktow_host_punch(jsonb)',$old$
  -- A later check-out is treated as forgotten and needs the Owner.
  grace constant interval := interval '2 hours';
$old$,$new$
$new$),
    (2,'public.flocktow_host_punch(jsonb)',$old$
    ends_at := flocktow_private.shift_end_at(entry.work_date,entry.shift_start,entry.shift_end);
    if (clock_now>=ends_at and (clock_now>=ends_at+grace or exists(select from public.host_attendance l
          where l.business_id=biz and l.host_id=host and l.check_in>entry.check_in)))
       or moment>entry.check_in+interval '24 hours' or (moment at time zone 'Asia/Jakarta')::date>entry.work_date+1 then
      raise exception 'Catatan perlu dikoreksi Owner.' using errcode='QA007';
    end if;
$old$,$new$
    if flocktow_private.check_out_closed(entry,clock_now) then
      raise exception 'Catatan perlu dikoreksi Owner.' using errcode='QA007';
    end if;
    if exists(select from public.live_sessions l where l.business_id=biz and l.attendance_id=entry.id and l.ended_at is null) then
      raise exception 'Akhiri sesi live dahulu.' using errcode='QA008';
    end if;
$new$),
    (3,'public.flocktow_save_attendance(uuid,jsonb)',$old$
    result := to_jsonb(entry);
$old$,$new$
    -- Every live session stays inside the corrected hours, and closed hours
    -- leave no session running.
    if op='correct' then
      if departure is not null and exists(select from public.live_sessions l
          where l.business_id=p_business_id and l.attendance_id=entry.id and l.ended_at is null) then
        raise exception 'Sesi live belum diakhiri.' using errcode='QA008';
      end if;
      if exists(select from public.live_sessions l where l.business_id=p_business_id and l.attendance_id=entry.id
          and (arrival is null or l.started_at<arrival or l.ended_at>departure)) then
        raise exception 'Sesi live di luar jam kerja.' using errcode='QA009';
      end if;
    end if;
    result := to_jsonb(entry);
$new$)
  ) as edits(step,signature,old_part,new_part) order by step loop
    definition := replace(pg_get_functiondef(to_regprocedure(f.signature)),E'\r\n',E'\n');
    if cardinality(string_to_array(definition,replace(f.old_part,E'\r\n',E'\n'))) <> 2 then
      raise exception 'Definisi berbeda dari migrasi 6G.3: %. Hentikan dan periksa audit 01.', f.signature;
    end if;
    execute replace(definition,replace(f.old_part,E'\r\n',E'\n'),replace(f.new_part,E'\r\n',E'\n'));
  end loop;
end $$;

revoke all on function flocktow_private.check_out_closed(public.host_attendance,timestamptz),
  public.flocktow_host_live(jsonb), public.flocktow_correct_live(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.flocktow_host_live(jsonb), public.flocktow_correct_live(uuid,jsonb) to authenticated;
-- The secret key only manages Supabase Auth. Supabase may grant it new public
-- objects by default.
do $$ begin
  if to_regrole('service_role') is not null then
    revoke all on public.live_sessions, public.live_session_changes from service_role;
    revoke all on function public.flocktow_host_live(jsonb), public.flocktow_correct_live(uuid,jsonb) from service_role;
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
