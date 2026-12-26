-- Tahap 6B. Apply once, only after audit and approval on the existing project.
-- Cash purchases and straight-line depreciation are derived from the same row.
begin;
do $$ begin
  if to_regclass('public.operating_expense_entries') is null or
     to_regprocedure('public.flocktow_save_expense(uuid,jsonb)') is null then
    raise exception 'Verifikasi dan lengkapi migrasi Tahap 6A sebelum Tahap 6B.';
  end if;
end $$;

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses,
  asset_number integer not null check (asset_number > 0),
  purchase_date date not null check (purchase_date between date '0001-01-01' and date '9999-12-31'),
  name text not null check (length(name) between 1 and 200 and name ~ '[^[:space:]]'),
  category text not null check (category in ('Peralatan Toko','Furniture','Peralatan Live','Elektronik','Renovasi')),
  location text not null check (length(location) between 1 and 200 and location ~ '[^[:space:]]'),
  cost numeric(16,2) not null check (cost between 1 and 1000000000000),
  residual numeric(16,2) not null check (residual >= 0 and residual <= cost),
  life numeric(4,1) not null check (life between 0.1 and 100),
  status text not null check (status in ('Aktif','Nonaktif')),
  version integer not null default 1 check (version > 0),
  created_by uuid not null references auth.users,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (extract(year from purchase_date) + ceil(life) <= 9999),
  unique (business_id,asset_number),
  unique (business_id,id)
);
create index assets_period on public.assets (business_id,purchase_date desc,asset_number) where deleted_at is null;

-- Audit events double as receipts. Retrying an identical edit or delete after
-- losing the response must not increment version or write a second event.
create table public.asset_changes (
  business_id uuid not null,
  asset_id uuid not null,
  actor uuid not null references auth.users,
  action text not null check (action in ('create','edit','delete')),
  request_id uuid not null,
  command jsonb not null,
  before_data jsonb,
  after_data jsonb not null,
  created_at timestamptz not null default now(),
  primary key (business_id,request_id),
  foreign key (business_id,asset_id) references public.assets(business_id,id)
);
create index asset_changes_record on public.asset_changes (business_id,asset_id,created_at);

alter table public.assets enable row level security;
alter table public.asset_changes enable row level security;
revoke all on public.assets, public.asset_changes from public, anon, authenticated;
grant select on public.assets, public.asset_changes to authenticated;
create policy owner_read on public.assets for select to authenticated using
  (exists(select from public.businesses b where b.id=assets.business_id and b.owner_id=(select auth.uid())));
create policy owner_read on public.asset_changes for select to authenticated using
  (exists(select from public.businesses b where b.id=asset_changes.business_id and b.owner_id=(select auth.uid())));

create function public.flocktow_save_asset(p_business_id uuid,p_command jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  op text := p_command->>'kind';
  payload jsonb := p_command->'asset';
  keys text[];
  request_key uuid;
  target uuid;
  expected integer;
  receipt public.asset_changes%rowtype;
  item public.assets%rowtype;
  previous jsonb;
  purchased date;
  price numeric;
  salvage numeric;
  years numeric;
  next_number integer;
begin
  -- Serialize numbering, retries, version checks and aggregate limits per Owner business.
  perform 1 from public.businesses b where b.id=p_business_id and b.owner_id=caller for update;
  if not found then raise exception 'Akses aset ditolak.' using errcode='42501'; end if;
  if jsonb_typeof(p_command) is distinct from 'object' or op is null or op not in ('create','edit','delete')
    or jsonb_typeof(p_command->'request') is distinct from 'string' then
    raise exception 'Perintah aset tidak valid.';
  end if;
  keys := case op when 'create' then array['kind','request','asset']
    when 'edit' then array['kind','request','id','version','asset']
    else array['kind','request','id','version'] end;
  if not (p_command ?& keys) or p_command-keys <> '{}'::jsonb then raise exception 'Kolom perintah aset tidak valid.'; end if;
  request_key := (p_command->>'request')::uuid;
  select * into receipt from public.asset_changes where business_id=p_business_id and request_id=request_key;
  if found then
    if receipt.command is distinct from p_command or receipt.actor <> caller then
      raise exception 'Permintaan sudah digunakan dengan data berbeda.' using errcode='23505';
    end if;
    return receipt.asset_id;
  end if;
  if op <> 'create' then
    if jsonb_typeof(p_command->'id') is distinct from 'string'
      or jsonb_typeof(p_command->'version') is distinct from 'number'
      or (p_command->>'version') !~ '^[1-9][0-9]{0,9}$' or (p_command->>'version')::numeric > 2147483646 then
      raise exception 'Identitas atau versi aset tidak valid.';
    end if;
    target := (p_command->>'id')::uuid;
    expected := (p_command->>'version')::integer;
    select * into item from public.assets where business_id=p_business_id and id=target for update;
    if not found then raise exception 'Aset tidak ditemukan atau akses ditolak.' using errcode='42501'; end if;
    if item.deleted_at is not null or item.version <> expected then
      raise exception 'Aset berubah di sesi lain.' using errcode='40001';
    end if;
    previous := to_jsonb(item);
  end if;
  if op <> 'delete' then
    keys := array['date','name','category','location','cost','residual','life','status'];
    if jsonb_typeof(payload) is distinct from 'object' or not (payload ?& keys) or payload-keys <> '{}'::jsonb
      or exists(select from jsonb_each(payload) f where jsonb_typeof(f.value) <>
        case when f.key in ('cost','residual','life') then 'number' else 'string' end)
      or payload->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or length(btrim(payload->>'name')) not between 1 and 200 or payload->>'name' !~ '[^[:space:]]'
      or length(btrim(payload->>'location')) not between 1 and 200 or payload->>'location' !~ '[^[:space:]]'
      or payload->>'category' not in ('Peralatan Toko','Furniture','Peralatan Live','Elektronik','Renovasi')
      or payload->>'status' not in ('Aktif','Nonaktif') then
      raise exception 'Periksa tanggal, nama, lokasi, kategori dan status aset.';
    end if;
    purchased := (payload->>'date')::date;
    price := (payload->>'cost')::numeric;
    salvage := (payload->>'residual')::numeric;
    years := (payload->>'life')::numeric;
    -- Validate precision before typmod casts can round invalid input.
    if price not between 1 and 1000000000000 or price <> round(price,2)
      or salvage not between 0 and price or salvage <> round(salvage,2)
      or years not between 0.1 and 100 or years <> round(years,1)
      or extract(year from purchased) + ceil(years) > 9999 then
      raise exception 'Harga, residu atau umur manfaat aset tidak valid.';
    end if;
  end if;
  if op='create' then
    select coalesce(max(asset_number),0)+1 into next_number from public.assets where business_id=p_business_id;
    insert into public.assets(business_id,asset_number,purchase_date,name,category,location,cost,residual,life,status,created_by)
      values(p_business_id,next_number,purchased,btrim(payload->>'name'),payload->>'category',btrim(payload->>'location'),
        price,salvage,years,payload->>'status',caller) returning * into item;
  elsif op='edit' then
    update public.assets set purchase_date=purchased,name=btrim(payload->>'name'),category=payload->>'category',
      location=btrim(payload->>'location'),cost=price,residual=salvage,life=years,status=payload->>'status',
      updated_at=now(),version=version+1 where id=target and business_id=p_business_id returning * into item;
  else
    update public.assets set deleted_at=now(),updated_at=now(),version=version+1
      where id=target and business_id=p_business_id returning * into item;
  end if;
  -- Below 2^46 rupiah, the reporting client can display every cent.
  if op <> 'delete' and exists(
    select from public.assets where business_id=p_business_id and deleted_at is null
    having count(*)>10000 or sum(cost)>70000000000000 or sum(round((cost-residual)::numeric(24,10)/life,2))>70000000000000
  ) then
    raise exception 'Jumlah atau total aset melampaui batas pembaca.' using errcode='54000';
  end if;
  insert into public.asset_changes(business_id,asset_id,actor,action,request_id,command,before_data,after_data)
    values(p_business_id,item.id,caller,op,request_key,p_command,previous,to_jsonb(item));
  return item.id;
end $$;
revoke all on function public.flocktow_save_asset(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.flocktow_save_asset(uuid,jsonb) to authenticated;
commit;
