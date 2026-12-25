-- For the existing disposable test harness only. Never run fixtures on Cloud.
begin;
set local search_path=public,extensions;
do $$ begin
  if to_regprocedure('extensions.plan(integer)') is null then create extension if not exists pgtap with schema extensions; end if;
end $$;
select no_plan();
create function pg_temp.b() returns uuid language sql as $$select '20000000-0000-4000-8000-000000000005'::uuid$$;
create function pg_temp.cmd(n int) returns jsonb language sql as $$
  select jsonb_build_object('kind','create','request','61000000-0000-4000-8000-'||lpad(n::text,12,'0'),
    'expense',jsonb_build_object('date','2026-12-19','category','Packing','description','Kemasan uji','amount',100.25,'status','Belum Dibayar','method','Tunai'))
$$;
create function pg_temp.save(n int) returns uuid language sql as $$select flocktow_save_expense(pg_temp.b(),pg_temp.cmd(n))$$;
create function pg_temp.change(k text,v int) returns uuid language sql as $$
  select flocktow_save_expense(pg_temp.b(),jsonb_build_object('kind',k,'id',pg_temp.save(1),'version',v)||
    case when k='edit' then jsonb_build_object('expense',(pg_temp.cmd(1)->'expense')||'{"status":"Lunas"}') else '{}'::jsonb end)
$$;
create temporary table preserved_inventory as select id,stock_qty from products;
create temporary table preserved_movements as select count(*) n from stock_movements;
set local role anon;
select throws_ok('select * from operating_expense_entries','42501',null,'Anon cannot read unified entries');
select throws_ok('select * from operating_expense_changes','42501',null,'Anon cannot read audit');
select throws_ok('select pg_temp.save(1)','42501',null,'Anon cannot write');
set local role authenticated;
select throws_ok('select pg_temp.save(1)','42501',null,'Missing identity denied');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000005';
select throws_ok('insert into operating_expenses default values','42501',null,'Direct insert denied');
select throws_ok('update operating_expenses set amount=1','42501',null,'Direct update denied');
select throws_ok('delete from operating_expenses','42501',null,'Direct delete denied');
select throws_ok('insert into operating_expense_changes default values','42501',null,'Audit cannot be forged');
select throws_ok('update operating_expense_changes set action=''delete''','42501',null,'Audit cannot be changed');
select throws_ok('delete from operating_expense_changes','42501',null,'Audit cannot be erased');
select lives_ok('select pg_temp.save(1)','Create expense');
select is(pg_temp.save(1),pg_temp.save(1),'Identical retry returns same row');
select is((select count(*) from operating_expenses),1::bigint,'No duplicate from retry');
select is((select count(*) from operating_expense_changes),1::bigint,'One audit event on create');
select is((select sum(amount) from operating_expense_entries),100.25::numeric,'Unpaid expense enters accrual total');
select is((select count(*) from operating_expense_entries where status='Lunas'),0::bigint,'Unpaid not paid cash');
select throws_ok($$select flocktow_save_expense(pg_temp.b(),jsonb_set(pg_temp.cmd(1),'{expense,amount}','200'))$$,
  'P0001',null,'Request key with different payload rejected');
select throws_ok($$select flocktow_save_expense(pg_temp.b(),jsonb_set(pg_temp.cmd(2),'{expense,amount}','0'))$$,'P0001',null,'Zero manual amount rejected');
select throws_ok($$select flocktow_save_expense(pg_temp.b(),jsonb_set(pg_temp.cmd(2),'{expense,amount}','0.001'))$$,'P0001',null,'Sub-cent amount rejected');
select throws_ok($$select flocktow_save_expense(pg_temp.b(),jsonb_set(pg_temp.cmd(2),'{expense,method}','"Saldo iklan"'))$$,'P0001',null,'Imported method cannot be fabricated');
select throws_ok($$select flocktow_save_expense(pg_temp.b(),pg_temp.cmd(2)||'{"source":"marketplace"}')$$,'P0001',null,'Unknown command fields rejected');
select throws_ok($$select flocktow_save_expense(pg_temp.b(),jsonb_set(pg_temp.cmd(2),'{expense,amount}','-1'))$$,'P0001',null,'Negative amount rejected');
select throws_ok($$select flocktow_save_expense(pg_temp.b(),jsonb_set(pg_temp.cmd(2),'{expense,amount}','1000000000001'))$$,'P0001',null,'Excessive amount rejected');
select throws_ok($$select flocktow_save_expense(pg_temp.b(),jsonb_set(pg_temp.cmd(2),'{expense,description}','null'))$$,'P0001',null,'Null description rejected');
select throws_ok($$select flocktow_save_expense(pg_temp.b(),jsonb_set(pg_temp.cmd(2),'{expense,date}','"2026-02-29"'))$$,'22008',null,'Invalid calendar date rejected');
select throws_ok($$select flocktow_save_expense(pg_temp.b(),'{"kind":"edit","id":"61000000-0000-4000-8000-000000000001","version":2147483647}')$$,
  'P0001',null,'Unincrementable version rejected');
select is((select count(*) from operating_expense_changes),1::bigint,'Failures leave no partial audit');
select lives_ok($$select pg_temp.change('edit',1)$$,'Pay expense');
select is((select sum(amount) from operating_expense_entries where status='Lunas'),100.25::numeric,'Paid enters cash once');
select is((select version from operating_expenses),2,'Version advanced');
select is((select before_data->>'status' from operating_expense_changes where action='edit'),'Belum Dibayar','Audit preserves previous status');
select is((select after_data->>'status' from operating_expense_changes where action='edit'),'Lunas','Audit preserves new status');
select throws_ok($$select pg_temp.change('edit',1)$$,'40001',null,'Stale concurrent edit rejected');
select throws_ok($$select pg_temp.change('delete',1)$$,'40001',null,'Stale delete rejected');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
select is((select count(*) from operating_expense_entries),0::bigint,'Owner B cannot read A');
select is((select count(*) from operating_expense_changes),0::bigint,'Owner B cannot read A audit');
select throws_ok('select pg_temp.save(1)','42501',null,'Owner B cannot write A');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000005';

-- Exercise the real Import/Undo contracts, not a second copy of ad expenses.
create function pg_temp.ad(v int) returns jsonb language sql as $$select jsonb_build_array(jsonb_build_object(
  'kind','ad','store','80000000-0000-4000-8000-000000000001','platform','Shopee','ref','6A-ADS','name','Uji 6A','date','2026-12-19','amount',v))$$;
create function pg_temp.load(n int,v int) returns int language plpgsql as $$
declare r int; s uuid:=('62000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
begin
  select revision into r from import_settings where business_id=pg_temp.b();
  perform flocktow_stage_import(pg_temp.b(),s,r,1,1,1,'["uji-iklan.csv"]',pg_temp.ad(v));
  return flocktow_import_sales(pg_temp.b(),s,r);
end $$;
create function pg_temp.undo(n int) returns boolean language sql as $$
  select flocktow_undo_import(pg_temp.b(),s,false,flocktow_preview_undo(pg_temp.b(),s,false)->>'guard')
  from (select ('62000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid s) q
$$;
select is(pg_temp.load(1,1000),1,'Import one ad');
select is((select sum(amount) from operating_expense_entries),1100.25::numeric,'Manual and ad counted once');
select is((select count(*) from operating_expense_entries where source='marketplace' and status='Lunas' and method='Saldo iklan'),1::bigint,'Imported payments retain source semantics');
select throws_ok($$select flocktow_save_expense(pg_temp.b(),jsonb_build_object('kind','delete','id',
  (select record_id from operating_expense_entries where source='marketplace'),'version',1))$$,'42501',null,'Manual RPC cannot delete imported ads');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
select is((select count(*) from operating_expense_entries),0::bigint,'Both arms of invoker view isolate owners');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000005';
select is(pg_temp.load(2,1000),0,'Identical import produces no change');
select is((select count(*) from operating_expense_entries where source='marketplace'),1::bigint,'No duplicated ad');
select is(pg_temp.load(3,2000),1,'Updated ad');
select is((select sum(amount) from operating_expense_entries),2100.25::numeric,'Projection follows new ad');
select ok(pg_temp.undo(3),'Undo updated ad');
select is((select sum(amount) from operating_expense_entries),1100.25::numeric,'Projection follows restored ad');
select ok(pg_temp.undo(1),'Undo original ad');
select is((select sum(amount) from operating_expense_entries),100.25::numeric,'Manual cost remains after Undo');
-- Failure of the audit write must roll back the financial update as well.
reset role;
create function pg_temp.reject_audit() returns trigger language plpgsql as $$begin raise exception 'Synthetic audit failure'; end$$;
create trigger test_audit_failure before insert on operating_expense_changes for each row execute function pg_temp.reject_audit();
set local role authenticated;
select throws_ok($$select pg_temp.change('edit',2)$$,'P0001','Synthetic audit failure','Audit and financial update are atomic');
select is((select version from operating_expenses),2,'Failed audit leaves expense unchanged');
reset role;
drop trigger test_audit_failure on operating_expense_changes;
set local role authenticated;
select lives_ok($$select pg_temp.change('delete',2)$$,'Delete manual expense');
select is((select count(*) from operating_expense_entries),0::bigint,'Deleted expense excluded');
select is((select count(*) from operating_expense_changes),3::bigint,'Audit retains create edit delete');
select lives_ok($$select flocktow_save_expense(pg_temp.b(),jsonb_build_object('kind','delete','id',
  (select id from operating_expenses),'version',2))$$,'Delete retry succeeds without second event');
select is((select count(*) from operating_expense_changes),3::bigint,'Delete retry does not duplicate audit');
select throws_ok('select pg_temp.save(1)','P0001',null,'Create retry cannot resurrect deletion');
-- Synthetic capacity boundaries, confined to this rollback-only fixture.
reset role;
insert into operating_expenses(business_id,request_id,request_payload,expense_date,category,description,amount,status,method,created_by)
select pg_temp.b(),gen_random_uuid(),pg_temp.cmd(2)->'expense','2026-12-19','Packing','Batas sintetis',0.01,'Lunas','Tunai',
  '10000000-0000-4000-8000-000000000005' from generate_series(1,10000);
set local role authenticated;
select throws_ok('select pg_temp.save(2)','P0001',null,'Over-capacity create rolls back');
select is((select count(*) from operating_expense_entries),10000::bigint,'Reader limit remains complete after rejection');
select is((select count(*) from operating_expense_changes),3::bigint,'Capacity rejection leaves no audit');
reset role;
delete from operating_expenses where business_id=pg_temp.b() and description='Batas sintetis';
insert into operating_expenses(business_id,request_id,request_payload,expense_date,category,description,amount,status,method,created_by)
select pg_temp.b(),gen_random_uuid(),pg_temp.cmd(2)->'expense','2026-12-19','Packing','Batas sintetis',1000000000000,'Lunas','Tunai',
  '10000000-0000-4000-8000-000000000005' from generate_series(1,90);
set local role authenticated;
select throws_ok($$select flocktow_save_expense(pg_temp.b(),jsonb_set(pg_temp.cmd(2),'{expense,amount}','1000000000000'))$$,
  'P0001',null,'Total exceeding safe frontend cents rolls back');
select is((select count(*) from operating_expense_entries),90::bigint,'Unsafe total leaves no financial row');
reset role;
select results_eq('select id,stock_qty from products order by id','select id,stock_qty from preserved_inventory order by id','Inventory balances preserved');
select is((select count(*) from stock_movements),(select n from preserved_movements),'No stock movement');
select * from finish();
rollback;
