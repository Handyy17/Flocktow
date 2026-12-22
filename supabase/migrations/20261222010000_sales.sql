-- Tahap 3. Manual orders only. Import and Undo will have separate entry points.
begin;

create table public.sales_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  created_by uuid not null references auth.users(id),
  order_number text not null check (btrim(order_number) <> ''),
  source text not null check (source in ('manual', 'flocktow_csv', 'marketplace')),
  request_id uuid,
  request_hash bytea,
  order_date date not null check (order_date between date '0001-01-01' and date '9999-12-31'),
  customer text not null check (length(btrim(customer)) between 1 and 250),
  platform text not null check (platform in ('TikTok','Shopee','Instagram','WhatsApp','Offline')),
  state text not null check (state in ('Selesai','Draft','Batal')),
  ship_status text not null check (ship_status in ('Belum Dikirim','Dikirim')),
  pay_status text not null check (pay_status in ('Belum Lunas','Lunas')),
  method text not null check (method in ('Transfer Bank','QRIS','Tunai','E-Wallet')),
  discount numeric(16,2) not null check (discount >= 0),
  fee numeric(16,2) not null check (fee >= 0),
  notes text not null check (length(notes) <= 4000),
  item_count integer not null check (item_count between 1 and 100),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, order_number),
  unique (business_id, request_id),
  unique (business_id, id),
  check (source <> 'manual' or (request_id is not null and request_hash is not null))
);
create index sales_orders_period on public.sales_orders (business_id, order_date desc, order_number desc);

alter table public.products add constraint products_business_product_key unique (business_id, id);
create table public.sales_order_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  order_id uuid not null,
  product_id uuid not null,
  position integer not null check (position between 1 and 100),
  sku text not null,
  name text not null,
  variant text not null,
  qty integer not null check (qty > 0),
  unit_price numeric(16,2) not null check (unit_price >= 0),
  unit_cost numeric(16,2) not null check (unit_cost >= 0),
  foreign key (business_id, order_id) references public.sales_orders(business_id, id),
  foreign key (business_id, product_id) references public.products(business_id, id),
  unique (order_id, position) deferrable initially deferred
);
create index sales_order_items_product on public.sales_order_items (business_id, product_id);

alter table public.sales_orders enable row level security;
alter table public.sales_order_items enable row level security;
revoke all on public.sales_orders, public.sales_order_items from public, anon, authenticated;
grant select on public.sales_orders, public.sales_order_items to authenticated;
create policy sales_owner_read on public.sales_orders for select to authenticated
  using (exists (select from public.businesses b where b.id = business_id and b.owner_id = (select auth.uid())));
create policy sales_items_owner_read on public.sales_order_items for select to authenticated
  using (exists (select from public.businesses b where b.id = business_id and b.owner_id = (select auth.uid())));

create schema if not exists flocktow_private;
revoke all on schema flocktow_private from public, anon, authenticated;

-- Lock the union of both baskets in UUID order. A SKU can have multiple
-- prices/lines, but only its net change may appear in the stock ledger.
create function flocktow_private.sale_stock(
  sale public.sales_orders, old_state text, items jsonb
) returns void language plpgsql set search_path = '' as $$
declare
  line record;
  product public.products%rowtype;
  delta bigint;
begin
  for line in
    with previous as (
      select product_id, sum(qty) as units from public.sales_order_items
      where order_id = sale.id group by product_id
    ), requested as (
      select (item->>'productId')::uuid product_id, sum((item->>'qty')::integer) units
      from jsonb_array_elements(items) item group by 1
    )
    select product_id, coalesce(p.units,0) old_units, coalesce(r.units,0) new_units
    from previous p full join requested r using (product_id) order by product_id
  loop
    select * into product from public.products
      where id = line.product_id and business_id = sale.business_id for update;
    delta := (case when old_state = 'Selesai' then line.old_units else 0 end)
           - (case when sale.state = 'Selesai' then line.new_units else 0 end);
    -- A return must still work after deactivation. No new sales of inactive stock.
    if not found or (not product.is_active and (line.new_units > line.old_units or delta < 0)) then
      raise exception 'Produk tidak ditemukan, nonaktif, atau akses ditolak.' using errcode = '42501';
    end if;
    if delta = 0 then continue; end if;
    if product.stock_qty + delta < 0 then
      raise exception 'Stok % tidak mencukupi. Tersedia %, perlu %.', product.sku, product.stock_qty, -delta;
    end if;
    update public.products set stock_qty = product.stock_qty + delta where id = product.id;
    insert into public.stock_movements (business_id, product_id, actor_id, movement_type,
      qty_delta, before_qty, after_qty, reference, note)
    values (sale.business_id, product.id, auth.uid(), case when delta < 0 then 'sale' else 'sale_cancel' end,
      delta, product.stock_qty, product.stock_qty + delta, sale.order_number,
      case when sale.state = 'Batal' then 'Pembatalan penjualan'
           when old_state = 'Selesai' then 'Edit penjualan' else 'Penjualan' end);
  end loop;
end $$;

-- Every caller goes through a restricted RPC. Only the server-held product
-- or a surviving line of this same order supplies the historical unit cost.
create function flocktow_private.write_sale(
  business uuid, request_key uuid, order_key uuid, expected_version integer, payload jsonb, cancel boolean
) returns uuid language plpgsql set search_path = '' as $$
declare
  actor uuid := auth.uid();
  sale public.sales_orders%rowtype;
  previous_state text;
  fingerprint bytea;
  item jsonb;
  product public.products%rowtype;
  line_id uuid;
  retained uuid[] := '{}';
  subtotal numeric := 0;
  total_cost numeric := 0;
  amount numeric;
  charge numeric;
  units integer;
  price numeric;
  pos integer := 0;
begin
  if actor is null or not exists (select from public.businesses where id = business and owner_id = actor) then
    raise exception 'Akses bisnis ditolak.' using errcode = '42501';
  end if;
  if order_key is not null then
    select * into sale from public.sales_orders
      where business_id = business and id = order_key and source = 'manual' for update;
    if not found then raise exception 'Pesanan tidak ditemukan.' using errcode = '42501'; end if;
    if cancel and sale.state = 'Batal' then return sale.id; end if;
    if sale.state = 'Batal' or sale.version is distinct from expected_version then
      raise exception 'Pesanan telah berubah. Muat ulang sebelum melanjutkan.';
    end if;
    previous_state := sale.state;
    if cancel then
      update public.sales_orders set state = 'Batal', updated_at = now(), version = version + 1
        where id = order_key returning * into sale;
      perform flocktow_private.sale_stock(sale, previous_state, '[]');
      return sale.id;
    end if;
  elsif request_key is null or cancel then
    raise exception 'Identitas permintaan tidak valid.';
  end if;

  if jsonb_typeof(payload) is distinct from 'object'
     or payload - array['date','customer','platform','state','shipStatus','payStatus','method','discount','fee','notes','items'] <> '{}'
     or jsonb_typeof(payload->'items') is distinct from 'array'
     or jsonb_array_length(payload->'items') not between 1 and 100
     or jsonb_typeof(payload->'customer') is distinct from 'string'
     or jsonb_typeof(payload->'notes') is distinct from 'string'
     or (payload->>'date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or jsonb_typeof(payload->'discount') is distinct from 'number'
     or jsonb_typeof(payload->'fee') is distinct from 'number' then
    raise exception 'Data pesanan tidak valid.';
  end if;
  amount := (payload->>'discount')::numeric;
  charge := (payload->>'fee')::numeric;
  if amount <> round(amount,2) or charge <> round(charge,2) or least(amount,charge) < 0 then
    raise exception 'Diskon atau biaya tidak valid.';
  end if;
  if order_key is null then
    fingerprint := sha256(convert_to(payload::text, 'UTF8'));
    insert into public.sales_orders (business_id, created_by, source, request_id, request_hash, order_number,
      order_date, customer, platform, state, ship_status, pay_status, method, discount, fee, notes, item_count)
    values (business, actor, 'manual', request_key, fingerprint,
      'ORD-' || upper(left(replace(request_key::text, '-', ''),16)), (payload->>'date')::date,
      btrim(payload->>'customer'), payload->>'platform', payload->>'state', payload->>'shipStatus',
      payload->>'payStatus', payload->>'method', amount, charge, payload->>'notes', jsonb_array_length(payload->'items'))
    on conflict (business_id, request_id) do nothing returning * into sale;
    if not found then
      select * into sale from public.sales_orders where business_id = business and request_id = request_key;
      if sale.request_hash is distinct from fingerprint or sale.source <> 'manual' then
        raise exception 'Permintaan ini sudah dipakai untuk pesanan berbeda.';
      end if;
      return sale.id;
    end if;
  else
    if payload->>'state' = 'Batal' then raise exception 'Gunakan pembatalan penjualan.'; end if;
    update public.sales_orders set order_date = (payload->>'date')::date, customer = btrim(payload->>'customer'),
      platform = payload->>'platform', state = payload->>'state', ship_status = payload->>'shipStatus',
      pay_status = payload->>'payStatus', method = payload->>'method', discount = amount, fee = charge,
      notes = payload->>'notes', item_count = jsonb_array_length(payload->'items'), updated_at = now(), version = version + 1
      where id = order_key returning * into sale;
  end if;

  for item in select value from jsonb_array_elements(payload->'items') loop
    if jsonb_typeof(item) is distinct from 'object'
       or item - array['productId','lineId','qty','price','expectedCost'] <> '{}'
       or jsonb_typeof(item->'productId') is distinct from 'string'
       or jsonb_typeof(item->'qty') is distinct from 'number' or (item->>'qty') !~ '^[1-9][0-9]*$'
       or jsonb_typeof(item->'price') is distinct from 'number'
       or jsonb_typeof(item->'expectedCost') is distinct from 'number' then
      raise exception 'Baris produk tidak valid.';
    end if;
    units := (item->>'qty')::integer;
    price := (item->>'price')::numeric;
    if price < 0 or price <> round(price,2) then raise exception 'Harga tidak valid.'; end if;
    subtotal := subtotal + units * price;
    total_cost := total_cost + units * (item->>'expectedCost')::numeric;
  end loop;
  if amount > subtotal then raise exception 'Diskon tidak boleh melebihi subtotal.'; end if;
  -- Match the application's integer limit in hundredths of a rupiah. The cost
  -- of each line must still match the locked master or historical row below.
  if greatest(subtotal, total_cost, charge, abs(subtotal - amount - total_cost - charge)) * 100 > 9007199254740991 then
    raise exception 'Nominal pesanan melampaui batas.' using errcode = '22003';
  end if;
  perform flocktow_private.sale_stock(sale, previous_state, payload->'items');

  for item in select value from jsonb_array_elements(payload->'items') loop
    pos := pos + 1;
    line_id := (item->>'lineId')::uuid;
    select * into strict product from public.products where business_id = business and id = (item->>'productId')::uuid;
    if line_id is not null then
      if line_id = any(retained) then raise exception 'Baris pesanan ganda.'; end if;
      update public.sales_order_items set position = pos, qty = (item->>'qty')::integer, unit_price = (item->>'price')::numeric
        where id = line_id and order_id = sale.id and product_id = product.id and unit_cost = (item->>'expectedCost')::numeric;
      if not found then raise exception 'Baris pesanan telah berubah atau tidak valid.'; end if;
    else
      if not product.is_active or product.cost_price <> (item->>'expectedCost')::numeric then
        raise exception 'Produk atau HPP telah berubah. Muat ulang sebelum melanjutkan.';
      end if;
      insert into public.sales_order_items (business_id, order_id, product_id, position, sku, name, variant, qty, unit_price, unit_cost)
        values (business, sale.id, product.id, pos, product.sku, product.name, product.variant,
          (item->>'qty')::integer, (item->>'price')::numeric, product.cost_price) returning id into line_id;
    end if;
    retained := array_append(retained, line_id);
  end loop;
  delete from public.sales_order_items where order_id = sale.id and not (id = any(retained));
  return sale.id;
end $$;

revoke all on function flocktow_private.sale_stock(public.sales_orders,text,jsonb),
  flocktow_private.write_sale(uuid,uuid,uuid,integer,jsonb,boolean) from public, anon, authenticated;

create function public.flocktow_create_sale(p_business_id uuid, p_request_id uuid, p_order jsonb)
returns uuid language sql security definer set search_path = '' as $$
  select flocktow_private.write_sale(p_business_id, p_request_id, null, null, p_order, false);
$$;
create function public.flocktow_update_sale(p_business_id uuid, p_order_id uuid, p_version integer, p_order jsonb)
returns uuid language sql security definer set search_path = '' as $$
  select flocktow_private.write_sale(p_business_id, null, p_order_id, p_version, p_order, false);
$$;
create function public.flocktow_cancel_sale(p_business_id uuid, p_order_id uuid, p_version integer)
returns uuid language sql security definer set search_path = '' as $$
  select flocktow_private.write_sale(p_business_id, null, p_order_id, p_version, null, true);
$$;
revoke all on function public.flocktow_create_sale(uuid,uuid,jsonb),
  public.flocktow_update_sale(uuid,uuid,integer,jsonb), public.flocktow_cancel_sale(uuid,uuid,integer)
  from public, anon, authenticated;
grant execute on function public.flocktow_create_sale(uuid,uuid,jsonb),
  public.flocktow_update_sale(uuid,uuid,integer,jsonb), public.flocktow_cancel_sale(uuid,uuid,integer)
  to authenticated;
commit;
