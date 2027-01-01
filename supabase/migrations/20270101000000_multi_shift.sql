-- Tahap 6G.1, setelah sale_retry. Beberapa shift per host beserta lokasinya.
-- Audit 01/02 dan cadangkan dahulu. Jalankan utuh satu kali di SQL Editor,
-- bersamaan dengan kode aplikasi 6G.1 karena format perintah jadwal berubah.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog, public;

-- Never rewrite a drifted function. This also rejects a second installation.
do $$ begin
  if md5(replace(pg_get_functiondef(to_regprocedure('public.flocktow_save_attendance(uuid,jsonb)')), E'\r\n', E'\n'))
     is distinct from '3342a77dfb7c22379727d13401046440' then
    raise exception 'Definisi flocktow_save_attendance tidak cocok dengan audit Multi-Owner. Periksa audit 01 sebelum melanjutkan.';
  end if;
end $$;

-- One row per shift, in the order entered by the Owner. The single existing
-- schedule becomes shift 1. Studio is the stricter default for it; the Owner
-- can change the location in Kelola Host.
alter table public.host_shifts
  add column position smallint not null default 1 check (position between 1 and 21),
  add column location text not null default 'Studio' check (location in ('Studio','Rumah')),
  drop constraint host_shifts_pkey,
  add primary key (business_id,host_id,position);
alter table public.host_shifts
  alter column position drop default,
  alter column location drop default;

-- The location is copied from the shift, like its hours. Earlier records never
-- had one, so they stay null instead of claiming a place nobody recorded.
alter table public.host_attendance
  add column location text check (location in ('Studio','Rumah')),
  drop constraint host_attendance_business_id_host_id_work_date_key,
  add unique (business_id,host_id,work_date,shift_start);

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
       or (arrival at time zone 'Asia/Jakarta')::date < work_day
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
        and tstzrange(a.check_in,a.check_out,'[)') && tstzrange(arrival,departure,'[)')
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
notify pgrst, 'reload schema';
commit;
