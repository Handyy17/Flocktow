-- Synthetic identities in a disposable database only. Never run on Cloud.
begin;
set local search_path = public, extensions;
do $$ begin
  if to_regprocedure('extensions.plan(integer)') is null then create extension if not exists pgtap with schema extensions; end if;
end $$;
select no_plan();
-- 1-2 Owners of A and B. 3 Dina, 4 Sinta, 5 Raka (A), 6 Budi (B). 7 screen of A.
-- 11/12 businesses.
create function pg_temp.k(n int) returns uuid language sql as $$
  select ('76000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.id(name text) returns uuid language sql stable as $$select current_setting('test.'||name)::uuid$$;
create function pg_temp.sign_in(member int,session int default null) returns text language sql as $$
  select set_config('request.jwt.claims',jsonb_strip_nulls(jsonb_build_object('sub',pg_temp.k(member),'role','authenticated',
    'session_id',pg_temp.k(coalesce(session,40+member))))::text,true)
$$;
-- Shifts are placed around the current minute, so this file passes at any hour.
create function pg_temp.at(minutes int) returns timestamp language sql stable as $$
  select date_trunc('minute',now() at time zone 'Asia/Jakarta')+make_interval(mins=>minutes)
$$;
create function pg_temp.wib(minutes int) returns timestamptz language sql stable as $$select pg_temp.at(minutes) at time zone 'Asia/Jakarta'$$;
create function pg_temp.stamp(minutes int) returns text language sql stable as $$
  select to_char(pg_temp.at(minutes),'YYYY-MM-DD"T"HH24:MI":00+07:00"')
$$;
create function pg_temp.shift(from_min int,to_min int,location text default 'Rumah') returns jsonb language sql stable as $$
  select jsonb_build_object('shiftStart',to_char(pg_temp.at(from_min),'HH24:MI'),'shiftEnd',to_char(pg_temp.at(to_min),'HH24:MI'),
    'days',array[1,2,3,4,5,6,7],'location',location)
$$;
create function pg_temp.host_cmd(n int,title text,variadic shifts jsonb[]) returns jsonb language sql as $$
  select jsonb_build_object('kind','createHost','request',pg_temp.k(n),'name',title,'platform','TikTok','active',true,'shifts',to_jsonb(shifts))
$$;
create function pg_temp.punch(n int,from_min int) returns uuid language sql as $$
  select flocktow_host_punch(jsonb_build_object('kind','checkIn','request',pg_temp.k(n),'date',to_char(pg_temp.at(from_min),'YYYY-MM-DD'),
    'shiftStart',to_char(pg_temp.at(from_min),'HH24:MI'),'code',null))
$$;
create function pg_temp.leave(n int,entry text) returns uuid language sql as $$
  select flocktow_host_punch(jsonb_build_object('kind','checkOut','request',pg_temp.k(n),'id',pg_temp.id(entry),'code',null))
$$;
-- The commands of the Host page.
create function pg_temp.go(n int,entry text,platform text default 'TikTok',note text default null) returns jsonb language sql stable as $$
  select jsonb_build_object('kind','startLive','request',pg_temp.k(n),'attendanceId',pg_temp.id(entry),'platform',platform,'note',note)
$$;
create function pg_temp.stop(n int,session text,note text default null) returns jsonb language sql stable as $$
  select jsonb_build_object('kind','endLive','request',pg_temp.k(n),'id',pg_temp.id(session),'note',note)
$$;
create function pg_temp.live(command jsonb) returns uuid language sql as $$select flocktow_host_live(command)$$;
-- The corrections of the Owner, in minutes from now. No end means still live.
create function pg_temp.fix(n int,session text,version int,from_min int,to_min int default null) returns jsonb language sql stable as $$
  select jsonb_build_object('request',pg_temp.k(n),'id',pg_temp.id(session),'version',version,'platform','Shopee','note','Diperiksa',
    'startedAt',pg_temp.stamp(from_min),'endedAt',pg_temp.stamp(to_min),'reason','Cocokkan dengan rekaman')
$$;
create function pg_temp.correct(command jsonb,business int default 11) returns uuid language sql as $$
  select flocktow_correct_live(pg_temp.k(business),command)
$$;
create function pg_temp.hours(n int,entry text,version int,from_min int,to_min int,state text default 'Selesai') returns uuid language sql as $$
  select flocktow_save_attendance(pg_temp.k(11),jsonb_build_object('kind','correct','request',pg_temp.k(n),'id',pg_temp.id(entry),
    'version',version,'reason','Cocokkan jam','status',state,'checkIn',pg_temp.stamp(from_min),'checkOut',pg_temp.stamp(to_min)))
$$;
-- Time passes: both the check-in and the session move back, as the schema owner.
create function pg_temp.age(entry text,arrived int,session text default null,started int default null) returns void language sql as $$
  update public.host_attendance set check_in=pg_temp.wib(arrived) where id=pg_temp.id(entry);
  update public.live_sessions set started_at=pg_temp.wib(started) where session is not null and id=pg_temp.id(session);
$$;

insert into auth.users(id,email,role,email_confirmed_at,encrypted_password,raw_app_meta_data)
  select pg_temp.k(n),'live-'||n||'@example.invalid','authenticated',now(),'hash-'||n,'{"provider":"email"}' from generate_series(1,7) n;
insert into auth.sessions(id,user_id) select pg_temp.k(40+n),pg_temp.k(n) from generate_series(1,7) n;
insert into businesses(id,name,owner_id) values (pg_temp.k(11),'Studio A',pg_temp.k(1)),(pg_temp.k(12),'Studio B',pg_temp.k(2));

select ok(not has_table_privilege('anon',t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),'Anon cannot touch '||t)
  from unnest(array['public.live_sessions','public.live_session_changes']) t;
select ok(has_table_privilege('authenticated',t,'SELECT') and not has_table_privilege('authenticated',t,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
  'A login only reads '||t) from unnest(array['public.live_sessions','public.live_session_changes']) t;
select ok(not exists(select from pg_roles where rolname='service_role' and has_table_privilege(oid,t::regclass,'SELECT,INSERT,UPDATE,DELETE')),
  'The secret key cannot touch '||t) from unnest(array['public.live_sessions','public.live_session_changes']) t;
select ok((select relrowsecurity from pg_class where oid=t::regclass),t||' has RLS')
  from unnest(array['public.live_sessions','public.live_session_changes']) t;
select ok(not has_function_privilege('anon',f,'EXECUTE') and has_function_privilege('authenticated',f,'EXECUTE'),'Only a login executes '||f)
  from unnest(array['public.flocktow_host_live(jsonb)','public.flocktow_correct_live(uuid,jsonb)']) f;
select ok(not exists(select from pg_roles r where r.rolname='service_role' and has_function_privilege(r.oid,f::regprocedure,'EXECUTE')),
  'The secret key cannot execute '||f) from unnest(array['public.flocktow_host_live(jsonb)','public.flocktow_correct_live(uuid,jsonb)']) f;
select ok(not has_function_privilege('authenticated','flocktow_private.check_out_closed(public.host_attendance,timestamptz)','EXECUTE'),
  'The shared limit stays internal');

-- Dina has two shifts in a row, Sinta one from the studio, Raka and Budi one.
set local role authenticated;
select pg_temp.sign_in(1);
select set_config('test.dina',flocktow_save_attendance(pg_temp.k(11),pg_temp.host_cmd(21,'Dina',
  pg_temp.shift(-180,-10),pg_temp.shift(-10,120)))::text,true);
select set_config('test.sinta',flocktow_save_attendance(pg_temp.k(11),pg_temp.host_cmd(22,'Sinta',pg_temp.shift(-60,60,'Studio')))::text,true);
select set_config('test.raka',flocktow_save_attendance(pg_temp.k(11),pg_temp.host_cmd(23,'Raka',pg_temp.shift(-30,90)))::text,true);
select pg_temp.sign_in(2);
select set_config('test.budi',flocktow_save_attendance(pg_temp.k(12),pg_temp.host_cmd(24,'Budi',pg_temp.shift(-30,90)))::text,true);
reset role;
insert into host_accounts(user_id,business_id,host_id,temporary_password_mark,revision)
  select pg_temp.k(n),pg_temp.k(b),pg_temp.id(h),repeat('0',64),pg_temp.k(n) from (values (3,11,'dina'),(4,11,'sinta'),(5,11,'raka'),(6,12,'budi')) v(n,b,h);
insert into studio_screens(id,business_id,name,created_by) values(pg_temp.k(71),pg_temp.k(11),'Lantai 1',pg_temp.k(1));
insert into host_accounts(user_id,business_id,screen_id,temporary_password_mark,revision)
  values(pg_temp.k(7),pg_temp.k(11),pg_temp.k(71),repeat('0',64),pg_temp.k(7));
-- The Owner has noted Sinta before the check-in.
set local role authenticated;
select pg_temp.sign_in(1);
select set_config('test.sinta_in',flocktow_save_attendance(pg_temp.k(11),jsonb_build_object('kind','record','request',pg_temp.k(25),
  'hostId',pg_temp.id('sinta'),'hostVersion',1,'shiftStart',to_char(pg_temp.at(-60),'HH24:MI'),'date',to_char(pg_temp.at(-60),'YYYY-MM-DD'),
  'status','Belum Hadir','checkIn',null,'checkOut',null))::text,true);

-- Nothing starts before the check-in, and only the Host of the record starts it.
select throws_ok($$select pg_temp.live(pg_temp.go(30,'sinta_in'))$$,'42501',null,'An Owner does not start a session');
select pg_temp.sign_in(4);
select throws_ok($$select pg_temp.live(pg_temp.go(30,'sinta_in'))$$,'QA010',null,'No session before the check-in');
select pg_temp.sign_in(5);
select lives_ok($$select set_config('test.raka_in',pg_temp.punch(26,-30)::text,true)$$,'Raka checks in');
select pg_temp.sign_in(6);
select lives_ok($$select set_config('test.budi_in',pg_temp.punch(27,-30)::text,true)$$,'Budi checks in at B');
select throws_ok($$select pg_temp.live(pg_temp.go(30,'raka_in'))$$,'42501',null,'Not for a record of another business');
select pg_temp.sign_in(4);
select throws_ok($$select pg_temp.live(pg_temp.go(30,'raka_in'))$$,'42501',null,'Not for a record of a colleague');
select pg_temp.sign_in(7);
select throws_ok($$select pg_temp.live(pg_temp.go(30,'raka_in'))$$,'42501',null,'A studio screen starts nothing');
select pg_temp.sign_in(5,99);
select throws_ok($$select pg_temp.live(pg_temp.go(30,'raka_in'))$$,'42501',null,'A signed-out Host starts nothing');
select pg_temp.sign_in(5);
select throws_ok(format('select pg_temp.live(%s)',command),'22023',null,label) from (values
  ('null','Missing command'),($$pg_temp.go(30,'raka_in')-'note'$$,'Missing note field'),
  ($$pg_temp.go(30,'raka_in')||'{"kind":"correctLive"}'$$,'Unknown action'),
  ($$pg_temp.go(30,'raka_in','Facebook')$$,'Unknown platform'),
  ($$pg_temp.go(30,'raka_in')||'{"startedAt":"2026-01-01T09:00:00+07:00"}'$$,'The browser cannot choose the time'),
  ($$pg_temp.go(30,'raka_in')||'{"hostId":"x"}'$$,'The browser cannot choose the Host'),
  ($$pg_temp.go(30,'raka_in')||'{"platform":null}'$$,'Platform is required'),
  ($$pg_temp.go(30,'raka_in','TikTok',repeat('x',501))$$,'Note too long')) v(command,label);
select is((select count(*) from live_sessions),0::bigint,'No refused command wrote anything');

-- One session at a time, started by the clock of the database.
select lives_ok($$select set_config('test.first',pg_temp.live(pg_temp.go(31,'raka_in','Shopee',E'  Diskon gajian\n'))::text,true)$$,'Raka goes live from home');
select results_eq($$select host_id,attendance_id,platform,note,ended_at,version,started_at=date_trunc('minute',started_at),
    started_at between statement_timestamp()-interval '2 minutes' and statement_timestamp() from live_sessions$$,
  $$values (pg_temp.id('raka'),pg_temp.id('raka_in'),'Shopee','Diskon gajian',null::timestamptz,1,true,true)$$,'Platform, trimmed note and server time');
select is((select version from host_attendance where id=pg_temp.id('raka_in')),1,'The attendance record is not a new version');
select is(pg_temp.live(pg_temp.go(31,'raka_in','Shopee',E'  Diskon gajian\n')),pg_temp.id('first'),'A lost answer can be sent again');
select throws_ok($$select pg_temp.live(pg_temp.go(31,'raka_in','TikTok'))$$,'23505',null,'A request ID keeps its command');
select throws_ok($$select pg_temp.live(pg_temp.go(32,'raka_in'))$$,'QA008',null,'A second phone does not start a second session');
select is((select count(*) from live_sessions),1::bigint,'Still one session');
select throws_ok($$select pg_temp.live(pg_temp.stop(34,'first'))$$,'QA006',null,'Not ended within the same minute');
select throws_ok($$insert into live_sessions(business_id,host_id,attendance_id,platform,started_at)
  values(pg_temp.k(11),pg_temp.id('raka'),pg_temp.id('raka_in'),'TikTok',now())$$,'42501',null,'A Host writes no rows directly');
select throws_ok($$update live_sessions set started_at=started_at-interval '1 hour'$$,'42501',null,'Nor changes them');
reset role;
select throws_ok($$insert into live_sessions(business_id,host_id,attendance_id,platform,started_at)
  values(pg_temp.k(11),pg_temp.id('raka'),pg_temp.id('raka_in'),'TikTok',now())$$,'23505',null,'The table itself keeps one running session per record');

-- Who reads what.
set local role authenticated;
select results_eq(format('select pg_temp.sign_in(%s) is not null,(select count(*) from live_sessions),(select count(*) from live_session_changes)',n),
    format('values (true,%s::bigint,%s::bigint)',sessions,changes),label)
  from (values (5,1,0,'Raka reads the session, not the audit'),(4,0,0,'Sinta reads nothing of Raka'),(6,0,0,'Budi of B reads nothing'),
    (7,0,0,'A screen reads nothing'),(1,1,1,'The Owner of A reads both'),(2,0,0,'The Owner of B reads nothing')) v(n,sessions,changes,label);
select pg_temp.sign_in(5,99);
select is_empty('select * from live_sessions','A signed-out Host reads nothing');

-- A check-out waits for the session to end. Several sessions fit one shift.
reset role;
select pg_temp.age('raka_in',-25,'first',-20);
set local role authenticated;
select pg_temp.sign_in(5);
select throws_ok($$select pg_temp.leave(33,'raka_in')$$,'QA008',null,'No check-out while live');
select pg_temp.sign_in(4);
select throws_ok($$select pg_temp.live(pg_temp.stop(34,'first'))$$,'42501',null,'A colleague cannot end it');
select pg_temp.sign_in(5);
select is(pg_temp.live(pg_temp.stop(34,'first','Terjual 12')),pg_temp.id('first'),'Raka ends the session');
select is(pg_temp.live(pg_temp.stop(34,'first','Terjual 12')),pg_temp.id('first'),'The end can be sent again');
select results_eq($$select version,note,ended_at=date_trunc('minute',ended_at),ended_at>=pg_temp.wib(0) from live_sessions$$,
  $$values (2,'Terjual 12',true,true)$$,'Ended by the clock of the database with the last note');
select throws_ok($$select pg_temp.live(pg_temp.stop(35,'first'))$$,'QA010',null,'Ended only once');
select lives_ok($$select set_config('test.second',pg_temp.live(pg_temp.go(36,'raka_in'))::text,true)$$,'A second session in the same shift');
reset role;
update live_sessions set started_at=pg_temp.wib(-10),ended_at=pg_temp.wib(-5) where id=pg_temp.id('first');
select pg_temp.age('raka_in',-25,'second',-4);
set local role authenticated;
select pg_temp.sign_in(1);
select results_eq($$select action,actor,reason,before_data is null,after_data->>'version' from live_session_changes order by created_at$$,
  $$values ('startLive',pg_temp.k(5),null::text,true,'1'),('endLive',pg_temp.k(5),null,false,'2'),('startLive',pg_temp.k(5),null,true,'1')$$,
  'The audit names the Host');

-- The Owner corrects a session, always inside the hours of the record.
select throws_ok(format('select pg_temp.correct(%s)',command),code,null,label) from (values
  ('null','22023','Missing command'),($$pg_temp.fix(50,'first',2,-10,-5)-'reason'$$,'22023','Missing reason'),
  ($$pg_temp.fix(50,'first',2,-10,-5)||'{"reason":"  "}'$$,'22023','Blank reason'),
  ($$pg_temp.fix(50,'first',2,-10,-5)||'{"hostId":"x"}'$$,'22023','Extra field'),
  ($$pg_temp.fix(50,'first',2,-10,-5)||'{"platform":"Facebook"}'$$,'22023','Unknown platform'),
  ($$pg_temp.fix(50,'first',2,-10,-5)||'{"startedAt":"2026-12-19T09:00:30+07:00"}'$$,'22023','Seconds are not corrected'),
  ($$pg_temp.fix(50,'first',2,-10,-5)||'{"startedAt":null}'$$,'22023','A start is required'),
  ($$pg_temp.fix(50,'first',1,-10,-5)$$,'40001','Changed since it was opened'),
  ($$pg_temp.fix(50,'first',2,-5,-5)$$,'22023','No empty session'),
  ($$pg_temp.fix(50,'first',2,-10,30)$$,'22023','No end in the future'),
  ($$pg_temp.fix(50,'first',2,-10)$$,'22023','An ended session does not run again'),
  ($$pg_temp.fix(50,'first',2,-26,-5)$$,'QA009','Not before the check-in'),
  ($$pg_temp.fix(50,'first',2,-10,-3)$$,'23P01','Not over the running session'),
  ($$pg_temp.fix(50,'second',1,-6)$$,'23P01','The running session not over the first')) v(command,code,label);
select is(pg_temp.correct(pg_temp.fix(51,'first',2,-25,-4)),pg_temp.id('first'),'From the check-in up to the next session');
select is(pg_temp.correct(pg_temp.fix(51,'first',2,-25,-4)),pg_temp.id('first'),'A correction can be sent again');
select results_eq($$select platform,note,started_at,ended_at,version from live_sessions where id=pg_temp.id('first')$$,
  $$values ('Shopee','Diperiksa',pg_temp.wib(-25),pg_temp.wib(-4),3)$$,'Corrected once');
select results_eq($$select actor,reason,before_data->>'note',(before_data->>'version')::int,after_data->>'note' from live_session_changes where action='correctLive'$$,
  $$values (pg_temp.k(1),'Cocokkan dengan rekaman','Terjual 12',2,'Diperiksa')$$,'Reason, before and after are kept');
select is(pg_temp.correct(pg_temp.fix(52,'second',1,-3)),pg_temp.id('second'),'A running session keeps running after a correction');
select is((select ended_at from live_sessions where id=pg_temp.id('second')),null,'Still running');
select pg_temp.sign_in(2);
select throws_ok($$select pg_temp.correct(pg_temp.fix(53,'first',3,-20,-5))$$,'42501',null,'The Owner of B cannot correct for A');
select throws_ok($$select pg_temp.correct(pg_temp.fix(53,'first',3,-20,-5),12)$$,'42501',null,'Nor through their own business');
select pg_temp.sign_in(5);
select throws_ok($$select pg_temp.correct(pg_temp.fix(53,'first',3,-20,-5))$$,'42501',null,'A Host corrects nothing');

-- Corrected hours always cover the sessions, and never close over a running one.
select pg_temp.sign_in(1);
select throws_ok($$select pg_temp.hours(54,'raka_in',1,-25,-1)$$,'QA008',null,'Not checked out by the Owner while live');
select throws_ok($$select pg_temp.hours(54,'raka_in',1,-24,null,'Sedang Bekerja')$$,'QA009',null,'A later check-in would leave a session outside');
select lives_ok($$select pg_temp.hours(54,'raka_in',1,-28,null,'Sedang Bekerja')$$,'An earlier check-in covers it');
select pg_temp.sign_in(5);
select lives_ok($$select pg_temp.live(pg_temp.stop(55,'second'))$$,'The second session ends');
select lives_ok($$select pg_temp.leave(56,'raka_in')$$,'Now the check-out works');
select ok((select bool_and(s.started_at>=a.check_in and s.ended_at<=a.check_out) from live_sessions s join host_attendance a on a.id=s.attendance_id),
  'Every session lies within the working hours');
select throws_ok($$select pg_temp.live(pg_temp.go(57,'raka_in'))$$,'QA010',null,'No session after the check-out');
select pg_temp.sign_in(1);
select throws_ok($$select pg_temp.hours(58,'raka_in',3,-28,-2)$$,'QA009',null,'An earlier check-out would cut a session off');
select throws_ok($$select flocktow_save_attendance(pg_temp.k(11),jsonb_build_object('kind','correct','request',pg_temp.k(58),'id',pg_temp.id('raka_in'),
  'version',3,'reason','Izin','status','Izin','checkIn',null,'checkOut',null))$$,'QA009',null,'A day with sessions does not become Izin');
select is((select version from host_attendance where id=pg_temp.id('raka_in')),3,'Refused corrections change nothing');
select throws_ok($$select pg_temp.correct(pg_temp.fix(59,'second',3,-3,-1)||jsonb_build_object('endedAt',pg_temp.stamp(1)))$$,
  '22023',null,'Not past the present');
reset role;
update host_attendance set check_out=pg_temp.wib(-1) where id=pg_temp.id('raka_in');
update live_sessions set ended_at=pg_temp.wib(-2) where id=pg_temp.id('second');
set local role authenticated;
select throws_ok($$select pg_temp.correct(pg_temp.fix(59,'second',3,-3,0))$$,'QA009',null,'Not past the check-out');
select lives_ok($$select pg_temp.correct(pg_temp.fix(59,'second',3,-3,-1))$$,'Up to the check-out');

-- A forgotten session: the record and its session wait for the Owner together,
-- while the next shift and its sessions go on.
select pg_temp.sign_in(3);
reset role;
insert into host_attendance(business_id,host_id,work_date,shift_start,shift_end,location,check_in,status)
  values(pg_temp.k(11),pg_temp.id('dina'),pg_temp.at(-180)::date,pg_temp.at(-180)::time,pg_temp.at(-10)::time,'Rumah',pg_temp.wib(-170),'Sedang Bekerja');
select set_config('test.dina_in',(select id::text from host_attendance where host_id=pg_temp.id('dina')),true);
set local role authenticated;
select lives_ok($$select set_config('test.forgotten',pg_temp.live(pg_temp.go(60,'dina_in'))::text,true)$$,'Overtime still counts while the check-out is open');
reset role;
select pg_temp.age('dina_in',-170,'forgotten',-60);
set local role authenticated;
select lives_ok($$select set_config('test.next_in',pg_temp.punch(61,-10)::text,true)$$,'The next shift starts despite the running session');
select throws_ok($$select pg_temp.live(pg_temp.stop(62,'forgotten'))$$,'QA007',null,'The forgotten session is for the Owner');
select throws_ok($$select pg_temp.live(pg_temp.go(62,'dina_in'))$$,'QA007',null,'Nothing more starts on the old record');
select lives_ok($$select set_config('test.next',pg_temp.live(pg_temp.go(63,'next_in'))::text,true)$$,'The next shift has its own session');
reset role;
select pg_temp.age('next_in',-8,'next',-7);
set local role authenticated;
select pg_temp.sign_in(1);
select throws_ok($$select pg_temp.hours(64,'dina_in',1,-170,-10)$$,'QA008',null,'The session is completed first');
select throws_ok($$select pg_temp.correct(pg_temp.fix(65,'forgotten',1,-60,-7))$$,'QA009',null,'Not into the next shift');
select lives_ok($$select pg_temp.correct(pg_temp.fix(65,'forgotten',1,-60,-15))$$,'The Owner completes the session');
select throws_ok($$select pg_temp.hours(64,'dina_in',1,-170,-16)$$,'QA009',null,'The check-out covers the session');
select lives_ok($$select pg_temp.hours(64,'dina_in',1,-170,-15)$$,'Then the attendance');
select results_eq($$select count(*),count(*) filter(where ended_at is null) from live_sessions where host_id=pg_temp.id('dina')$$,
  $$values (2::bigint,1::bigint)$$,'The session of the next shift was never touched');

-- The same limit two hours after the shift, without any newer shift.
reset role;
update host_attendance set check_in=pg_temp.wib(-300),work_date=pg_temp.at(-300)::date,shift_start=pg_temp.at(-300)::time,shift_end=pg_temp.at(-119)::time
  where id=pg_temp.id('budi_in');
set local role authenticated;
select pg_temp.sign_in(6);
select lives_ok($$select set_config('test.budi_live',pg_temp.live(pg_temp.go(70,'budi_in'))::text,true)$$,'Within two hours after the shift');
reset role;
update host_attendance set shift_end=pg_temp.at(-120)::time where id=pg_temp.id('budi_in');
update live_sessions set started_at=pg_temp.wib(-130) where id=pg_temp.id('budi_live');
set local role authenticated;
select throws_ok($$select pg_temp.live(pg_temp.stop(71,'budi_live'))$$,'QA007',null,'Two hours after the shift it needs the Owner');
select pg_temp.sign_in(2);
select is(pg_temp.correct(pg_temp.fix(72,'budi_live',1,-130,-20),12),pg_temp.id('budi_live'),'Without a check-out the hours may reach up to now');

-- Access ends at once.
reset role;
update host_accounts set revoked_at=clock_timestamp() where user_id=pg_temp.k(3);
set local role authenticated;
select pg_temp.sign_in(3);
select throws_ok($$select pg_temp.live(pg_temp.stop(73,'next'))$$,'42501',null,'A revoked Host ends nothing');
select is_empty('select * from live_sessions','And reads nothing');
reset role;
select is((select count(*) from stock_movements where business_id in (pg_temp.k(11),pg_temp.k(12))),0::bigint,'Live sessions move no stock');
select * from finish();
rollback;
