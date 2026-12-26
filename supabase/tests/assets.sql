-- Disposable synthetic fixtures only. Never run on the shared Cloud project.
begin;
set local search_path=public,extensions;
do $$ begin
  if to_regprocedure('extensions.plan(integer)') is null then create extension if not exists pgtap with schema extensions; end if;
end $$;
select no_plan();
create function pg_temp.biz() returns uuid language sql as $$select '20000000-0000-4000-8000-000000000005'::uuid$$;
create function pg_temp.create_cmd(n int) returns jsonb language sql as $$
  select jsonb_build_object('kind','create','request','63000000-0000-4000-8000-'||lpad(n::text,12,'0'),
    'asset',jsonb_build_object('date','2024-02-29','name','Kamera uji','category','Peralatan Live','location','Studio',
      'cost',1550000.25,'residual',50000.25,'life',1.5,'status','Aktif'))
$$;
create function pg_temp.save(n int) returns uuid language sql as $$
  select flocktow_save_asset(pg_temp.biz(),pg_temp.create_cmd(n))
$$;
create function pg_temp.change(k text,v int,n int) returns uuid language sql as $$
  select flocktow_save_asset(pg_temp.biz(),jsonb_build_object('kind',k,'request',pg_temp.create_cmd(n)->>'request',
    'id',pg_temp.save(1),'version',v) || case when k='edit' then jsonb_build_object('asset',
      (pg_temp.create_cmd(1)->'asset')||'{"status":"Nonaktif","life":0.1}') else '{}'::jsonb end)
$$;
create function pg_temp.invalid(fields jsonb) returns uuid language sql as $$
  select flocktow_save_asset(pg_temp.biz(),jsonb_set(pg_temp.create_cmd(10),'{asset}',(pg_temp.create_cmd(10)->'asset')||fields))
$$;
create temporary table preserved_inventory as select id,stock_qty from products;
create temporary table preserved_counts as select (select count(*) from stock_movements) as movements,
  (select count(*) from sales_orders) as orders, (select count(*) from operating_expense_entries) as expenses;
set local role anon;
select throws_ok('select * from assets','42501',null,'Anon cannot read assets');
select throws_ok('select * from asset_changes','42501',null,'Anon cannot read audit');
select throws_ok('select pg_temp.save(1)','42501',null,'Anon cannot write');
set local role authenticated;
select throws_ok('select pg_temp.save(1)','42501',null,'Missing identity denied');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000005';
select throws_ok('insert into assets default values','42501',null,'Direct insert denied');
select throws_ok('update assets set cost=10','42501',null,'Direct edit denied');
select throws_ok('delete from assets','42501',null,'Direct delete denied');
select throws_ok('insert into asset_changes default values','42501',null,'Audit cannot be forged');
select throws_ok('update asset_changes set action=''edit''','42501',null,'Audit cannot be edited');
select throws_ok('delete from asset_changes','42501',null,'Audit cannot be erased');
select lives_ok('select pg_temp.save(1)','Create on leap day');
select is(pg_temp.save(1),pg_temp.save(1),'Retry returns original ID');
select is((select count(*) from assets),1::bigint,'One asset after retries');
select is((select count(*) from asset_changes),1::bigint,'One receipt after retries');
select is((select asset_number from assets),1,'First number in this business');
select is((select round((cost-residual)/life,2) from assets),1000000::numeric,'Annual straight-line depreciation');
select is((select cost from assets),1550000.25::numeric,'Acquisition cost retains cents');
select throws_ok($$select flocktow_save_asset(pg_temp.biz(),jsonb_set(pg_temp.create_cmd(1),'{asset,cost}','2000000'))$$,
  '23505',null,'Different payload cannot reuse request');
select throws_ok($$select flocktow_save_asset(pg_temp.biz(),pg_temp.create_cmd(2)||'{"business_id":null}')$$,'P0001',null,'Unknown command field');
select throws_ok($$select flocktow_save_asset(pg_temp.biz(),pg_temp.create_cmd(2)-'request')$$,'P0001',null,'No request ID');
select throws_ok($$select pg_temp.invalid('{"date":"2026-02-29"}')$$,'22008',null,'Invalid date');
select throws_ok($$select pg_temp.invalid('{"date":"9999-01-01"}')$$,'P0001',null,'Schedule beyond year 9999');
select throws_ok($$select pg_temp.invalid('{"version":1}')$$,'P0001',null,'Unknown payload field');
select throws_ok($$select pg_temp.invalid('{"name":null}')$$,'P0001',null,'Null name');
select throws_ok($$select pg_temp.invalid('{"location":"  "}')$$,'P0001',null,'Blank location');
select throws_ok($$select pg_temp.invalid('{"category":"Lainnya"}')$$,'P0001',null,'Invalid category');
select throws_ok($$select pg_temp.invalid('{"status":"Dijual"}')$$,'P0001',null,'Invalid status');
select throws_ok($$select pg_temp.invalid('{"cost":0,"residual":0}')$$,'P0001',null,'Zero cost');
select throws_ok($$select pg_temp.invalid('{"cost":1000000000001}')$$,'P0001',null,'Excessive cost');
select throws_ok($$select pg_temp.invalid('{"cost":1200000.001}')$$,'P0001',null,'Sub-cent price');
select throws_ok($$select pg_temp.invalid('{"residual":-1}')$$,'P0001',null,'Negative residual');
select throws_ok($$select pg_temp.invalid('{"residual":1550000.26}')$$,'P0001',null,'Residual exceeds cost');
select throws_ok($$select pg_temp.invalid('{"life":"1.5"}')$$,'P0001',null,'Numeric string rejected');
select throws_ok($$select pg_temp.invalid('{"life":0}')$$,'P0001',null,'Zero life');
select throws_ok($$select pg_temp.invalid('{"life":1.25}')$$,'P0001',null,'Extra precision rejected before rounding');
select throws_ok($$select pg_temp.invalid('{"life":100.1}')$$,'P0001',null,'Schedule bounded');
select is((select count(*) from asset_changes),1::bigint,'No audit for rejected commands');
select is(pg_temp.change('edit',1,2),pg_temp.save(1),'Edit returns original ID');
select is(pg_temp.change('edit',1,2),pg_temp.save(1),'Edit retry returns same ID');
select is((select version from assets),2,'Version advanced once');
select is((select life from assets),0.1::numeric,'Tenth of a year retained');
select is((select before_data->>'status' from asset_changes where action='edit'),'Aktif','Previous status retained');
select is((select after_data->>'status' from asset_changes where action='edit'),'Nonaktif','New status retained');
select throws_ok($$select pg_temp.change('edit',1,3)$$,'40001',null,'Edit conflict');
select throws_ok($$select pg_temp.change('delete',1,3)$$,'40001',null,'Delete conflict');
select throws_ok($$select pg_temp.change('edit',0,3)$$,'P0001',null,'Version zero');
select throws_ok($$select pg_temp.change('edit',2147483647,3)$$,'P0001',null,'Cannot increment max version');
do $$begin perform set_config('test.asset_a',pg_temp.save(1)::text,true); end$$;

set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
select is((select count(*) from assets),0::bigint,'Owner B cannot read assets of A');
select is((select count(*) from asset_changes),0::bigint,'Owner B cannot read audit of A');
select throws_ok('select pg_temp.save(1)','42501',null,'Owner B cannot retrieve A receipt');
select throws_ok('select pg_temp.save(4)','42501',null,'Owner B cannot write to A');
select lives_ok($$select flocktow_save_asset('20000000-0000-4000-8000-000000000002',pg_temp.create_cmd(1))$$,'Request IDs scoped to business');
select is((select asset_number from assets),1,'Numbers scoped to business');
select throws_ok($$select flocktow_save_asset('20000000-0000-4000-8000-000000000002',jsonb_build_object(
  'kind','delete','request',pg_temp.create_cmd(2)->>'request','id',current_setting('test.asset_a'),'version',2))$$,
  '42501',null,'Asset ID from A cannot be deleted through business B');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000005';

reset role;
create function pg_temp.reject_asset_audit() returns trigger language plpgsql as $$begin raise exception 'Synthetic audit failure'; end$$;
create trigger fail_audit before insert on asset_changes for each row execute function pg_temp.reject_asset_audit();
set local role authenticated;
select throws_ok($$select pg_temp.change('delete',2,4)$$,'P0001','Synthetic audit failure','Audit and soft delete roll back together');
select is((select version from assets where deleted_at is null),2,'Failed audit preserves original asset');
reset role;
drop trigger fail_audit on asset_changes;
set local role authenticated;
select lives_ok($$select pg_temp.change('delete',2,4)$$,'Confirmed delete');
select lives_ok($$select pg_temp.change('delete',2,4)$$,'Safe retry of deletion');
select is((select count(*) from assets where deleted_at is null),0::bigint,'Retrying original create cannot resurrect an asset');
select is((select count(*) from asset_changes),3::bigint,'One event per change');
select throws_ok($$select pg_temp.change('edit',3,5)$$,'40001',null,'Cannot edit a deleted row');
select lives_ok('select pg_temp.save(6)','New request can record a distinct identical asset');
select is((select asset_number from assets where deleted_at is null),2,'No reuse of deleted number');

reset role;
insert into assets(business_id,asset_number,purchase_date,name,category,location,cost,residual,life,status,created_by)
select pg_temp.biz(),n,'2026-01-01','Batas','Elektronik','Studio',1,0,1,'Aktif','10000000-0000-4000-8000-000000000005'
  from generate_series(3,10001) n;
set local role authenticated;
select throws_ok('select pg_temp.save(7)','54000',null,'Reject more than 10,000 current assets');
select is((select count(*) from assets where deleted_at is null),10000::bigint,'Capacity rejection is atomic');
reset role;
delete from assets where business_id=pg_temp.biz() and asset_number>71;
update assets set cost=1000000000000,life=100 where business_id=pg_temp.biz() and asset_number between 3 and 71;
set local role authenticated;
select throws_ok($$select pg_temp.invalid('{"cost":1000000000000,"life":100}')$$,'54000',null,'Unsafe acquisition total rejected');
reset role;
delete from assets where business_id=pg_temp.biz() and asset_number>8;
update assets set life=0.1 where business_id=pg_temp.biz() and asset_number between 3 and 8;
set local role authenticated;
select throws_ok($$select pg_temp.invalid('{"cost":1000000000000,"life":0.1}')$$,'54000',null,'Unsafe annual total rejected');
select is((select count(*) from asset_changes),4::bigint,'No receipt for limit failures');
reset role;
select results_eq('select id,stock_qty from products order by id','select id,stock_qty from preserved_inventory order by id','Stock preserved');
select is((select count(*) from stock_movements),(select movements from preserved_counts),'No stock movement');
select is((select count(*) from sales_orders),(select orders from preserved_counts),'No sale created');
select is((select count(*) from operating_expense_entries),(select expenses from preserved_counts),'No duplicate operating cost');
select * from finish();
rollback;
