-- Tahap 6C. Owner only. Run once after the read-only Cloud audit and approval.
begin;
do $$ begin
  if to_regclass('public.asset_changes') is null or
     to_regprocedure('public.flocktow_save_asset(uuid,jsonb)') is null then
    raise exception 'Verifikasi Tahap 6B sebelum memasang Absensi Host.';
  end if;
end $$;

create table public.hosts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses,
  name text not null check (length(name) between 1 and 100 and name ~ '[^[:space:]]'),
  platform text not null check (platform in ('TikTok','Shopee','Instagram')),
  active boolean not null,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (business_id,id)
);
create unique index hosts_name on public.hosts (business_id,lower(btrim(name)));

-- One recurring schedule per host. ISO weekdays 1 (Monday) to 7 (Sunday).
create table public.host_shifts (
  business_id uuid not null,
  host_id uuid not null,
  shift_start time not null check (shift_start < time '24:00' and extract(second from shift_start)=0),
  shift_end time not null check (shift_end < time '24:00' and extract(second from shift_end)=0),
  days integer[] not null check (cardinality(days) between 1 and 7 and days <@ array[1,2,3,4,5,6,7]),
  version integer not null check (version > 0),
  check (shift_start <> shift_end),
  primary key (business_id,host_id),
  foreign key (business_id,host_id) references public.hosts(business_id,id)
);

create table public.host_attendance (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  host_id uuid not null,
  work_date date not null check (work_date between date '0001-01-01' and date '9999-12-30'),
  shift_start time not null,
  shift_end time not null,
  check_in timestamptz,
  check_out timestamptz,
  status text not null,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check (shift_start <> shift_end),
  check ((status in ('Belum Hadir','Izin','Tidak Hadir') and check_in is null and check_out is null)
      or (status='Sedang Bekerja' and check_in is not null and check_out is null)
      or (status='Selesai' and check_in is not null and check_out is not null
          and check_out > check_in and check_out <= check_in + interval '24 hours')),
  foreign key (business_id,host_id) references public.hosts(business_id,id),
  unique (business_id,host_id,work_date),
  unique (business_id,host_id,id)
);
create index host_attendance_period on public.host_attendance (business_id,work_date desc,created_at,id);

-- Receipts for all four commands; only corrections require a reason.
create table public.host_attendance_changes (
  business_id uuid not null,
  host_id uuid not null,
  attendance_id uuid,
  actor uuid not null references auth.users,
  action text not null check (action in ('createHost','editHost','record','correct')),
  request_id uuid not null,
  command jsonb not null,
  reason text,
  before_data jsonb,
  after_data jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  check ((action in ('record','correct')) = (attendance_id is not null)),
  check ((action in ('editHost','correct')) = (before_data is not null)),
  check ((action='correct' and reason is not null and length(reason) between 1 and 500 and reason ~ '[^[:space:]]')
      or (action<>'correct' and reason is null)),
  primary key (business_id,request_id),
  foreign key (business_id,host_id) references public.hosts(business_id,id),
  foreign key (business_id,host_id,attendance_id) references public.host_attendance(business_id,host_id,id)
);
create index host_attendance_history on public.host_attendance_changes (business_id,attendance_id,created_at desc,request_id);

alter table public.hosts enable row level security;
alter table public.host_shifts enable row level security;
alter table public.host_attendance enable row level security;
alter table public.host_attendance_changes enable row level security;
revoke all on public.hosts, public.host_shifts, public.host_attendance, public.host_attendance_changes from public,anon,authenticated;
grant select on public.hosts, public.host_shifts, public.host_attendance, public.host_attendance_changes to authenticated;
create policy owner_read on public.hosts for select to authenticated using
  (exists(select from public.businesses b where b.id=hosts.business_id and b.owner_id=(select auth.uid())));
create policy owner_read on public.host_shifts for select to authenticated using
  (exists(select from public.businesses b where b.id=host_shifts.business_id and b.owner_id=(select auth.uid())));
create policy owner_read on public.host_attendance for select to authenticated using
  (exists(select from public.businesses b where b.id=host_attendance.business_id and b.owner_id=(select auth.uid())));
create policy owner_read on public.host_attendance_changes for select to authenticated using
  (exists(select from public.businesses b where b.id=host_attendance_changes.business_id and b.owner_id=(select auth.uid())));

create function public.flocktow_save_attendance(p_business_id uuid,p_command jsonb)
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
  perform 1 from public.businesses b where b.id=p_business_id and b.owner_id=caller for update;
  if not found then raise exception 'Akses ditolak.' using errcode='42501'; end if;
  clock_now := clock_timestamp();
  if jsonb_typeof(p_command) is distinct from 'object' or op is null or op not in ('createHost','editHost','record','correct')
     or jsonb_typeof(p_command->'request') is distinct from 'string' then
    raise exception 'Perintah tidak valid.' using errcode='22023';
  end if;
  keys := array['kind','request'];
  if op in ('editHost','correct') then keys := keys || array['id','version']; end if;
  if op in ('createHost','editHost') then
    keys := keys || array['name','platform','active','shiftStart','shiftEnd','days'];
  else
    keys := keys || array['status','checkIn','checkOut'];
    keys := keys || case when op='record' then array['date','hostId','hostVersion'] else array['reason'] end;
  end if;
  if not (p_command ?& keys) or p_command-keys <> '{}'::jsonb or exists(
    select from jsonb_each(p_command) f where jsonb_typeof(f.value) <>
      case when f.key in ('version','hostVersion') then 'number'
           when f.key='days' then 'array' when f.key='active' then 'boolean'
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
      select * into profile from public.hosts where business_id=p_business_id and id=target for update;
      if not found then raise exception 'Akses host ditolak.' using errcode='42501'; end if;
      select * into schedule from public.host_shifts where business_id=p_business_id and host_id=target for update;
      if not found or profile.version<>expected or schedule.version<>expected then
        raise exception 'Host atau jadwal berubah.' using errcode='40001';
      end if;
    end if;
  end if;

  if op in ('createHost','editHost') then
    if length(p_command->>'name') not between 1 and 100 or p_command->>'name' !~ '[^[:space:]]'
      or p_command->>'platform' not in ('TikTok','Shopee','Instagram')
      or p_command->>'shiftStart' !~ hhmm or p_command->>'shiftEnd' !~ hhmm
      or p_command->>'shiftStart'=p_command->>'shiftEnd'
      or jsonb_array_length(p_command->'days') not between 1 and 7
      or exists(select from jsonb_array_elements(p_command->'days') d where jsonb_typeof(d)<>'number' or d::text !~ '^[1-7]$') then
      raise exception 'Profil atau jadwal tidak valid.' using errcode='22023';
    end if;
    select array_agg(distinct d::integer order by d::integer) into workdays from jsonb_array_elements_text(p_command->'days') d;
    if cardinality(workdays)<>jsonb_array_length(p_command->'days') then
      raise exception 'Hari rangkap.' using errcode='22023';
    end if;
    shift_from := (p_command->>'shiftStart')::time;
    shift_to := (p_command->>'shiftEnd')::time;
    if op='createHost' then
      if (select count(*) from public.hosts where business_id=p_business_id)>=10000 then
        raise exception 'Batas host.' using errcode='54000';
      end if;
      insert into public.hosts(business_id,name,platform,active)
        values(p_business_id,btrim(p_command->>'name'),p_command->>'platform',(p_command->>'active')::boolean)
        returning * into profile;
      target := profile.id;
      insert into public.host_shifts(business_id,host_id,shift_start,shift_end,days,version)
        values(p_business_id,target,shift_from,shift_to,workdays,profile.version) returning * into schedule;
    else
      previous := jsonb_build_object('host',to_jsonb(profile),'shift',to_jsonb(schedule));
      update public.hosts set name=btrim(p_command->>'name'),platform=p_command->>'platform',active=(p_command->>'active')::boolean,
        version=version+1,updated_at=clock_now where business_id=p_business_id and id=target returning * into profile;
      update public.host_shifts set shift_start=shift_from,shift_end=shift_to,days=workdays,version=profile.version
        where business_id=p_business_id and host_id=target returning * into schedule;
    end if;
    result := jsonb_build_object('host',to_jsonb(profile),'shift',to_jsonb(schedule));
  else
    if op='record' then
      if not profile.active or p_command->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'Host nonaktif atau tanggal tidak valid.' using errcode='22023';
      end if;
      work_day := (p_command->>'date')::date;
      if work_day > (clock_now at time zone 'Asia/Jakarta')::date or not (extract(isodow from work_day)::int=any(schedule.days)) then
        raise exception 'Tanggal belum tiba atau host tidak terjadwal.' using errcode='22023';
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
       or (arrival at time zone 'Asia/Jakarta')::date < work_day
       or (arrival at time zone 'Asia/Jakarta') >= (work_day+1) + (case when shift_to<shift_from then shift_to else time '00:00' end)
       or (departure at time zone 'Asia/Jakarta')::date > work_day+1 then
      raise exception 'Status atau waktu tidak valid.' using errcode='22023';
    end if;
    if op='record' and exists(select from public.host_attendance where business_id=p_business_id and host_id=target and work_date=work_day) then
      raise exception 'Absensi sudah ada.' using errcode='23505';
    end if;
    if arrival is not null and exists(
      select from public.host_attendance a where a.business_id=p_business_id and a.host_id=target
        and a.id is distinct from entry.id and a.check_in is not null
        and tstzrange(a.check_in,a.check_out,'[)') && tstzrange(arrival,departure,'[)')
    ) then raise exception 'Waktu kerja bertumpang tindih.' using errcode='23P01'; end if;
    if op='record' then
      if (select count(*) from public.host_attendance where business_id=p_business_id)>=10000 then
        raise exception 'Batas absensi.' using errcode='54000';
      end if;
      insert into public.host_attendance(business_id,host_id,work_date,shift_start,shift_end,check_in,check_out,status)
        values(p_business_id,target,work_day,shift_from,shift_to,arrival,departure,state) returning * into entry;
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
revoke all on function public.flocktow_save_attendance(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.flocktow_save_attendance(uuid,jsonb) to authenticated;
commit;
