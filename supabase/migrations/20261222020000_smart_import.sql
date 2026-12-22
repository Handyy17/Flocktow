-- Tahap 4. Only businesses explicitly provisioned by the local seed can write.
-- Marketplace history never calls the manual sale / stock routines.
begin;
create table public.import_settings (
  business_id uuid primary key references public.businesses,
  revision integer not null default 0 check (revision >= 0)
);
create table public.marketplace_stores (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.import_settings,
  platform text not null check (platform in ('Shopee','TikTok')),
  name text not null check (btrim(name)<>''),
  unique(business_id,platform,id)
);

-- Retain the original checks for every non-marketplace order.
alter table public.sales_orders
  add column store_id uuid,
  add column external_id text,
  add column source_state text,
  add column completed_date date,
  add column net_revenue numeric(16,2),
  add foreign key (business_id,platform,store_id) references public.marketplace_stores (business_id,platform,id),
  add unique (business_id,store_id,external_id,platform),
  add check ((store_id is null and external_id is null) or
    (source='marketplace' and store_id is not null and external_id is not null and length(external_id) between 1 and 85)),
  drop constraint sales_orders_state_check,
  drop constraint sales_orders_method_check,
  drop constraint sales_orders_fee_check,
  add constraint sales_state_by_source check (case when source='marketplace'
    then state in ('Selesai','Diproses','Batal','Retur') else state in ('Selesai','Draft','Batal') end),
  add constraint sales_method_by_source check (case when source='marketplace'
    then length(btrim(method)) between 1 and 65 else method in ('Transfer Bank','QRIS','Tunai','E-Wallet') end),
  add constraint sales_fee_by_source check (source='marketplace' or fee>=0);
alter table public.sales_order_items
  add column source_sku text,
  add column source_total numeric(16,2) check (source_total>=0),
  add column returned_units integer not null default 0 check (returned_units between 0 and qty);
create index products_import_sku on public.products (business_id,upper(sku));

-- Settlement events can exist before their order. An adjustment has its own
-- date and identity. Store only the normalized fields, never an entire worksheet.
create table public.marketplace_reports (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null, store_id uuid not null, platform text not null,
  external_id text not null, kind text not null check (kind in ('income','adjust','return','ad')),
  event_key text not null, event_date date, payload jsonb not null,
  version integer not null default 1,
  foreign key (business_id,platform,store_id) references public.marketplace_stores (business_id,platform,id),
  unique(business_id,store_id,external_id,kind,event_key)
);
create table public.import_sessions (
  business_id uuid not null references public.import_settings,
  id uuid not null, actor uuid not null references auth.users,
  revision integer not null, parts integer not null check(parts between 1 and 500),
  row_count integer not null check(row_count between parts and 10000),
  files jsonb not null check(jsonb_typeof(files)='array' and jsonb_array_length(files) between 1 and 50),
  expires_at timestamptz not null default now()+interval '1 hour',
  committed_at timestamptz, changes integer, primary key(business_id,id)
);
create table public.import_staging (
  business_id uuid not null, session_id uuid not null, part integer not null,
  digest bytea not null, payload jsonb,
  primary key(business_id,session_id,part),
  foreign key(business_id,session_id) references public.import_sessions on delete cascade
);
create table public.import_changes (
  business_id uuid not null, session_id uuid not null,
  kind text not null, record_id uuid not null, store_id uuid, external_id text,
  before_data jsonb, after_data jsonb not null, after_version integer not null,
  sample boolean not null default false,
  primary key(business_id,session_id,kind,record_id),
  foreign key(business_id,session_id) references public.import_sessions
);
create index import_changes_order on public.import_changes (business_id,session_id,store_id,external_id);
create index import_changes_sku on public.import_changes (business_id,session_id,(after_data->>'sku')) where kind='product';
-- Trusted examples are loaded only for the synthetic account. Classification
-- compares all normalized columns, including product UUIDs and stored costs.
create table public.import_examples (
  business_id uuid not null references public.import_settings,
  id uuid primary key default gen_random_uuid(), payload jsonb not null
);
do $$
declare t text;
begin
  foreach t in array array['import_settings','marketplace_stores','marketplace_reports','import_sessions',
                           'import_staging','import_changes','import_examples'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy owner_read on public.%I for select to authenticated using
      (exists(select from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid())))',t);
  end loop;
end $$;

create view public.marketplace_orders with (security_invoker=true) as
  select o.business_id, o.id, o.version, o.store_id, o.external_id,
    jsonb_build_object('kind','order','store',o.store_id,'platform',o.platform,'ref',o.external_id,
      'date',o.order_date,'completed',o.completed_date,'original',o.source_state,'state',o.state,
      'method',o.method,'shipStatus',o.ship_status,'payStatus',o.pay_status,'discount',o.discount,
      'items',(select jsonb_agg(jsonb_build_object('sourceSku',i.source_sku,'productId',i.product_id,
        'sku',i.sku,'name',i.name,'variant',i.variant,'qty',i.qty,'price',i.unit_price,'total',i.source_total,
        'expectedCost',i.unit_cost,'restocked',i.returned_units) order by i.position)
        from public.sales_order_items i where i.order_id=o.id)) payload
    from public.sales_orders o where o.source='marketplace' and o.store_id is not null;
create view public.marketplace_expenses with (security_invoker=true) as
  select id,business_id,store_id,platform,event_date as expense_date, payload->>'name' as campaign,
         (payload->>'amount')::numeric(16,2) as amount,version
    from public.marketplace_reports where kind='ad';
-- One signed cash entry per dated payout or correction, independent of order date.
create view public.marketplace_cash with (security_invoker=true) as
  select r.id,r.business_id,r.store_id,r.platform,r.external_id,r.kind,r.event_date as cash_date,
         (case when r.kind='adjust' then r.payload->>'adj' else r.payload->>'net' end)::numeric(16,2) as amount
    from public.marketplace_reports r join public.sales_orders o using(business_id,store_id,platform,external_id)
    where r.kind in ('income','adjust') and r.event_date is not null
      and (case when r.kind='adjust' then r.payload->>'adj' else r.payload->>'net' end)::numeric<>0;
create view public.import_batches with (security_invoker=true) as
  select s.business_id,s.id,s.actor,s.committed_at,s.files,c.sample,count(*) as changes
    from public.import_sessions s join public.import_changes c on (c.business_id,c.session_id)=(s.business_id,s.id)
    where s.committed_at is not null group by s.business_id,s.id,c.sample;
revoke all on public.marketplace_orders,public.marketplace_expenses,public.marketplace_cash,public.import_batches from public,anon,authenticated;
grant select on public.marketplace_orders,public.marketplace_expenses,public.marketplace_cash,public.import_batches to authenticated;

create function flocktow_private.import_owner(b uuid) returns void language plpgsql set search_path='' as $$
begin
  if not exists(select from public.import_settings i join public.businesses m on m.id=i.business_id
                where i.business_id=b and m.owner_id=auth.uid()) then
    raise exception 'Akses impor ditolak.' using errcode='42501';
  end if;
end $$;

create function public.flocktow_stage_import(p_business_id uuid,p_session uuid,p_revision integer,
  p_part integer,p_parts integer,p_count integer,p_files jsonb,p_rows jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  s public.import_sessions%rowtype;
  hash bytea := sha256(convert_to(p_rows::text,'UTF8'));
begin
  perform flocktow_private.import_owner(p_business_id);
  if p_session is null or p_revision is null or p_revision<0 or p_parts is null or p_parts not between 1 and 500
    or p_count is null or p_count not between p_parts and 10000 or p_part is null or p_part not between 1 and p_parts
    or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_typeof(p_files) is distinct from 'array'
    or jsonb_array_length(p_files) not between 1 and 50
    or jsonb_array_length(p_rows) not between 1 and least(200,p_count) or octet_length(p_rows::text)>524288
    or exists(select from jsonb_array_elements(p_files) f where jsonb_typeof(f)<>'string' or length(btrim(f#>>'{}')) not between 1 and 255)
  then raise exception 'Bagian impor tidak valid.'; end if;
  delete from public.import_sessions where business_id=p_business_id and committed_at is null and expires_at<now() and id<>p_session;
  insert into public.import_sessions(business_id,id,actor,revision,parts,row_count,files)
    values(p_business_id,p_session,auth.uid(),p_revision,p_parts,p_count,p_files) on conflict do nothing;
  select * into strict s from public.import_sessions where business_id=p_business_id and id=p_session for update;
  if (s.actor,s.revision,s.parts,s.row_count,s.files) is distinct from (auth.uid(),p_revision,p_parts,p_count,p_files)
      or (s.committed_at is null and s.expires_at<now()) then raise exception 'Sesi impor berubah atau kedaluwarsa.'; end if;
  if s.committed_at is null then
    insert into public.import_staging values(p_business_id,p_session,p_part,hash,p_rows) on conflict do nothing;
  end if;
  if not exists(select from public.import_staging where business_id=p_business_id and session_id=p_session
                and part=p_part and digest=hash) then raise exception 'Isi bagian impor berbeda.'; end if;
  return s.committed_at is not null;
end $$;

create function flocktow_private.import_amount(x jsonb, signed boolean default false)
returns numeric language plpgsql immutable set search_path='' as $$
declare n numeric;
begin
  if jsonb_typeof(x) is distinct from 'number' then raise exception 'Nominal tidak valid.'; end if;
  n := x::text::numeric;
  if abs(n)>1e12 or n<>round(n,2) or (not signed and n<0) then raise exception 'Nominal tidak valid.'; end if;
  return n;
end $$;

create function flocktow_private.write_market_order(b uuid,s uuid,r jsonb) returns void
language plpgsql set search_path='' as $$
declare
  shop uuid := (r->>'store')::uuid;
  remote text := r->>'ref';
  prev public.marketplace_orders%rowtype;
  product public.products%rowtype;
  existing public.sales_order_items%rowtype;
  oid uuid; pid uuid; v integer; i jsonb; pos integer:=0;
  subtotal numeric:=0; hpp numeric:=0; discount numeric:=flocktow_private.import_amount(r->'discount');
  units integer; price numeric; cost numeric; amount numeric; resolved jsonb:='[]';
begin
  if jsonb_typeof(r->'items') is distinct from 'array' or jsonb_array_length(r->'items') not between 1 and 100
     or not r ?& array['date','completed','original','state','method','payStatus','shipStatus']
     or jsonb_typeof(r->'original')<>'string' or length(r->>'original')>70
     or jsonb_typeof(r->'method')<>'string' or length(r->>'method')>65
     or (r->>'date') !~ '^\d{4}-\d\d-\d\d$' or (r->>'completed') !~ '^\d{4}-\d\d-\d\d$'
     or r - array['store','platform','ref','kind','date','completed','original','state','method','payStatus','shipStatus','items','discount'] <> '{}'
  then raise exception 'Data pesanan tidak valid.'; end if;
  select * into prev from public.marketplace_orders where business_id=b and store_id=shop and external_id=remote;
  if prev.payload=r then return; end if;
  for i in select value from jsonb_array_elements(r->'items') loop
    if jsonb_typeof(i->'qty') is distinct from 'number' or (i->>'qty') !~ '^[1-9]\d{0,6}$'
       or (i->>'qty')::int>1000000 or jsonb_typeof(i->'sourceSku') is distinct from 'string'
       or length(btrim(i->>'sourceSku')) not between 1 and 110
       or jsonb_typeof(i->'restocked') is distinct from 'number' or (i->>'restocked') !~ '^\d+$'
       or not i ?& array['productId','name','variant','sku']
       or jsonb_typeof(i->'sku')<>'string' or length(btrim(i->>'sku')) not between 1 and 500
       or jsonb_typeof(i->'name')<>'string' or length(btrim(i->>'name')) not between 1 and 500
       or jsonb_typeof(i->'variant')<>'string' or length(i->>'variant')>500
       or i - array['sourceSku','productId','sku','name','variant','qty','price','total','expectedCost','restocked'] <> '{}'
    then raise exception 'Baris produk impor tidak valid.'; end if;
    units:=(i->>'qty')::int;
    price:=flocktow_private.import_amount(i->'price');
    amount:=flocktow_private.import_amount(i->'total');
    cost:=flocktow_private.import_amount(i->'expectedCost');
    if round(amount/units,2)<>price then raise exception 'Subtotal tidak sesuai.'; end if;
    subtotal:=subtotal+amount;
    hpp:=hpp+units*cost;
    pid:=(i->>'productId')::uuid;
    select * into existing from public.sales_order_items a where a.order_id=prev.id and a.source_sku=i->>'sourceSku'
      order by (a.qty=units and a.source_total=amount) desc,(a.position=jsonb_array_length(resolved)+1) desc,a.position limit 1;
    if found then
      if (existing.product_id,existing.unit_cost,existing.sku,existing.name,existing.variant) is distinct from
        (pid,cost,i->>'sku',i->>'name',i->>'variant') or
        (i->>'restocked')::int<>existing.returned_units or
        (existing.returned_units>0 and (existing.qty<>units or existing.source_total<>amount)) then
        raise exception 'HPP historis atau koreksi retur telah berubah.';
      end if;
    else
      if exists(select from public.products p where p.business_id=b and upper(p.sku)=upper(i->>'sourceSku')
        and p.id is distinct from pid and not exists(select from public.import_changes c
          where c.business_id=b and c.session_id=s and c.kind='product' and c.record_id=p.id))
        then raise exception 'SKU sudah ada di katalog. Muat ulang Penjualan.'; end if;
      if pid is null then
        if i->>'sku' is distinct from i->>'sourceSku' or length(i->>'name')>155 or length(i->>'variant')>80 then
          raise exception 'Periksa produk baru.';
        end if;
        select record_id into pid from public.import_changes where business_id=b and session_id=s
          and kind='product' and after_data->>'sku'=i->>'sku';
        if not found then
          pid:=public.flocktow_create_product(b,i->>'sku',i->>'name',p_variant=>i->>'variant',
            p_category=>'Marketplace',p_location=>'Impor',p_min_stock=>0,p_cost_price=>cost,p_selling_price=>price);
          insert into public.import_changes(business_id,session_id,kind,record_id,after_data,after_version)
            select b,s,'product',pid,to_jsonb(p),1 from public.products p where p.id=pid;
        end if;
        i:=jsonb_set(i,'{productId}',to_jsonb(pid));
      end if;
      select * into product from public.products where id=pid and business_id=b and is_active for update;
      if not found or (product.cost_price,product.sku,product.name,product.variant) is distinct from
        (cost,i->>'sku',i->>'name',i->>'variant') or (i->>'restocked')::int<>0 then
        raise exception 'Katalog atau HPP berubah. Muat ulang Penjualan.';
      end if;
    end if;
    resolved:=resolved||jsonb_build_array(i);
  end loop;
  if discount>subtotal or greatest(subtotal,hpp)*100>9007199254740991 then raise exception 'Total pesanan tidak valid.'; end if;
  -- Reimport may move lines but must never duplicate or drop a correction.
  if (select coalesce(sum(returned_units),0) from public.sales_order_items where order_id=prev.id)
       <> (select sum((x->>'restocked')::int) from jsonb_array_elements(resolved) x)
     or exists(select source_sku,qty,source_total,returned_units from public.sales_order_items
                 where order_id=prev.id and returned_units>0
               except all
               select x->>'sourceSku',(x->>'qty')::int,(x->>'total')::numeric,(x->>'restocked')::int
                 from jsonb_array_elements(resolved) x)
  then raise exception 'Periksa koreksi retur yang sudah disimpan.'; end if;
  insert into public.sales_orders(business_id,created_by,source,order_number,order_date,customer,platform,state,
    ship_status,pay_status,method,discount,fee,notes,item_count,store_id,external_id,source_state,completed_date)
    values(b,auth.uid(),'marketplace','MP-'||shop::text||'-'||remote,(r->>'date')::date,'Pelanggan '||(r->>'platform'),
      r->>'platform',r->>'state',r->>'shipStatus',r->>'payStatus',r->>'method',discount,0,
      'Smart Import · Riwayat tanpa mutasi stok',jsonb_array_length(resolved),shop,remote,r->>'original',(r->>'completed')::date)
    on conflict(business_id,store_id,platform,external_id) do update set order_date=excluded.order_date,
      state=excluded.state,ship_status=excluded.ship_status,pay_status=excluded.pay_status,method=excluded.method,
      discount=excluded.discount,item_count=excluded.item_count,source_state=excluded.source_state,completed_date=excluded.completed_date,
      version=public.sales_orders.version+1,updated_at=now()
    returning id,version into oid,v;
  delete from public.sales_order_items where order_id=oid;
  for i in select value from jsonb_array_elements(resolved) loop
    pos:=pos+1;
    insert into public.sales_order_items(business_id,order_id,product_id,position,sku,name,variant,qty,unit_price,
      unit_cost,source_sku,source_total,returned_units)
      values(b,oid,(i->>'productId')::uuid,pos,i->>'sku',i->>'name',i->>'variant',(i->>'qty')::int,
        (i->>'price')::numeric,(i->>'expectedCost')::numeric,i->>'sourceSku',(i->>'total')::numeric,(i->>'restocked')::int);
  end loop;
  insert into public.import_changes(business_id,session_id,kind,record_id,store_id,external_id,before_data,after_data,after_version)
    values(b,s,'order',oid,shop,remote,prev.payload,jsonb_set(r,'{items}',resolved),v);
end $$;

create function flocktow_private.write_report(b uuid,s uuid,r jsonb) returns void
language plpgsql set search_path='' as $$
declare
  k text:=r->>'kind'; shop uuid:=(r->>'store')::uuid; remote text:=r->>'ref';
  field text; key text; old public.marketplace_reports%rowtype; saved public.marketplace_reports%rowtype;
  fixed text[]:=array['store','ref','platform','kind'];
begin
  if k in ('income','adjust') then
    if not r ?& array['category','event','net','sales','fees','date'] or
       jsonb_typeof(r->'category')<>'string' or jsonb_typeof(r->'event')<>'string' or
       length(r->>'category')>100 or length(r->>'event')>150 or
       r - (fixed||array['date','category','event','net','sales','fees','refund','adj','topup',
                         'admin','service','process','transaction','affiliate','affAds','shipping','returns']) <> '{}'
    then raise exception 'Rincian penghasilan tidak valid.'; end if;
    foreach field in array array['net','sales','fees','refund','adj','topup','admin','service','process',
                                 'transaction','affiliate','affAds','shipping','returns'] loop
      if field in ('net','sales','fees') and r->field='null' then continue; end if;
      perform flocktow_private.import_amount(r->field,field in ('net','sales','refund','adj'));
    end loop;
    key:=jsonb_build_array(r->'date',r->'category',r->'event')::text;
  elsif k='return' then
    if r - (fixed||array['sku','status','reason','qty','refund']) <> '{}' or not r ?& array['sku','status','reason']
      or jsonb_typeof(r->'sku')<>'string' or length(r->>'sku')>110 or jsonb_typeof(r->'status')<>'string'
      or length(btrim(r->>'status')) not between 1 and 60 or jsonb_typeof(r->'reason')<>'string' or length(r->>'reason')>120
      or (r->>'qty') !~ '^\d+$' then raise exception 'Rincian retur tidak valid.'; end if;
    perform flocktow_private.import_amount(r->'qty');
    perform flocktow_private.import_amount(r->'refund');
    key:=r->>'sku';
  elsif k='ad' then
    if r - (fixed||array['date','name','amount']) <> '{}' or jsonb_typeof(r->'name') is distinct from 'string'
      or length(btrim(r->>'name')) not between 1 and 120 or r->>'date' is null then raise exception 'Iklan tidak valid.'; end if;
    perform flocktow_private.import_amount(r->'amount');
    key:=r->>'date';
  else raise exception 'Jenis laporan tidak valid.';
  end if;
  if r->>'date' !~ '^\d{4}-\d\d-\d\d$' then raise exception 'Tanggal tidak valid.'; end if;
  select * into old from public.marketplace_reports where business_id=b and store_id=shop and external_id=remote
    and kind=k and event_key=key;
  if old.payload=r then return; end if;
  insert into public.marketplace_reports(business_id,store_id,platform,external_id,kind,event_key,event_date,payload)
    values(b,shop,r->>'platform',remote,k,key,(r->>'date')::date,r)
    on conflict(business_id,store_id,external_id,kind,event_key) do update set payload=excluded.payload,
      event_date=excluded.event_date,version=public.marketplace_reports.version+1 returning * into saved;
  insert into public.import_changes(business_id,session_id,kind,record_id,store_id,external_id,before_data,after_data,after_version)
    values(b,s,k,saved.id,shop,remote,old.payload,r,saved.version);
end $$;

-- Recompute from the combined ledger, including reports received earlier.
-- Do not subtract component fees or refunds a second time.
create function flocktow_private.reconcile_market(b uuid,s uuid,shop uuid,remote text)
returns void language plpgsql set search_path='' as $$
declare
  o public.sales_orders%rowtype;
  gross numeric; refund numeric; sales numeric; net numeric; fees numeric; topup numeric;
  paid boolean; recognized boolean; sample_match boolean;
begin
  select * into o from public.sales_orders where business_id=b and store_id=shop and external_id=remote for update;
  if found then
    select sum(source_total) into gross from public.sales_order_items where order_id=o.id;
    select count(*) filter(where kind='income')>0,
      greatest(0,sum((payload->>'refund')::numeric)),
      case when bool_and(payload->>'sales' is not null) filter(where kind='income')
           then sum((payload->>'sales')::numeric) filter(where kind='income') end,
      case when bool_and(payload->>'net' is not null) filter(where kind='income')
           then sum(case when kind='adjust' then (payload->>'adj')::numeric else (payload->>'net')::numeric end) end,
      coalesce(sum(case when kind='income' then coalesce((payload->>'fees')::numeric,
        (select sum((payload->>f)::numeric) from unnest(array['admin','service','process','transaction',
          'affiliate','affAds','shipping','returns']) f)) else 0 end - (payload->>'adj')::numeric),0),
      coalesce(sum((payload->>'topup')::numeric),0)
      into paid,refund,sales,net,fees,topup from public.marketplace_reports
      where business_id=b and store_id=shop and external_id=remote and kind in ('income','adjust');
    if refund>gross+1 then raise exception 'Refund melebihi subtotal.'; end if;
    recognized:=o.state='Selesai' or (o.state='Retur' and paid);
    sales:=coalesce(sales,gross-o.discount-refund);
    fees:=coalesce(sales-net-topup,fees);
    update public.sales_orders set fee=case when recognized then fees else 0 end,
      net_revenue=case when recognized then sales else 0 end where id=o.id;
  end if;
  -- All existing and incoming records of the same order must be exact matches.
  -- Never classify a replacement of unrelated rows, an ad or a new SKU as a sample.
  select not exists (
    select 1 from (
      select payload from public.marketplace_orders where business_id=b and store_id=shop and external_id=remote
      union all select payload from public.marketplace_reports where business_id=b and store_id=shop and external_id=remote and kind<>'ad'
      union all select before_data from public.import_changes where business_id=b and session_id=s and store_id=shop
        and external_id=remote and before_data is not null and kind<>'ad'
    ) rows where not exists(select from public.import_examples x where x.business_id=b and x.payload=rows.payload)
  ) into sample_match;
  if sample_match then
    update public.import_changes set sample=true where business_id=b and session_id=s and store_id=shop
      and external_id=remote and kind<>'ad';
  end if;
end $$;

create function public.flocktow_import_sales(p_business_id uuid,p_session uuid,p_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare
  b uuid:=p_business_id; s uuid:=p_session; session public.import_sessions%rowtype;
  rev integer; total integer; row_data jsonb; affected record;
begin
  perform flocktow_private.import_owner(b);
  select * into session from public.import_sessions where business_id=b and id=s and actor=auth.uid() for update;
  if not found or session.revision is distinct from p_revision then raise exception 'Sesi impor tidak valid.'; end if;
  if session.committed_at is not null then return session.changes; end if;
  if session.expires_at<now() then raise exception 'Sesi impor kedaluwarsa.'; end if;
  select revision into rev from public.import_settings where business_id=b for update;
  if rev is distinct from p_revision then raise exception 'Data impor telah berubah. Muat ulang dan periksa pratinjau.'; end if;
  if not exists(select from public.import_staging where business_id=b and session_id=s having count(*)=session.parts
    and sum(jsonb_array_length(payload))=session.row_count) then raise exception 'Bagian impor belum lengkap.'; end if;
  -- Match the product lock order used by manual sales.
  perform 1 from public.products p where p.business_id=b and p.id in (
    select (i->>'productId')::uuid from public.import_staging a cross join lateral jsonb_array_elements(a.payload) r
      cross join lateral jsonb_array_elements(r->'items') i where a.business_id=b and a.session_id=s
  ) order by p.id for update;
  for row_data in select r.value from public.import_staging a cross join lateral jsonb_array_elements(a.payload)
    with ordinality r where a.business_id=b and a.session_id=s order by a.part,r.ordinality loop
    if not exists(select from public.marketplace_stores t where t.business_id=b and t.id=(row_data->>'store')::uuid
      and t.id::text=row_data->>'store'
      and t.platform=row_data->>'platform') then raise exception 'Akses toko ditolak.' using errcode='42501'; end if;
    if jsonb_typeof(row_data->'ref') is distinct from 'string' or length(btrim(row_data->>'ref')) not between 1 and 120
       or row_data->>'ref'<>btrim(row_data->>'ref')
       or (row_data->>'kind'<>'ad' and ((row_data->>'ref') !~ '^[a-zA-Z0-9_./-]{1,85}$'
         or (row_data->>'ref') ~* '^[0-9.]+e[+-]?\d+$')) then raise exception 'ID sumber tidak valid.'; end if;
    if row_data->>'kind'='order' then perform flocktow_private.write_market_order(b,s,row_data);
    else perform flocktow_private.write_report(b,s,row_data);
    end if;
  end loop;
  for affected in select distinct store_id,external_id from public.import_changes where business_id=b and session_id=s
    and kind not in ('ad','product') loop
    perform flocktow_private.reconcile_market(b,s,affected.store_id,affected.external_id);
  end loop;
  -- Do not commit an import that would exceed the paginated reader's limits.
  if (select count(*) from public.products where business_id=b)>10000
    or (select count(*) from public.sales_orders where business_id=b and source='marketplace')>10000
    or (select count(*) from public.marketplace_reports where business_id=b)>10000
  then raise exception 'Jumlah data melampaui batas 10.000 baris per tabel.'; end if;
  select count(*) into total from public.import_changes where business_id=b and session_id=s;
  if total>0 then update public.import_settings set revision=rev+1 where business_id=b; end if;
  update public.import_sessions set changes=total,committed_at=now() where business_id=b and id=s;
  update public.import_staging set payload=null where business_id=b and session_id=s;
  return total;
end $$;

create function public.flocktow_correct_return(p_business_id uuid,p_store uuid,p_ref text,p_revision integer,p_units integer[])
returns void language plpgsql security definer set search_path='' as $$
declare o public.sales_orders%rowtype;
begin
  perform flocktow_private.import_owner(p_business_id);
  update public.import_settings set revision=revision+1 where business_id=p_business_id and revision=p_revision;
  if not found then raise exception 'Data retur berubah. Muat ulang Penjualan.'; end if;
  select * into o from public.sales_orders where business_id=p_business_id and store_id=p_store and external_id=p_ref
    and source='marketplace' and state in ('Selesai','Retur') for update;
  if not found or cardinality(p_units) is distinct from o.item_count or not exists (
    select from public.marketplace_reports where business_id=p_business_id and store_id=p_store and external_id=p_ref
      and (kind='return' or (kind='income' and (payload->>'refund')::numeric>0)))
    or (o.state='Retur' and not exists(select from public.marketplace_reports where store_id=p_store
      and external_id=p_ref and kind='income')) then raise exception 'Retur tidak tersedia.'; end if;
  update public.sales_order_items set returned_units=p_units[position] where order_id=o.id;
  update public.sales_orders set version=version+1,updated_at=now() where id=o.id;
end $$;
revoke all on function flocktow_private.import_owner(uuid),flocktow_private.import_amount(jsonb,boolean),
  flocktow_private.write_report(uuid,uuid,jsonb),flocktow_private.write_market_order(uuid,uuid,jsonb),
  flocktow_private.reconcile_market(uuid,uuid,uuid,text),public.flocktow_import_sales(uuid,uuid,integer),
  public.flocktow_stage_import(uuid,uuid,integer,integer,integer,integer,jsonb,jsonb),
  public.flocktow_correct_return(uuid,uuid,text,integer,integer[]) from public,anon,authenticated;
grant execute on function public.flocktow_import_sales(uuid,uuid,integer),
  public.flocktow_stage_import(uuid,uuid,integer,integer,integer,integer,jsonb,jsonb),
  public.flocktow_correct_return(uuid,uuid,text,integer,integer[]) to authenticated;
commit;
