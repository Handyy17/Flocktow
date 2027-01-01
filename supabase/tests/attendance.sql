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
create function pg_temp.shift(patch jsonb default '{}') returns jsonb language sql as $$
  select '{"shiftStart":"19:00","shiftEnd":"03:00","days":[1,2,3,4,5,6],"location":"Studio"}'::jsonb||patch
$$;
create function pg_temp.shifts(variadic items jsonb[]) returns jsonb language sql as $$
  select jsonb_build_object('shifts',to_jsonb(items))
$$;
create function pg_temp.host_cmd(n int) returns jsonb language sql as $$
  select pg_temp.cmd(n)||'{"kind":"createHost","name":"Host uji","active":true,"platform":"TikTok"}'||pg_temp.shifts(pg_temp.shift())
$$;
create function pg_temp.save(c jsonb) returns uuid language sql as $$
  select flocktow_save_attendance(pg_temp.biz(),c)
$$;
create function pg_temp.record_cmd(n int) returns jsonb language sql as $$
  select pg_temp.cmd(n)||jsonb_build_object('kind','record','hostId',current_setting('test.host'),'hostVersion',1,
    'shiftStart','19:00','date','2024-02-29','status','Selesai','checkIn','2024-02-29T19:05:00+07:00','checkOut','2024-03-01T03:00:00+07:00')
$$;
create function pg_temp.correct_cmd(n int) returns jsonb language sql as $$
  select pg_temp.cmd(n)||jsonb_build_object('kind','correct','id',current_setting('test.att'),'version',1,'reason',' Sakit ',
    'status','Izin','checkIn',null,'checkOut',null)
$$;
create function pg_temp.edit_cmd(n int) returns jsonb language sql as $$
  select pg_temp.host_cmd(n)||jsonb_build_object('kind','editHost','id',current_setting('test.host'),'version',1,
    'active',false,'platform','Shopee')||pg_temp.shifts(pg_temp.shift('{"shiftStart":"10:00","shiftEnd":"18:00","location":"Rumah"}'))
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
select throws_ok(format('select pg_temp.save(pg_temp.host_cmd(7)||pg_temp.shifts(pg_temp.shift(%L)))',patch),'22023',null,label)
  from (values ('{"days":[]}','Empty workweek'),('{"days":[0]}','Invalid weekday'),('{"days":[1,1]}','Duplicate weekdays'),
    ('{"days":["2"]}','Non-numeric weekday'),('{"days":"1"}','Weekdays are not a list'),
    ('{"shiftEnd":"19:00"}','Equal shift endpoints'),('{"shiftEnd":"24:00"}','Unrepresentable hour'),('{"shiftStart":1900}','Numeric hour'),
    ('{"location":"Kantor"}','Unknown location'),('{"location":null}','Missing location'),('{"version":1}','Extra shift field')
  ) as invalid(patch,label);
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||pg_temp.shifts(pg_temp.shift()-'location'))$$,'22023',null,'Shift without a location');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||pg_temp.shifts('"19:00"'))$$,'22023',null,'Shift is not an object');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"shifts":[]}')$$,'22023',null,'Host without a shift');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"shifts":{}}')$$,'22023',null,'Shifts are not a list');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)-'shifts'||'{"shiftStart":"19:00","shiftEnd":"03:00","days":[1]}')$$,'22023',null,'Single-schedule command from before 6G.1');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||jsonb_build_object('shifts',(select jsonb_agg(
  pg_temp.shift(jsonb_build_object('shiftStart',lpad(i::text,2,'0')||':00','shiftEnd',lpad(i::text,2,'0')||':30'))) from generate_series(1,22) i)))$$,
  '22023',null,'More than 21 shifts');
-- Overlaps count within a day, across midnight, and from Sunday night into Monday.
select throws_ok(format('select pg_temp.save(pg_temp.host_cmd(7)||pg_temp.shifts(%L,%L))',pg_temp.shift(a),pg_temp.shift(b)),'22023','Shift bertumpuk.',label)
  from (values
    ('{"shiftStart":"09:00","shiftEnd":"12:00","days":[1]}'::jsonb,'{"shiftStart":"11:59","shiftEnd":"15:00","days":[1]}'::jsonb,'Overlap on the same day'),
    ('{"shiftStart":"12:00","shiftEnd":"15:00","days":[1,3]}','{"shiftStart":"09:00","shiftEnd":"18:00","days":[2,3]}','Overlap on one shared day'),
    ('{"shiftStart":"22:00","shiftEnd":"06:00","days":[2]}','{"shiftStart":"05:59","shiftEnd":"09:00","days":[3]}','Overnight into the next day'),
    ('{"shiftStart":"05:00","shiftEnd":"09:00","days":[1]}','{"shiftStart":"22:00","shiftEnd":"06:00","days":[7]}','Sunday night into Monday'),
    ('{"shiftStart":"22:00","shiftEnd":"06:00","days":[7]}','{"shiftStart":"05:00","shiftEnd":"09:00","days":[1]}','Sunday night into Monday, either order'),
    ('{"shiftStart":"19:00","shiftEnd":"03:00","days":[4]}','{"shiftStart":"19:00","shiftEnd":"03:00","days":[4]}','Identical shifts')
  ) as pairs(a,b,label);
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)||'{"business_id":"x"}')$$,'22023',null,'Extra field');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(7)-'name')$$,'22023',null,'Missing name');
select is((select count(*) from hosts),0::bigint,'No invalid write');
select lives_ok($$select set_config('test.host',pg_temp.save(pg_temp.host_cmd(1))::text,true)$$,'Owner A creates a host');
select is(pg_temp.save(pg_temp.host_cmd(1)),current_setting('test.host')::uuid,'Retry returns host');
select is((select count(*) from host_shifts),1::bigint,'Exactly one shift');
select is((select days from host_shifts),array[1,2,3,4,5,6],'ISO weekdays');
select is((select location from host_shifts),'Studio','Shift location');
select is((select count(*) from host_attendance_changes),1::bigint,'Single receipt');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(1)||'{"name":"Other"}')$$,'23505',null,'Reused request with changed data');
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(8)||'{"name":" HOST UJI "}')$$,'23505',null,'Case-insensitive duplicate');

select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"hostVersion":2}')$$,'40001',null,'Stale host version');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"shiftStart":"19:05"}')$$,'22023',null,'Browser cannot replace the schedule');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"shiftStart":"19"}')$$,'22023',null,'Malformed shift start');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)-'shiftStart')$$,'22023',null,'Record must name its shift');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(9)||'{"location":"Rumah"}')$$,'22023',null,'Browser cannot choose the location');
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
select is((select location from host_attendance),'Studio','Location copied from the shift');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(10))$$,'23505',null,'Duplicate work date');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(10)||'{"date":"2024-03-01","checkIn":"2024-03-01T02:00:00+07:00"}')$$,'23P01',null,'Overlapping work');
select lives_ok($$select pg_temp.save(pg_temp.record_cmd(11)||'{"date":"2024-03-01","checkIn":"2024-03-02T00:05:00+07:00","checkOut":null,"status":"Sedang Bekerja"}')$$,'Late arrival after midnight');
-- Since 6G.3 a forgotten check-out ends with its shift for overlap purposes.
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(12)||'{"date":"2024-03-02","checkIn":"2024-03-02T02:00:00+07:00","checkOut":null,"status":"Sedang Bekerja"}')$$,'23P01',null,'No work inside a forgotten shift');
select lives_ok($$select pg_temp.save(pg_temp.record_cmd(13)||'{"date":"2024-02-28","checkIn":null,"checkOut":null,"status":"Belum Hadir"}')$$,'Not arrived');
select lives_ok($$select pg_temp.save(pg_temp.record_cmd(14)||'{"date":"2024-02-27","checkIn":null,"checkOut":null,"status":"Tidak Hadir"}')$$,'Absent');

select lives_ok('select pg_temp.save(pg_temp.edit_cmd(3))','Deactivate and change schedule');
select is(pg_temp.save(pg_temp.edit_cmd(3)),current_setting('test.host')::uuid,'Host edit retry');
select is((select version from hosts),2,'Host version incremented once');
select is((select version from host_shifts),2,'Schedule version follows profile');
select is((select shift_end from host_shifts),time '18:00','New shift applied');
select is((select before_data->'shifts'->0->>'shift_start' from host_attendance_changes where action='editHost'),'19:00:00','Audit keeps the replaced shift');
select is((select after_data->'shifts'->0->>'location' from host_attendance_changes where action='editHost'),'Rumah','Audit keeps the new location');
select throws_ok('select pg_temp.save(pg_temp.edit_cmd(15))','40001',null,'Stale edit');
select throws_ok($$select pg_temp.save(pg_temp.record_cmd(16)||'{"hostVersion":2}')$$,'22023',null,'Inactive host cannot be scheduled');
select throws_ok($$select pg_temp.save(pg_temp.correct_cmd(4)||'{"reason":"  "}')$$,'22023',null,'Blank reason');
select throws_ok($$select pg_temp.save(pg_temp.correct_cmd(4)||'{"date":"2024-03-01"}')$$,'22023',null,'Cannot move history');
select lives_ok('select pg_temp.save(pg_temp.correct_cmd(4))','Correction for inactive host');
select is(pg_temp.save(pg_temp.correct_cmd(4)),current_setting('test.att')::uuid,'Correction retry');
select is((select shift_start from host_attendance where id=current_setting('test.att')::uuid),time '19:00','Original shift kept');
select is((select location from host_attendance where id=current_setting('test.att')::uuid),'Studio','Original location kept');
select is((select version from host_attendance where id=current_setting('test.att')::uuid),2,'One version increment');
select is((select count(*) from host_attendance_changes where action='correct'),1::bigint,'One correction receipt');
select is((select reason from host_attendance_changes where action='correct'),'Sakit','Reason trimmed');
select is((select before_data->>'status' from host_attendance_changes where action='correct'),'Selesai','Before snapshot');
select is((select after_data->>'status' from host_attendance_changes where action='correct'),'Izin','After snapshot');
select is((select actor from host_attendance_changes where action='correct'),auth.uid(),'Identity from session');
select throws_ok('select pg_temp.save(pg_temp.correct_cmd(17))','40001',null,'Stale correction');
select throws_ok($$select pg_temp.save(pg_temp.correct_cmd(4)||'{"reason":"Different"}')$$,'23505',null,'Changed retry rejected');

-- Two shifts on one day: Thursday 29 February 2024 from the studio, then from home.
create function pg_temp.pair_cmd(n int) returns jsonb language sql as $$
  select pg_temp.host_cmd(n)||'{"name":"Dua shift"}'||pg_temp.shifts(
    pg_temp.shift('{"shiftStart":"09:00","shiftEnd":"12:00","days":[4,5]}'),
    pg_temp.shift('{"shiftStart":"12:00","shiftEnd":"15:00","days":[4],"location":"Rumah"}'),
    pg_temp.shift('{"shiftStart":"22:00","shiftEnd":"05:00","days":[7]}'),
    pg_temp.shift('{"shiftStart":"05:00","shiftEnd":"06:00","days":[1]}'),
    pg_temp.shift('{"shiftStart":"09:00","shiftEnd":"10:00","days":[6],"location":"Rumah"}'))
$$;
create function pg_temp.pair_record(n int,start text,arrival text,departure text) returns jsonb language sql as $$
  select pg_temp.record_cmd(n)||jsonb_build_object('hostId',current_setting('test.pair'),'shiftStart',start,
    'checkIn','2024-02-29T'||arrival||':00+07:00','checkOut','2024-02-29T'||departure||':00+07:00')
$$;
select lives_ok($$select set_config('test.pair',pg_temp.save(pg_temp.pair_cmd(30))::text,true)$$,
  'Adjacent shifts, other days and the edge of the week do not overlap');
select is(pg_temp.save(pg_temp.pair_cmd(30)),current_setting('test.pair')::uuid,'Retry returns the same host');
select results_eq($$select position::int,shift_start,location,version from host_shifts where host_id=current_setting('test.pair')::uuid order by position$$,
  $$values (1,time '09:00','Studio',1),(2,time '12:00','Rumah',1),(3,time '22:00','Studio',1),(4,time '05:00','Studio',1),(5,time '09:00','Rumah',1)$$,
  'Shifts keep their order and location');
select is((select jsonb_array_length(after_data->'shifts') from host_attendance_changes where request_id='64000000-0000-4000-8000-000000000030'),5,'Audit stores every shift');
select lives_ok($$select set_config('test.morning',pg_temp.save(pg_temp.pair_record(31,'09:00','09:04','12:00'))::text,true)$$,'First shift of the day');
select lives_ok($$select set_config('test.noon',pg_temp.save(pg_temp.pair_record(32,'12:00','12:06','15:00'))::text,true)$$,'Second shift of the same day');
select isnt(current_setting('test.morning'),current_setting('test.noon'),'Two separate records');
select is(pg_temp.save(pg_temp.pair_record(32,'12:00','12:06','15:00')),current_setting('test.noon')::uuid,'Retry keeps one record per shift');
select results_eq($$select shift_start,shift_end,location,check_out-check_in from host_attendance where host_id=current_setting('test.pair')::uuid order by shift_start$$,
  $$values (time '09:00',time '12:00','Studio',interval '2 hours 56 minutes'),(time '12:00',time '15:00','Rumah',interval '2 hours 54 minutes')$$,
  'Each record has its own hours, location and duration');
select throws_ok($$select pg_temp.save(pg_temp.pair_record(33,'09:00','07:00','08:00'))$$,'23505',null,'Same shift twice on one date');
select throws_ok($$select pg_temp.save(pg_temp.pair_record(33,'22:00','22:00','23:00'))$$,'22023',null,'Shift of another weekday');
select lives_ok($$select pg_temp.save(pg_temp.pair_record(34,'09:00','09:00','10:00')||'{"date":"2024-02-24","checkIn":"2024-02-24T09:00:00+07:00","checkOut":"2024-02-24T10:00:00+07:00"}')$$,
  'Same start on Saturday is a different shift');
select is((select location from host_attendance where host_id=current_setting('test.pair')::uuid and work_date='2024-02-24'),'Rumah','Weekday selects the shift and its location');
select lives_ok($$select pg_temp.save(pg_temp.pair_record(35,'09:00','09:00','10:00')||'{"date":"2024-03-01","status":"Sedang Bekerja","checkIn":"2024-03-01T09:00:00+07:00","checkOut":null}')$$,
  'Friday shift left open');
select lives_ok($$select pg_temp.save(pg_temp.pair_record(36,'09:00','09:00','10:00')||'{"date":"2024-03-02","checkIn":"2024-03-02T09:00:00+07:00","checkOut":"2024-03-02T10:00:00+07:00"}')$$,
  'A forgotten shift does not block the next one');
select throws_ok($$select pg_temp.save(pg_temp.correct_cmd(37)||jsonb_build_object('id',current_setting('test.noon'),'status','Selesai',
  'checkIn','2024-02-29T12:00:00+07:00','checkOut','2024-03-01T09:30:00+07:00'))$$,'23P01',null,'Correction may not reach into a forgotten shift');
select throws_ok($$select pg_temp.save(pg_temp.correct_cmd(37)||jsonb_build_object('id',current_setting('test.noon'),'status','Selesai',
  'checkIn','2024-02-29T11:59:00+07:00','checkOut','2024-02-29T15:00:00+07:00'))$$,'23P01',null,'Correction may not overlap the other shift');
select lives_ok($$select pg_temp.save(pg_temp.correct_cmd(37)||jsonb_build_object('id',current_setting('test.noon'),'status','Selesai',
  'checkIn','2024-02-29T12:00:00+07:00','checkOut','2024-02-29T15:00:00+07:00'))$$,'Correction up to the end of the first shift');
select is((select version from host_attendance where id=current_setting('test.morning')::uuid),1,'The other record is untouched');
-- Replacing a schedule never changes or reopens hours that were already recorded.
create function pg_temp.pair_edit(n int,version int,shifts jsonb) returns jsonb language sql as $$
  select pg_temp.pair_cmd(n)||jsonb_build_object('kind','editHost','id',current_setting('test.pair'),'version',version)||shifts
$$;
select throws_ok($$select pg_temp.save(pg_temp.pair_edit(38,1,pg_temp.shifts(pg_temp.shift(),pg_temp.shift('{"shiftStart":"02:00","shiftEnd":"04:00"}'))))$$,
  '22023','Shift bertumpuk.','Overlapping edit rejected');
select is((select count(*) from host_shifts where host_id=current_setting('test.pair')::uuid and version=1),5::bigint,'Rejected edit keeps the schedule');
select lives_ok($$select pg_temp.save(pg_temp.pair_edit(38,1,pg_temp.shifts(
  pg_temp.shift('{"shiftStart":"10:00","shiftEnd":"13:00","days":[4]}'),pg_temp.shift('{"shiftStart":"19:00","shiftEnd":"01:00","days":[4],"location":"Rumah"}'))))$$,
  'Edit to fewer shifts');
select results_eq($$select position::int,shift_start,version from host_shifts where host_id=current_setting('test.pair')::uuid order by position$$,
  $$values (1,time '10:00',2),(2,time '19:00',2)$$,'Removed shifts are gone, version follows the host');
select is((select jsonb_array_length(before_data->'shifts') from host_attendance_changes where request_id='64000000-0000-4000-8000-000000000038'),5,'Audit keeps the removed shifts');
select is((select count(*) from host_attendance where host_id=current_setting('test.pair')::uuid),5::bigint,'Attendance survives removed shifts');
select throws_ok($$select pg_temp.save(pg_temp.pair_record(39,'10:00','15:00','16:00')||'{"hostVersion":2}')$$,'23505',null,'Changed shift cannot duplicate recorded hours');
select lives_ok($$select pg_temp.save(pg_temp.pair_record(39,'19:00','19:00','23:00')||'{"hostVersion":2}')$$,'New evening shift on the same date');
select throws_ok($$select pg_temp.save(pg_temp.pair_record(40,'19:00','19:00','23:00'))$$,'40001',null,'Stale schedule');
-- Put the shared counters back to one host and one schedule for the checks below.
reset role;
delete from host_attendance_changes where host_id=current_setting('test.pair')::uuid;
delete from host_attendance where host_id=current_setting('test.pair')::uuid;
delete from host_shifts where host_id=current_setting('test.pair')::uuid;
delete from hosts where id=current_setting('test.pair')::uuid;
set local role authenticated;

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
select lives_ok($$select set_config('test.limit_host',pg_temp.save(pg_temp.host_cmd(90)||'{"name":"Batas"}'||pg_temp.shifts(pg_temp.shift('{"days":[1,2,3,4,5,6,7]}')))::text,true)$$,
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
insert into host_shifts(business_id,host_id,position,shift_start,shift_end,days,location,version)
  select business_id,id,1,time '09:00',time '17:00',array[1,2,3,4,5],'Studio',version from bulk;
set local role authenticated;
select throws_ok($$select pg_temp.save(pg_temp.host_cmd(93)||'{"name":"Excess"}')$$,'54000',null,'Reject over 10000 hosts');
select is((select count(*) from host_shifts),10000::bigint,'No additional schedule at host limit');
select throws_ok($$select pg_temp.save(pg_temp.edit_cmd(94)||jsonb_build_object('id',current_setting('test.limit_host'),'name','Batas')
  ||pg_temp.shifts(pg_temp.shift(),pg_temp.shift('{"shiftStart":"09:00","shiftEnd":"12:00"}')))$$,'54000','Batas jadwal.','Reject over 10000 shifts');
select is((select count(*) from host_shifts),10000::bigint,'Schedule unchanged at the shift limit');
select is(pg_temp.save(pg_temp.host_cmd(1)),current_setting('test.host')::uuid,'Original retry remains valid at capacity');
reset role;
select results_eq('select id,stock_qty from products order by id','select * from prior_stock order by id','Inventory unchanged');
select results_eq('select (select count(*) from stock_movements),(select count(*) from sales_orders),(select count(*) from operating_expense_entries),(select count(*) from assets)',
  'select * from prior_totals','Stock movements, orders, expenses and assets unchanged');
select * from finish();
rollback;
