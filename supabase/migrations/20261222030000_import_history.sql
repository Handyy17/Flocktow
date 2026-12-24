-- Tahap 5. The unit of Undo is a group within a committed session, never a
-- filename, date range, order prefix or client-supplied list of rows.
begin;

create table public.import_undos (
  business_id uuid not null, session_id uuid not null, sample boolean not null,
  actor uuid not null references auth.users, undone_at timestamptz not null default clock_timestamp(),
  revision integer not null, preserved text[] not null,
  primary key (business_id,session_id,sample),
  foreign key (business_id,session_id) references public.import_sessions,
  unique (business_id,revision)
);
alter table public.import_undos enable row level security;
revoke all on public.import_undos from public,anon,authenticated;
grant select on public.import_undos to authenticated;
create policy owner_read on public.import_undos for select to authenticated using
  (exists(select from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid())));

create index import_related on public.import_changes (business_id,store_id,external_id,session_id);
create index import_record on public.import_changes (business_id,kind,record_id);
create index import_sequence on public.import_sessions (business_id,revision desc) where committed_at is not null;

-- Keep after_version and both snapshots immutable. If the next import is
-- reversed the restored row gets a new, increasing version. Only matching
-- predecessors may then expect that version. A manual edit breaks the chain.
alter table public.import_changes
  add column expected_version integer,
  add column linked_version integer,
  add column linked_hash bytea;

-- For Tahap 4, the latest order snapshot at that revision supplies the last
-- known version. Unexplained version gaps (e.g. corrections) fail closed.
update public.import_changes c set linked_version=(
  select a.after_version from public.import_changes a join public.import_sessions h
    on (h.business_id,h.id)=(a.business_id,a.session_id)
  where a.business_id=c.business_id and a.store_id=c.store_id and a.external_id=c.external_id
    and a.kind='order' and h.revision<=s.revision
  order by h.revision desc limit 1
) from public.import_sessions s where (s.business_id,s.id)=(c.business_id,c.session_id)
  and c.kind in ('income','adjust','return','order');

-- Reconciliation can change fees without replacing the order. Capture the
-- final order and its lines even for report-only imports. Exclude generated
-- line IDs, timestamps and version (checked separately).
create function flocktow_private.order_digest(o public.sales_orders, payload jsonb)
returns bytea language sql immutable strict set search_path='' as $$
  select sha256(convert_to(jsonb_build_array(to_jsonb(o)-array['version','created_at','updated_at'],payload)::text,'UTF8'))
$$;
create function flocktow_private.capture_import_versions() returns trigger language plpgsql set search_path='' as $$
begin
  update public.import_changes c set linked_version=o.version,
    linked_hash=flocktow_private.order_digest(o,m.payload)
    from public.sales_orders o join public.marketplace_orders m on m.id=o.id
    where c.business_id=new.business_id and c.session_id=new.id and c.kind in ('order','income','adjust','return')
      and (o.business_id,o.store_id,o.external_id)=(c.business_id,c.store_id,c.external_id);
  return new;
end $$;
create trigger capture_import_versions after update of committed_at on public.import_sessions
  for each row when (old.committed_at is null and new.committed_at is not null and new.changes>0)
  execute function flocktow_private.capture_import_versions();

create or replace view public.import_batches with (security_invoker=true) as
  select s.business_id,s.id,s.actor,s.committed_at,s.files,c.sample,count(*) as changes,
    s.revision,u.undone_at,u.preserved,
    bool_or(c.kind='csv') as csv,
    array_agg(distinct c.after_data->>'platform' order by c.after_data->>'platform')
      filter(where c.kind<>'product') as platforms,
    min(c.after_data->>'date') as first_date,max(c.after_data->>'date') as last_date,
    count(*) filter(where c.kind in ('order','csv') and c.before_data is null) as created,
    count(*) filter(where c.kind='order' and c.before_data is not null) as updated,
    count(*) filter(where c.kind in ('income','adjust')) as ledger,
    count(*) filter(where c.kind='return') as returns,
    count(*) filter(where c.kind='ad') as ads,
    count(*) filter(where c.kind='product') as sku,
    coalesce(jsonb_agg(distinct jsonb_build_array(c.store_id,c.after_data->>'platform',c.external_id))
      filter(where c.kind not in ('product','ad')),'[]') as refs
  from public.import_sessions s join public.import_changes c on (c.business_id,c.session_id)=(s.business_id,s.id)
    left join public.import_undos u on (u.business_id,u.session_id,u.sample)=(c.business_id,c.session_id,c.sample)
  where s.committed_at is not null group by s.business_id,s.id,c.sample,u.undone_at,u.preserved;

-- CSV uses the manual sales stock ledger. Capture every field used to
-- compensate the sale; a modified line cannot change the amount returned.
create function flocktow_private.csv_snapshot(o public.sales_orders) returns jsonb
language sql stable strict set search_path='' as $$
  select (to_jsonb(o)-array['created_at','updated_at']) || jsonb_build_object('date',o.order_date,
    'items',(select jsonb_agg(to_jsonb(i) order by i.position) from public.sales_order_items i where i.order_id=o.id))
$$;

create function flocktow_private.write_csv_sale(b uuid,s uuid,r jsonb) returns void
language plpgsql set search_path='' as $$
declare
  sale public.sales_orders%rowtype; product public.products%rowtype;
  line jsonb; subtotal numeric:=0; hpp numeric:=0; pos integer:=0; cost numeric; price numeric; units integer;
begin
  if r->>'kind' is distinct from 'csv' or jsonb_typeof(r->'ref') is distinct from 'string'
     or length(btrim(r->>'ref')) not between 1 and 120 or btrim(r->>'ref')<>r->>'ref'
     or (r->>'ref') ~ '[[:cntrl:]]' or (r->>'ref') ~* '^[0-9.]+e[+-]?\d+$'
     or jsonb_typeof(r->'customer') is distinct from 'string' or (r->>'date') !~ '^\d{4}-\d\d-\d\d$'
     or jsonb_typeof(r->'items') is distinct from 'array' or jsonb_array_length(r->'items') not between 1 and 100
     or r-array['kind','ref','date','customer','platform','shipStatus','payStatus','discount','fee','items']<>'{}'
  then raise exception 'Data CSV tidak valid.'; end if;
  insert into public.sales_orders (business_id,created_by,source,order_number,order_date,customer,platform,
    state,ship_status,pay_status,method,discount,fee,notes,item_count)
  values (b,auth.uid(),'flocktow_csv',r->>'ref',(r->>'date')::date,btrim(r->>'customer'),r->>'platform',
    'Selesai',r->>'shipStatus',r->>'payStatus','Transfer Bank',flocktow_private.import_amount(r->'discount'),
    flocktow_private.import_amount(r->'fee'),'Impor CSV',jsonb_array_length(r->'items'))
  on conflict (business_id,order_number) do nothing returning * into sale;
  if not found then raise exception 'Nomor order % sudah tersedia.',r->>'ref'; end if;
  for line in select value from jsonb_array_elements(r->'items') loop
    if jsonb_typeof(line->'qty') is distinct from 'number' or (line->>'qty') !~ '^[1-9]\d{0,8}$'
       or jsonb_typeof(line->'sku') is distinct from 'string'
       or line-array['sku','productId','qty','price','expectedCost']<>'{}'
    then raise exception 'Baris produk CSV tidak valid.'; end if;
    units:=(line->>'qty')::int;
    cost:=flocktow_private.import_amount(line->'expectedCost');
    price:=flocktow_private.import_amount(line->'price');
    select * into product from public.products where business_id=b and id=(line->>'productId')::uuid
      and sku=line->>'sku' and is_active and cost_price=cost for update;
    if not found then raise exception 'Produk atau HPP berubah. Muat ulang Penjualan.'; end if;
    subtotal:=subtotal+units*price;
    hpp:=hpp+units*cost;
  end loop;
  if sale.discount>subtotal or greatest(subtotal,hpp,abs(subtotal-sale.discount-hpp-sale.fee))*100>9007199254740991
    then raise exception 'Total CSV tidak valid.'; end if;
  perform flocktow_private.sale_stock(sale,null,r->'items');
  for line in select value from jsonb_array_elements(r->'items') loop
    pos:=pos+1;
    insert into public.sales_order_items(business_id,order_id,product_id,position,sku,name,variant,qty,unit_price,unit_cost)
      select b,sale.id,id,pos,sku,name,variant,(line->>'qty')::int,(line->>'price')::numeric,cost_price
      from public.products where business_id=b and id=(line->>'productId')::uuid;
  end loop;
  insert into public.import_changes(business_id,session_id,kind,record_id,external_id,after_data,after_version)
    values(b,s,'csv',sale.id,sale.order_number,flocktow_private.csv_snapshot(sale),sale.version);
end $$;

create function public.flocktow_import_csv(p_business_id uuid,p_session uuid,p_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare b uuid:=p_business_id; s uuid:=p_session; batch public.import_sessions%rowtype; r jsonb;
begin
  perform flocktow_private.import_owner(b);
  select * into batch from public.import_sessions where business_id=b and id=s and actor=auth.uid() for update;
  if not found or batch.revision is distinct from p_revision then raise exception 'Sesi impor tidak valid.'; end if;
  if batch.committed_at is not null then return batch.changes; end if;
  if batch.expires_at<now() or jsonb_array_length(batch.files)<>1 or not exists (
    select from public.import_staging where business_id=b and session_id=s having count(*)=batch.parts
      and sum(jsonb_array_length(payload))=batch.row_count)
  then raise exception 'Bagian CSV belum lengkap atau kedaluwarsa.'; end if;
  update public.import_settings set revision=revision+1 where business_id=b and revision=p_revision;
  if not found then raise exception 'Data impor telah berubah. Muat ulang dan periksa pratinjau.'; end if;
  perform 1 from public.products p where p.business_id=b and p.id in (
    select (i->>'productId')::uuid from public.import_staging a cross join lateral jsonb_array_elements(a.payload) x
      cross join lateral jsonb_array_elements(x->'items') i where a.business_id=b and a.session_id=s
  ) order by p.id for update;
  for r in select x.value from public.import_staging a cross join lateral jsonb_array_elements(a.payload)
    with ordinality x where a.business_id=b and a.session_id=s order by a.part,x.ordinality loop
    perform flocktow_private.write_csv_sale(b,s,r);
  end loop;
  -- Allow for a future compensation per distinct order/product, including
  -- CSV sales from earlier sessions that are still active.
  if (select count(*) from public.sales_orders where business_id=b and source<>'marketplace')>10000
    or (select count(*) from public.stock_movements where business_id=b) +
       (select count(distinct (i.order_id,i.product_id)) from public.sales_orders o
        join public.sales_order_items i on i.order_id=o.id where o.business_id=b and o.source='flocktow_csv')>10000
  then raise exception 'Pesanan atau mutasi termasuk kompensasi Undo melampaui batas 10.000 baris per tabel.'; end if;
  update public.import_sessions set changes=batch.row_count,committed_at=now() where business_id=b and id=s;
  update public.import_staging set payload=null where business_id=b and session_id=s;
  return batch.row_count;
end $$;

-- The preview is read-only. Confirmation calls this same function again
-- after locking the business revision and the affected live rows.
create function flocktow_private.undo_plan(b uuid,s uuid,example boolean) returns jsonb
language plpgsql stable set search_path='' as $$
declare
  batch public.import_sessions%rowtype; rev integer; later record; bad text;
  remove_ids uuid[]; keep text[]; guard text;
begin
  select * into batch from public.import_sessions where business_id=b and id=s and committed_at is not null;
  if not found or not exists(select from public.import_changes where business_id=b and session_id=s and sample=example)
    or batch.changes is distinct from (select count(*)::int from public.import_changes where business_id=b and session_id=s)
  then raise exception 'Riwayat impor tidak tersedia atau tidak lengkap.'; end if;
  if exists(select from public.import_undos where business_id=b and session_id=s and sample=example)
    then raise exception 'Impor ini sudah dibatalkan.'; end if;
  select revision into strict rev from public.import_settings where business_id=b;

  -- One store owns a reference namespace. Income, adjustments and returns
  -- for the same order depend on each other. Ads depend on their own event.
  with changes as (
    select kind,record_id,store_id,external_id from public.import_changes
      where business_id=b and session_id=s and sample=example
  ), related as (
    select x.session_id,x.sample from changes c join public.import_changes x
      on x.business_id=b and x.kind='ad' and x.record_id=c.record_id where c.kind='ad'
    union all
    select x.session_id,x.sample from changes c join public.import_changes x
      on x.business_id=b and x.store_id=c.store_id and x.external_id=c.external_id
      where c.kind in ('order','income','adjust','return') and x.kind in ('order','income','adjust','return')
  )
  select h.id,x.sample,h.committed_at into later
    from related x join public.import_sessions h on h.business_id=b and h.id=x.session_id
    where h.committed_at is not null
      and h.revision>batch.revision and not exists(select from public.import_undos u
        where (u.business_id,u.session_id,u.sample)=(b,x.session_id,x.sample))
    order by h.revision desc limit 1;
  if found then
    return jsonb_build_object('blocked',jsonb_build_object('at',later.committed_at,'sample',later.sample,
      'platforms',(select platforms from public.import_batches where business_id=b and id=later.id and sample=later.sample)));
  end if;

  select c.external_id into bad from public.import_changes c
    left join public.sales_orders o on o.business_id=b and o.store_id=c.store_id and o.external_id=c.external_id
    left join public.marketplace_orders m on m.id=o.id
    left join public.marketplace_reports r on r.business_id=b and r.id=c.record_id
    left join public.sales_orders v on v.business_id=b and v.id=c.record_id and v.source='flocktow_csv'
    where c.business_id=b and c.session_id=s and c.sample=example and (
      (c.kind in ('order','income','adjust','return') and (
        c.linked_version is distinct from o.version or
        (c.linked_hash is not null and c.linked_hash is distinct from flocktow_private.order_digest(o,m.payload)) or
        -- Old report-only sessions have no digest. Require their linked
        -- order to still match a trusted Tahap 4 order snapshot.
        (c.linked_hash is null and c.linked_version is not null and (
          o.customer is distinct from 'Pelanggan '||o.platform or
          o.notes is distinct from 'Smart Import · Riwayat tanpa mutasi stok' or
          o.order_number is distinct from 'MP-'||o.store_id::text||'-'||o.external_id or
          o.item_count is distinct from jsonb_array_length(m.payload->'items') or
          not exists(select from public.import_changes a where a.business_id=b and a.kind='order'
            and a.record_id=m.id and coalesce(a.expected_version,a.after_version)=m.version and a.after_data=m.payload)
        ))))
      or case
        when c.kind='product' then false
        when c.kind='csv' then c.after_data is distinct from flocktow_private.csv_snapshot(v)
        when c.kind='order' then (m.id,m.version,m.payload) is distinct from
          (c.record_id,coalesce(c.expected_version,c.after_version),c.after_data)
        when c.kind in ('income','adjust','return','ad') then
          (r.kind,r.store_id,r.external_id,r.platform,r.event_key,r.event_date,r.version,r.payload) is distinct from
          (c.kind,c.store_id,c.external_id,c.after_data->>'platform',
           case c.kind when 'ad' then c.after_data->>'date' when 'return' then c.after_data->>'sku'
             else jsonb_build_array(c.after_data->'date',c.after_data->'category',c.after_data->'event')::text end,
           (c.after_data->>'date')::date,
           coalesce(c.expected_version,c.after_version),c.after_data)
        else true end
    ) limit 1;
  if found then
    return jsonb_build_object('error',format('Data %s sudah diubah atau dihapus setelah impor. Undo dihentikan untuk menjaga perubahan tersebut.',bad));
  end if;

  if exists(select from public.import_changes where business_id=b and session_id=s and sample=example and kind='csv')
     and (select count(*) from public.stock_movements where business_id=b) +
         (select count(distinct (i.order_id,i.product_id)) from public.import_changes a
          join public.sales_order_items i on i.order_id=a.record_id
          where a.business_id=b and a.session_id=s and a.sample=example and a.kind='csv')>10000
  then return jsonb_build_object('error','Kompensasi stok melampaui batas 10.000 mutasi. Undo dihentikan.'); end if;

  -- An added product may be removed only if the master still exactly matches
  -- and no stock entry, surviving sale or restored basket needs its UUID.
  -- A different active import may hold its only remaining reference in a
  -- before-image, e.g. a later replacement of the entire basket.
  with restorable as (
    select distinct (i->>'productId')::uuid as id from public.import_changes a
      cross join lateral jsonb_array_elements(a.before_data->'items') i
      where a.business_id=b and a.kind='order' and a.before_data is not null
        and not exists(select from public.import_undos u
          where (u.business_id,u.session_id,u.sample)=(b,a.session_id,a.sample))
  ), candidates as (
    select p.id,c.after_data->>'sku' as sku,
      p.stock_qty=0 and p is not distinct from jsonb_populate_record(null::public.products,c.after_data)
      and not exists(select from public.stock_movements where business_id=b and product_id=p.id)
      and not exists(select from public.sales_order_items i where i.business_id=b and i.product_id=p.id
        and not exists(select from public.import_changes a where a.business_id=b and a.session_id=s
          and a.sample=example and a.kind='order' and a.record_id=i.order_id))
      and not exists(select from restorable a where a.id=p.id)
      as removable
    from public.import_changes c join public.products p on p.business_id=c.business_id and p.id=c.record_id
    where c.business_id=b and c.session_id=s and c.sample=example and c.kind='product'
  )
  select coalesce(array_agg(id order by id) filter(where removable),'{}'),
         coalesce(array_agg(sku order by sku) filter(where not removable),'{}')
    into remove_ids,keep from candidates;
  guard:=encode(sha256(convert_to(jsonb_build_array(b,s,example,rev,remove_ids,keep)::text,'UTF8')),'hex');
  return jsonb_build_object('guard',guard,'removed',cardinality(remove_ids),'ids',remove_ids,'preserved',keep);
end $$;

create function public.flocktow_preview_undo(p_business_id uuid,p_session uuid,p_sample boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform flocktow_private.import_owner(p_business_id);
  return flocktow_private.undo_plan(p_business_id,p_session,p_sample)-'ids';
end $$;

-- Restore historical unit costs, mappings and confirmed returns directly
-- from the protected audit snapshot. The current catalog cannot reprice them.
create function flocktow_private.restore_market_order(c public.import_changes)
returns integer language plpgsql set search_path='' as $$
declare r jsonb:=c.before_data; v integer;
begin
  update public.sales_orders set order_date=(r->>'date')::date,state=r->>'state',
    ship_status=r->>'shipStatus',pay_status=r->>'payStatus',method=r->>'method',
    discount=(r->>'discount')::numeric,item_count=jsonb_array_length(r->'items'),
    source_state=r->>'original',completed_date=(r->>'completed')::date,version=version+1,updated_at=now()
    where id=c.record_id and business_id=c.business_id and source='marketplace' returning version into strict v;
  insert into public.sales_order_items(business_id,order_id,product_id,position,sku,name,variant,qty,unit_price,
    unit_cost,source_sku,source_total,returned_units)
    select c.business_id,c.record_id,(i->>'productId')::uuid,n,i->>'sku',i->>'name',i->>'variant',(i->>'qty')::int,
      (i->>'price')::numeric,(i->>'expectedCost')::numeric,i->>'sourceSku',(i->>'total')::numeric,(i->>'restocked')::int
    from jsonb_array_elements(r->'items') with ordinality rows(i,n);
  return v;
end $$;

create function public.flocktow_undo_import(p_business_id uuid,p_session uuid,p_sample boolean,p_guard text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  b uuid:=p_business_id; s uuid:=p_session; example boolean:=p_sample; rev integer; plan jsonb;
  c public.import_changes%rowtype; v integer; sale public.sales_orders%rowtype; affected record;
begin
  perform flocktow_private.import_owner(b);
  select revision into strict rev from public.import_settings where business_id=b for update;
  if exists(select from public.import_undos where business_id=b and session_id=s and sample=example)
    then return false; end if;
  -- Use the same product lock order as sales. Stock intake between preview
  -- and confirmation remains valid and CSV restores only its own quantities.
  perform 1 from public.products p where p.business_id=b and p.id in (
    select record_id from public.import_changes where business_id=b and session_id=s and sample=example and kind='product'
    union all select i.product_id from public.import_changes a join public.sales_order_items i on i.order_id=a.record_id
      where a.business_id=b and a.session_id=s and a.sample=example and a.kind='csv'
  ) order by p.id for update;
  perform 1 from public.sales_orders o where o.business_id=b and exists (
    select from public.import_changes a where a.business_id=b and a.session_id=s and a.sample=example
      and ((a.kind='csv' and a.record_id=o.id) or (a.kind not in ('product','ad')
        and a.store_id=o.store_id and a.external_id=o.external_id))
  ) order by o.id for update;
  perform 1 from public.sales_order_items i join public.import_changes a on i.order_id=a.record_id
    where a.business_id=b and a.session_id=s and a.sample=example and a.kind in ('order','csv') for update of i;
  perform 1 from public.marketplace_reports r join public.import_changes a on r.id=a.record_id
    where a.business_id=b and a.session_id=s and a.sample=example for update of r;
  plan:=flocktow_private.undo_plan(b,s,example);
  if plan ? 'blocked' then raise exception 'Batalkan impor terkait yang lebih baru terlebih dahulu.'; end if;
  if plan ? 'error' then raise exception '%',plan->>'error'; end if;
  if p_guard is null or p_guard is distinct from plan->>'guard'
    then raise exception 'Data berubah. Periksa kembali dampak Undo.'; end if;

  for c in select * from public.import_changes where business_id=b and session_id=s and sample=example
      and kind<>'product' order by kind,record_id loop
    if c.kind in ('order','csv') then
      if c.kind='csv' then
        select * into strict sale from public.sales_orders where business_id=b and id=c.record_id and source='flocktow_csv';
        sale.state:='Batal';
        perform flocktow_private.sale_stock(sale,'Selesai','[]');
      end if;
      delete from public.sales_order_items where business_id=b and order_id=c.record_id;
      if c.before_data is null then
        delete from public.sales_orders where business_id=b and id=c.record_id;
      else
        v:=flocktow_private.restore_market_order(c);
        update public.import_changes a set linked_version=v where a.business_id=b and a.session_id<>s
          and a.store_id=c.store_id and a.external_id=c.external_id and a.linked_version=c.after_version-1
          and not exists(select from public.import_undos u where (u.business_id,u.session_id,u.sample)=(b,a.session_id,a.sample));
      end if;
    elsif c.before_data is null then
      delete from public.marketplace_reports where business_id=b and id=c.record_id;
    else
      update public.marketplace_reports set payload=c.before_data,event_date=(c.before_data->>'date')::date,version=version+1
        where business_id=b and id=c.record_id returning version into strict v;
    end if;
    if c.before_data is not null then
      update public.import_changes a set expected_version=v where a.business_id=b and a.session_id<>s
        and a.kind=c.kind and a.record_id=c.record_id and a.after_data=c.before_data
        and coalesce(a.expected_version,a.after_version)=c.after_version-1
        and not exists(select from public.import_undos u where (u.business_id,u.session_id,u.sample)=(b,a.session_id,a.sample));
    end if;
  end loop;
  for affected in select distinct store_id,external_id from public.import_changes where business_id=b and session_id=s
      and sample=example and kind in ('order','income','adjust','return') loop
    -- No session to reclassify: the original sample attribution is immutable.
    perform flocktow_private.reconcile_market(b,null,affected.store_id,affected.external_id);
  end loop;
  delete from public.products where business_id=b and id in (select value::uuid from jsonb_array_elements_text(plan->'ids'));
  insert into public.import_undos(business_id,session_id,sample,actor,revision,preserved)
    values(b,s,example,auth.uid(),rev+1,array(select jsonb_array_elements_text(plan->'preserved')));
  update public.import_settings set revision=rev+1 where business_id=b;
  return true;
end $$;

revoke all on function flocktow_private.order_digest(public.sales_orders,jsonb),
  flocktow_private.capture_import_versions(),flocktow_private.csv_snapshot(public.sales_orders),
  flocktow_private.write_csv_sale(uuid,uuid,jsonb),flocktow_private.undo_plan(uuid,uuid,boolean),
  flocktow_private.restore_market_order(public.import_changes),
  public.flocktow_preview_undo(uuid,uuid,boolean),public.flocktow_undo_import(uuid,uuid,boolean,text),
  public.flocktow_import_csv(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.flocktow_preview_undo(uuid,uuid,boolean),
  public.flocktow_undo_import(uuid,uuid,boolean,text),public.flocktow_import_csv(uuid,uuid,integer) to authenticated;
commit;
