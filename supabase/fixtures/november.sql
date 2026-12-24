-- Synthetic demoData() from the reference HTML. The translucent dialog shows
-- the November sales table behind it. Keep this business separate from the
-- empty December reconciliation fixture and exercise nonzero stock as well.
begin;
insert into public.import_settings(business_id) values ('20000000-0000-4000-8000-000000000006');
insert into public.marketplace_stores(business_id,platform,name) values
  ('20000000-0000-4000-8000-000000000006','Shopee','Shopee November'),
  ('20000000-0000-4000-8000-000000000006','TikTok','TikTok November');
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000006","role":"authenticated"}';
do $$
declare
  b uuid := '20000000-0000-4000-8000-000000000006';
  names text[] := array['Basic Tee','Oversized Tee','Hoodie Urban','Zip Jacket','Crewneck Classic','Cargo Pants',
    'Denim Regular','Canvas Tote','Bucket Hat','Lanyard','Longsleeve','Jogger Pants','Windbreaker','Baseball Cap',
    'Knit Vest','Flannel Shirt','Sling Bag','Polo Shirt'];
  customers text[] := array['Andi Pratama','Dina Putri','Rizky Mahendra','Ayu Lestari','Fajar Ramadhan','Nadia Safitri',
    'Bima Saputra','Citra Maharani','Reza Gunawan','Intan Permata','Aditya Nugraha','Salsa Amelia','Dimas Kurniawan',
    'Putri Rahma','Gilang Prakoso','Farah Zahra'];
  cost integer; basket jsonb; sale uuid; original text; generated text;
begin
  for i in 0..17 loop
    cost := 32000 + i%7*13000;
    perform public.flocktow_create_product(b,'FLK-'||(1001+i),names[i+1],
      p_variant=>(array['M','L','XL','All Size'])[i%4+1]||' / '||
        (array['Hitam','Putih','Sage','Navy','Abu-abu','Olive','Cokelat'])[i%7+1],
      p_initial_stock=>150+i*17%70,p_cost_price=>cost,p_selling_price=>round(cost*(1.65+i%4*0.12),-3));
  end loop;
  for j in 0..25 loop
    select jsonb_agg(jsonb_build_object('productId',p.id,'qty',n,'price',p.selling_price,'expectedCost',p.cost_price) order by pos)
      into basket from (values (1,(j*3+50)%18,1+j%3),(2,(j*5+37)%18,1+j%2)) lines(pos,idx,n)
      join public.products p on p.business_id=b and p.sku='FLK-'||(1001+idx)
      where pos=1 or (j%4=0 and idx<>(j*3+50)%18);
    sale := public.flocktow_create_sale(b,gen_random_uuid(),jsonb_build_object(
      'date',make_date(2026,11,1+(j*7+(70+j*11)%10)%28),'customer',customers[(j+30)%16+1],
      'platform',(array['TikTok','Shopee','Instagram','WhatsApp','Offline'])[j%5+1],'state','Selesai',
      'discount',case when j%6=0 then 10000 else 0 end,'fee',case when j%5=4 then 0 else 5000+j%3*2000 end,
      'shipStatus',case when j%5=0 then 'Belum Dikirim' else 'Dikirim' end,
      'payStatus',case when j%7=0 then 'Belum Lunas' else 'Lunas' end,
      'method',(array['Transfer Bank','QRIS','Tunai'])[j%3+1],'notes','','items',basket));
    -- Retain the reference's original order numbers and matching stock references.
    original := 'FLK-2611-'||lpad((j+1)::text,3,'0');
    select order_number into generated from public.sales_orders where id=sale;
    update public.sales_orders set order_number=original where id=sale;
    update public.stock_movements set reference=original where business_id=b and reference=generated;
  end loop;
end $$;
commit;
