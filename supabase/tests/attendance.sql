-- Disposable synthetic fixtures only. Never run on the shared Cloud project.
begin;
set local search_path=public,extensions;
do $$ begin
  if to_regprocedure('extensions.plan(integer)') is null then create extension if not exists pgtap with schema extensions; end if;
end $$;
select no_plan();
create function pg_temp.biz() returns uuid language sql as $$select '20000000-0000-4000-8000-000000000005'::uuid$$;
create function pg_temp.cmd(n int) returns jsonb language sql as $$
  select jsonb_build_object('request','64000000-0000-4000-8000-'||lpad(n::text,12,'0'))
$$;
create function pg_temp.host_cmd(n int) returns jsonb language sql as $$
  select pg_temp.cmd(n)||'{"kind":"createHost","name":"Host uji","active":true,"platform":"TikTok","days":[1,2,3,4,5,6],"shiftStart":"19:00","shiftEnd":"03:00"}'
$$;
create function pg_temp.save(c jsonb) returns uuid language sql as $$
  select flocktow_save_attendance(pg_temp.biz(),c)
$$;
create function pg_temp.record_cmd(n int) returns jsonb language sql as $$
  select pg_temp.cmd(n)||jsonb_build_object('kind','record','hostId',current_setting('test.host'),'hostVersion',1,
    'date','2024-02-29','status','Selesai','checkIn','2024-02-29T19:05:00+07:00','checkOut','2024-03-01T03:00:00+07:00')
$$;
create function pg_temp.correct_cmd(n int) returns jsonb language sql as $$
  select pg_temp.cmd(n)||jsonb_build_object('kind','correct','id',current_setting('test.att'),'version',1,'reason',' Sakit ',
    'status','Izin','checkIn',null,'checkOut',null)
$$;
create function pg_temp.edit_cmd(n int) returns jsonb language sql as $$
  select pg_temp.host_cmd(n)||jsonb_build_object('kind','editHost','id',current_setting('test.host'),'version',1,
    'active',false,'shiftStart','10:00','shiftEnd','18:00','platform','Shopee')
$$;
create temporary table prior_stock as select id,stock_qty from products;
create temporary table prior_totals as select (select count(*) from stock_movements) as movements,
  (select count(*) from sales_orders) as orders,(select count(*) from operating_expense_entries) as expenses,
  (select count(*) from assets) as investments;

set local role anon;
select throws_ok('select * from hosts','42501',null,'Anon cannot read hosts');
select throws_ok('select * from host_shifts','42501',null,'Anon cannot read schedules');
select throws_ok('select * from host_attendance','42501',null,'Anon cannot read attendance');
select throws_ok('select * from host_attendance_changes','42501',null,'Anon cannot read changes');
select throws_ok('select pg_temp.save(pg_temp.host_cmd(1))','42501',null,'Anon cannot execute RPC');
set local role authenticated;
select throws_ok('select pg_temp.save(pg_temp.host_cmd(1))','42501',null,'Missing identity rejected');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000005';
select throws_ok('insert into hosts default values','42501',null,'Direct create rejected');
select throws_ok('update hosts set active=false','42501',null,'Direct host edit rejected');
select throws_ok('update host_shifts set shift_start=time ''12:00''','42501',null,'Direct reschedule rejected');
select throws_ok('insert into host_attendance default values','42501',null,'Direct attendance rejected');
select throws_ok('update host_attendance set status=''Izin''','42501',null,'Direct correction rejected');
select throws_ok('delete from host_attendance','42501',null,'Direct deletion rejected');
select throws_ok('insert into host_attendance_changes default values','42501',null,'Cannot forge receipts');
select throws_ok('delete from host_attendance_changes','42501',null,'Cannot erase receipts');
select throws_ok('update host_attendance_changes set reason=''x''','42501',null,'Cannot overwrite reasons');

select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"name":" "}')$$,'22023',null,'Empty host name');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"platform":"Offline"}')$$,'22023',null,'Invalid platform');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"active":"true"}')$$,'22023',null,'String instead of boolean');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"days":[]}')$$,'22023',null,'Empty workweek');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"days":[0]}')$$,'22023',null,'Invalid weekday');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"days":[1,1]}')$$,'22023',null,'Duplicate weekdays');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"days":["2"]}')$$,'22023',null,'Non-numeric weekday');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"shiftEnd":"19:00"}')$$,'22023',null,'Equal shift endpoints');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"shiftEnd":"24:00"}')$$,'22023',null,'Unrepresentable hour');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"business_id":"x"}')$$,'22023',null,'Extra field');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)-'name')$$,'22023',null,'Missing name');
select is((select count(*) from hosts),0::bigint,'No invalid write');
select lives_ok($$select set_config('test.host',pg_temp.save(pg_temp.host_cmd(1))::text,true)$$,'Owner A creates a host');
select is(pg_temp.save(pg_temp.host_cmd(1)),current_setting('test.host')::uuid,'Retry returns host');
select is((select count(*) from host_shifts),1::bigint,'Exactly one weekly schedule');
select is((select days from host_shifts),array[1,2,3,4,5,6],'ISO weekdays');
select is((select count(*) from host_attendance_changes),1::bigint,'Single receipt');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(1)||'{"name":"Other"}')$$,'23505',null,'Reused request with changed data');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(8)||'{"name":" HOST UJI "}')$$,'23505',null,'Case-insensitive duplicate');

select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"hostVersion":2}')$$,'40001',null,'Stale host version');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"shiftStart":"19:05"}')$$,'22023',null,'Browser cannot replace the schedule');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"status":"Sakit"}')$$,'22023',null,'Invalid status');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"status":"Sedang Bekerja"}')$$,'22023',null,'Open work cannot include checkout');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"checkIn":null}')$$,'22023',null,'Checkout needs checkin');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"checkOut":null}')$$,'22023',null,'Completed work needs checkout');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"status":"Tidak Hadir"}')$$,'22023',null,'Absence cannot include work');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"checkOut":"2024-02-29T19:00:00+07:00"}')$$,'22023',null,'Reversed times');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"checkOut":"2024-03-01T19:06:00+07:00"}')$$,'22023',null,'Duration over 24 hours');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"checkIn":"2024-02-29T12:00:00Z"}')$$,'22023',null,'Require explicit WIB');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"checkIn":"2024-03-01T03:01:00+07:00","checkOut":"2024-03-01T04:30:00+07:00"}')$$,'22023',null,'Next day after shift');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"date":"2024-03-03","status":"Izin","checkIn":null,"checkOut":null}')$$,'22023',null,'Day off');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"date":"9999-01-01","status":"Izin","checkIn":null,"checkOut":null}')$$,'22023',null,'Future date');
select lives_ok($$select set_config('test.att',pg_temp.save(pg_temp.record_cmd(2))::text,true)$$,'Leap day and overnight shift');
select is(pg_temp.save(pg_temp.record_cmd(2)),current_setting('test.att')::uuid,'Identical record retry');
select is((select check_out-check_in from host_attendance),interval '7 hours 55 minutes','Duration across midnight');
select is((select work_date from host_attendance),date '2024-02-29','Uses start date');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(10))$$,'23505',null,'Duplicate work date');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(10)||'{"date":"2024-03-01","checkIn":"2024-03-01T02:00:00+07:00"}')$$,'23P01',null,'Overlapping work');
select lives_ok($$select pg_temp.save(pg_temp.record_cmd(11)||'{"date":"2024-03-01","checkIn":"2024-03-02T00:05:00+07:00","checkOut":null,"status":"Sedang Bekerja"}')$$,'Late arrival after midnight');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(12)||'{"date":"2024-03-02","checkIn":"2024-03-02T19:00:00+07:00","checkOut":null,"status":"Sedang Bekerja"}')$$,'23P01',null,'Two open shifts rejected');
select lives_ok($$select pg_temp.save(pg_temp.record_cmd(13)||'{"date":"2024-02-28","checkIn":null,"checkOut":null,"status":"Belum Hadir"}')$$,'Not arrived');
select lives_ok($$select pg_temp.save(pg_temp.record_cmd(14)||'{"date":"2024-02-27","checkIn":null,"checkOut":null,"status":"Tidak Hadir"}')$$,'Absent');

select lives_ok('select pg_temp.save(pg_temp.edit_cmd(3))','Deactivate and change schedule');
select is(pg_temp.save(pg_temp.edit_cmd(3)),current_setting('test.host')::uuid,'Host edit retry');
select is((select version from hosts),2,'Host version incremented once');
select is((select version from host_shifts),2,'Schedule version follows profile');
select is((select shift_end from host_shifts),time '18:00','New shift applied');
select throws_ok('select pg_temp.save(pg_temp.edit_cmd(15))','40001',null,'Stale edit');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(16)||'{"hostVersion":2}')$$,'22023',null,'Inactive host cannot be scheduled');
select throws_ok($$select pg_temp.save(pg_temp.correct_cmd(4)||'{"reason":"  "}')$$,'22023',null,'Blank reason');
select throws_ok($$select pg_temp.save(pg_temp.correct_cmd(4)||'{"date":"2024-03-01"}')$$,'22023',null,'Cannot move history');
select throws_ok($$select pg_temp.save(pg_temp.correct_cmd(4)||'{"status":"Sedang Bekerja","checkIn":"2024-02-29T19:05:00+07:00"}')$$,
  '23P01',null,'Correction may not overlap a different open shift');
select lives_ok('select pg_temp.save(pg_temp.correct_cmd(4))','Correction for inactive host');
select is(pg_temp.save(pg_temp.correct_cmd(4)),current_setting('test.att')::uuid,'Correction retry');
select is((select shift_start from host_attendance where id=current_setting('test.att')::uuid),time '19:00','Original shift kept');
select is((select version from host_attendance where id=current_setting('test.att')::uuid),2,'One version increment');
select is((select count(*) from host_attendance_changes where action='correct'),1::bigint,'One correction receipt');
select is((select reason from host_attendance_changes where action='correct'),'Sakit','Reason trimmed');
select is((select before_data->>'status' from host_attendance_changes where action='correct'),'Selesai','Before snapshot');
select is((select after_data->>'status' from host_attendance_changes where action='correct'),'Izin','After snapshot');
select is((select actor from host_attendance_changes where action='correct'),auth.uid(),'Identity from session');
select throws_ok('select pg_temp.save(pg_temp.correct_cmd(17))','40001',null,'Stale correction');
select throws_ok($$select pg_temp.save(pg_temp.correct_cmd(4)||'{"reason":"Different"}')$$,'23505',null,'Changed retry rejected');

set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
select is((select count(*) from hosts),0::bigint,'Owner B cannot see hosts A');
select is((select count(*) from host_shifts),0::bigint,'Owner B cannot see schedules A');
select is((select count(*) from host_attendance),0::bigint,'Owner B cannot see attendance A');
select is((select count(*) from host_attendance_changes),0::bigint,'Owner B cannot see audit A');
select throws_ok('select pg_temp.save(pg_temp.host_cmd(1))','42501',null,'Business checked before retry');
select lives_ok($$select flocktow_save_attendance('20000000-0000-4000-8000-000000000002',pg_temp.host_cmd(1))$$,'Request and name isolated by business');
select throws_ok($$select flocktow_save_attendance('20000000-0000-4000-8000-000000000002',pg_temp.edit_cmd(5))$$,'42501',null,'Foreign host edit rejected');
select throws_ok($$select flocktow_save_attendance('20000000-0000-4000-8000-000000000002',pg_temp.record_cmd(5))$$,'42501',null,'Foreign host attendance rejected');
select throws_ok($$select flocktow_save_attendance('20000000-0000-4000-8000-000000000002',pg_temp.correct_cmd(5))$$,'42501',null,'Foreign correction rejected');

reset role;
create function pg_temp.reject_audit() returns trigger language plpgsql as $$begin raise exception 'audit failure'; end$$;
create trigger reject_audit before insert on host_attendance_changes for each row execute function pg_temp.reject_audit();
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000005';
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(88)||'{"name":"Transient"}')$$,'P0001','audit failure','Failed audit aborts creation');
select is((select count(*) from hosts),1::bigint,'Host rolled back');
select is((select count(*) from host_shifts),1::bigint,'Schedule rolled back');
select throws_ok($$select pg_temp.save(pg_temp.correct_cmd(89)||'{"status":"Tidak Hadir","version":2}')$$,'P0001','audit failure','Failed audit aborts correction');
select is((select version from host_attendance where id=current_setting('test.att')::uuid),2,'Version rolled back');
select is((select status from host_attendance where id=current_setting('test.att')::uuid),'Izin','Status rolled back');
reset role;
drop trigger reject_audit on host_attendance_changes;
set local role authenticated;
select lives_ok($$select set_config('test.limit_host',pg_temp.save(pg_temp.host_cmd(90)||'{"name":"Batas","days":[1,2,3,4,5,6,7]}')::text,true)$$,
  'New host for the time and capacity checks');
-- A check-in one hour from now can fall after midnight, still within the 19:00–03:00 shift.
create function pg_temp.today_cmd() returns jsonb language sql as $$
  select pg_temp.record_cmd(91)||jsonb_build_object('hostId',current_setting('test.limit_host'),
    'date',to_char(wib,'YYYY-MM-DD'),'checkIn',to_char(wib,'YYYY-MM-DD"T"HH24:MI":00+07:00"'),
    'checkOut',to_char(wib+interval '1 hour','YYYY-MM-DD"T"HH24:MI":00+07:00"'))
  from (select clock_timestamp() at time zone 'Asia/Jakarta' as wib) t
$$;
select throws_ok($$select pg_temp.save(pg_temp.today_cmd()||jsonb_build_object('status','Sedang Bekerja',
  'checkIn',pg_temp.today_cmd()->>'checkOut','checkOut',null))$$,'22023',null,'Future check-in rejected by database clock');
select throws_ok('select pg_temp.save(pg_temp.today_cmd())','22023',null,'Future checkout rejected by database clock');
reset role;
insert into host_attendance(business_id,host_id,work_date,shift_start,shift_end,status)
  select pg_temp.biz(),current_setting('test.limit_host')::uuid,date '1990-01-01'+i,time '09:00',time '17:00','Izin'
  from generate_series(1,9996) i;
set local role authenticated;
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(91)||jsonb_build_object('hostId',current_setting('test.limit_host')))$$,'54000',null,'Reject over 10000 rows');
select is((select count(*) from host_attendance),10000::bigint,'No partial write at limit');
select lives_ok($$select pg_temp.save(pg_temp.correct_cmd(92)||'{"version":2,"status":"Selesai","checkIn":"2024-03-01T00:05:00+07:00","checkOut":"2024-03-01T03:00:00+07:00"}')$$,
  'Can correct at capacity using the original overnight schedule');
reset role;
with bulk as (
  insert into hosts(business_id,name,platform,active)
    select pg_temp.biz(),'Synthetic host '||i,'Shopee',true from generate_series(1,9998) i
    returning id,business_id,version
)
insert into host_shifts(business_id,host_id,shift_start,shift_end,days,version)
  select business_id,id,time '09:00',time '17:00',array[1,2,3,4,5],version from bulk;
set local role authenticated;
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(93)||'{"name":"Excess"}')$$,'54000',null,'Reject over 10000 hosts');
select is((select count(*) from host_shifts),10000::bigint,'No additional schedule at host limit');
select is(pg_temp.save(pg_temp.host_cmd(1)),current_setting('test.host')::uuid,'Original retry remains valid at capacity');
reset role;
select results_eq('select id,stock_qty from products order by id','select * from prior_stock order by id','Inventory unchanged');
select results_eq('select (select count(*) from stock_movements),(select count(*) from sales_orders),(select count(*) from operating_expense_entries),(select count(*) from assets)',
  'select * from prior_totals','Stock movements, orders, expenses and assets unchanged');
select * from finish();
rollback;
