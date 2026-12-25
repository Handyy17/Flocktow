-- Tahap 6A. Apply only after the existing Cloud schema has been audited.
-- Manual expenses have their own ledger; imported ads remain owned by Import/Undo.
begin;
do $$ begin
  if to_regclass('public.import_undos') is null or
     to_regprocedure('public.flocktow_undo_import(uuid,uuid,boolean,text)') is null then
    raise exception 'Verifikasi dan lengkapi migrasi Tahap 5 sebelum Tahap 6A.';
  end if;
end $$;

create table public.operating_expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses,
  request_id uuid not null,
  request_payload jsonb not null,
  expense_date date not null check (expense_date between date '0001-01-01' and date '9999-12-31'),
  category text not null check (category in ('Marketing/Endorsement','Gaji Karyawan','Listrik/Utility','Ongkir','Packing','WiFi','Lainnya')),
  description text not null check (length(btrim(description)) between 1 and 500),
  amount numeric(16,2) not null check (amount > 0 and amount <= 1000000000000),
  status text not null check (status in ('Lunas','Belum Dibayar')),
  method text not null check (method in ('Transfer Bank','Tunai','QRIS','E-Wallet')),
  version integer not null default 1 check (version > 0),
  created_by uuid not null references auth.users,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (business_id,request_id),
  unique (business_id,id)
);
create index operating_expenses_period on public.operating_expenses (business_id,expense_date desc,id) where deleted_at is null;
create table public.operating_expense_changes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  expense_id uuid not null,
  actor uuid not null references auth.users,
  action text not null check (action in ('create','edit','delete')),
  before_data jsonb,
  after_data jsonb not null,
  created_at timestamptz not null default now(),
  foreign key (business_id,expense_id) references public.operating_expenses(business_id,id)
);
create index operating_expense_changes_record on public.operating_expense_changes (business_id,expense_id,created_at);

alter table public.operating_expenses enable row level security;
alter table public.operating_expense_changes enable row level security;
revoke all on public.operating_expenses,public.operating_expense_changes from public,anon,authenticated;
grant select on public.operating_expenses,public.operating_expense_changes to authenticated;
create policy owner_read on public.operating_expenses for select to authenticated using
  (exists(select from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid())));
create policy owner_read on public.operating_expense_changes for select to authenticated using
  (exists(select from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid())));

-- Both sources share a query snapshot and one row per source event. No copy into the
-- manual ledger: re-import and Undo automatically update this projection.
create view public.operating_expense_entries with (security_invoker=true) as
  select 'manual:'||e.id as id,e.id as record_id,e.business_id,
    'EXP-'||replace(e.id::text,'-','') as number,'manual'::text as source,e.version,
    e.expense_date,e.category,e.description,e.amount,e.status,e.method,
    null::uuid as store_id,null::text as platform
  from public.operating_expenses e where e.deleted_at is null
  union all
  select 'marketplace:'||e.id,e.id,e.business_id,
    'ADS-'||replace(e.id::text,'-',''),'marketplace',e.version,
    e.expense_date,'Marketing/Endorsement',e.platform||' Ads · '||e.campaign,e.amount,'Lunas','Saldo iklan',
    e.store_id,e.platform
  from public.marketplace_expenses e;
revoke all on public.operating_expense_entries from public,anon,authenticated;
grant select on public.operating_expense_entries to authenticated;

create function public.flocktow_save_expense(p_business_id uuid,p_command jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  command text := p_command->>'kind';
  payload jsonb := p_command->'expense';
  row public.operating_expenses%rowtype;
  previous jsonb;
  key uuid;
  expected integer;
  day date;
  value numeric;
begin
  -- Serialize retries within the business and verify the authenticated owner
  -- before revealing records or accepting the browser's business identifier.
  perform 1 from public.businesses b where b.id=p_business_id and b.owner_id=actor for update;
  if not found then raise exception 'Akses operasional ditolak.' using errcode='42501'; end if;
  if jsonb_typeof(p_command) is distinct from 'object' or command is null or command not in ('create','edit','delete') then
    raise exception 'Perintah pengeluaran tidak valid.';
  end if;
  if command='create' then
    if not (p_command ?& array['kind','request','expense']) or p_command-array['kind','request','expense']<>'{}'::jsonb
      or jsonb_typeof(p_command->'request') is distinct from 'string' then
      raise exception 'Permintaan pengeluaran tidak valid.';
    end if;
    key := (p_command->>'request')::uuid;
  else
    if not (p_command ?& array['kind','id','version'])
      or p_command-(case when command='edit' then array['kind','id','version','expense'] else array['kind','id','version'] end)<>'{}'::jsonb
      or jsonb_typeof(p_command->'id') is distinct from 'string'
      or jsonb_typeof(p_command->'version') is distinct from 'number'
      or (p_command->>'version')::numeric<>trunc((p_command->>'version')::numeric) then
      raise exception 'Versi pengeluaran tidak valid.';
    end if;
    key := (p_command->>'id')::uuid;
    expected := (p_command->>'version')::integer;
    if expected<1 or expected>2147483646 then raise exception 'Versi pengeluaran tidak valid.'; end if;
  end if;
  if command<>'delete' then
    if jsonb_typeof(payload) is distinct from 'object'
      or not (payload ?& array['date','category','description','amount','status','method'])
      or payload-array['date','category','description','amount','status','method']<>'{}'::jsonb
      or exists(select from jsonb_each(payload) f where f.key<>'amount' and jsonb_typeof(f.value)<>'string')
      or jsonb_typeof(payload->'amount') is distinct from 'number'
      or (payload->>'date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or length(btrim(payload->>'description')) not between 1 and 500
      or payload->>'category' not in ('Marketing/Endorsement','Gaji Karyawan','Listrik/Utility','Ongkir','Packing','WiFi','Lainnya')
      or payload->>'status' not in ('Lunas','Belum Dibayar')
      or payload->>'method' not in ('Transfer Bank','Tunai','QRIS','E-Wallet') then
      raise exception 'Periksa tanggal, kategori, deskripsi dan pembayaran pengeluaran.';
    end if;
    day := (payload->>'date')::date;
    value := (payload->>'amount')::numeric;
    if day not between date '0001-01-01' and date '9999-12-31' or value<=0 or value>1000000000000 or value<>round(value,2) then
      raise exception 'Tanggal atau nominal pengeluaran tidak valid.';
    end if;
    payload := jsonb_set(payload,'{description}',to_jsonb(btrim(payload->>'description')));
  end if;
  if command='create' then
    select * into row from public.operating_expenses where business_id=p_business_id and request_id=key;
    if found then
      if row.request_payload is distinct from payload or row.deleted_at is not null then
        raise exception 'Permintaan sudah digunakan. Muat ulang Operasional.';
      end if;
      return row.id;
    end if;
    insert into public.operating_expenses(business_id,request_id,request_payload,expense_date,category,description,amount,status,method,created_by)
      values(p_business_id,key,payload,day,payload->>'category',payload->>'description',value,payload->>'status',payload->>'method',actor)
      returning * into row;
  else
    select * into row from public.operating_expenses where business_id=p_business_id and id=key for update;
    if not found then raise exception 'Pengeluaran tidak ditemukan atau akses ditolak.' using errcode='42501'; end if;
    if command='delete' and row.deleted_at is not null and row.version=expected+1 then return row.id; end if;
    if row.version<>expected or row.deleted_at is not null then
      raise exception 'Pengeluaran berubah di sesi lain. Muat ulang sebelum menyimpan.' using errcode='40001';
    end if;
    previous := to_jsonb(row);
    if command='edit' then
      update public.operating_expenses set expense_date=day,category=payload->>'category',description=payload->>'description',
        amount=value,status=payload->>'status',method=payload->>'method',version=version+1,updated_at=now()
        where id=row.id returning * into row;
    else
      update public.operating_expenses set deleted_at=now(),version=version+1,updated_at=now()
        where id=row.id returning * into row;
    end if;
  end if;
  -- Keep successful manual writes within the reader's complete-data/cent
  -- precision limits. Raising here rolls back the expense and its version.
  -- Import/Undo still owns the independent marketplace source.
  if command<>'delete' and exists(
    select from public.operating_expense_entries where business_id=p_business_id
    having count(*)>10000 or sum(amount)*100>9007199254740991
  ) then
    raise exception 'Jumlah atau total pengeluaran melampaui batas pembaca. Periksa data sebelum menambah biaya.';
  end if;
  insert into public.operating_expense_changes(business_id,expense_id,actor,action,before_data,after_data)
    values(p_business_id,row.id,actor,command,previous,to_jsonb(row));
  return row.id;
end $$;
revoke all on function public.flocktow_save_expense(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.flocktow_save_expense(uuid,jsonb) to authenticated;
commit;
