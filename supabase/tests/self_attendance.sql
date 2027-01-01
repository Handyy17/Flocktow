-- Synthetic identities in a disposable database only. Never run on Cloud.
begin;
set local search_path = public, extensions;
do $$ begin
  if to_regprocedure('extensions.plan(integer)') is null then create extension if not exists pgtap with schema extensions; end if;
end $$;
select no_plan();
-- 1-2 Owners of A and B. 3 Dina, 4 Sinta, 5 Raka, 6 Budi (B). 7 screen of A,
-- 8 screen of B, 9 second screen of A. 11/12 businesses.
create function pg_temp.k(n int) returns uuid language sql as $$
  select ('75000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.sign_in(member int,session int default null) returns text language sql as $$
  select set_config('request.jwt.claims',jsonb_strip_nulls(jsonb_build_object('sub',pg_temp.k(member),'role','authenticated',
    'session_id',pg_temp.k(coalesce(session,40+member))))::text,true)
$$;
-- Shifts are placed around the current minute, so this file passes at any hour.
create function pg_temp.at(minutes int) returns timestamp language sql stable as $$
  select date_trunc('minute',now() at time zone 'Asia/Jakarta')+make_interval(mins=>minutes)
$$;
create function pg_temp.shift(from_min int,to_min int,location text default 'Studio') returns jsonb language sql stable as $$
  select jsonb_build_object('shiftStart',to_char(pg_temp.at(from_min),'HH24:MI'),'shiftEnd',to_char(pg_temp.at(to_min),'HH24:MI'),
    'days',array[1,2,3,4,5,6,7],'location',location)
$$;
create function pg_temp.host_cmd(n int,title text,variadic shifts jsonb[]) returns jsonb language sql as $$
  select jsonb_build_object('kind','createHost','request',pg_temp.k(n),'name',title,'platform','TikTok','active',true,'shifts',to_jsonb(shifts))
$$;
create function pg_temp.record_cmd(n int,host text,from_min int,state text) returns jsonb language sql stable as $$
  select jsonb_build_object('kind','record','request',pg_temp.k(n),'hostId',current_setting('test.'||host),'hostVersion',1,
    'shiftStart',to_char(pg_temp.at(from_min),'HH24:MI'),'date',to_char(pg_temp.at(from_min),'YYYY-MM-DD'),
    'status',state,'checkIn',null,'checkOut',null)
$$;
-- The punch the Host page sends for a shift that starts `from_min` from now.
create function pg_temp.check_in(n int,from_min int,code text default null) returns jsonb language sql stable as $$
  select jsonb_build_object('kind','checkIn','request',pg_temp.k(n),'date',to_char(pg_temp.at(from_min),'YYYY-MM-DD'),
    'shiftStart',to_char(pg_temp.at(from_min),'HH24:MI'),'code',code)
$$;
create function pg_temp.check_out(n int,entry text,code text default null) returns jsonb language sql stable as $$
  select jsonb_build_object('kind','checkOut','request',pg_temp.k(n),'id',current_setting('test.'||entry),'code',code)
$$;
create function pg_temp.punch(command jsonb) returns uuid language sql as $$select flocktow_host_punch(command)$$;
-- Codes of any age, as a screen showed them. Only the owner of the schema can
-- read keys, which is exactly what a security definer helper does here. The
-- statement clock is the one the punch in the same statement compares with.
create function pg_temp.code(screen int,steps_ago int default 0) returns text language sql security definer as $$
  select flocktow_private.studio_code(s.id,s.qr_key,floor(extract(epoch from statement_timestamp())/30)::integer-steps_ago)
    from public.studio_screens s where s.id=pg_temp.k(screen)
$$;
create function pg_temp.screen_cmd(screen int,title text,member int) returns jsonb language sql as $$
  select jsonb_build_object('kind','createScreen','screenId',pg_temp.k(screen),'name',title,'userId',pg_temp.k(member))
$$;
-- Clears the attendance of a Host between scenarios, keeping one record if named.
create function pg_temp.forget(host text,keep text default null) returns void language sql as $$
  delete from public.host_attendance_changes c where c.host_id=host::uuid and c.attendance_id is not null
    and c.attendance_id::text is distinct from keep;
  delete from public.host_attendance a where a.host_id=host::uuid and a.id::text is distinct from keep;
$$;

insert into auth.users(id,email,role,email_confirmed_at,encrypted_password,raw_app_meta_data)
  select pg_temp.k(n),'absen-'||n||'@example.invalid','authenticated',now(),'hash-'||n,'{"provider":"email"}' from generate_series(1,10) n;
insert into auth.sessions(id,user_id) select pg_temp.k(40+n),pg_temp.k(n) from generate_series(1,10) n;
insert into businesses(id,name,owner_id) values (pg_temp.k(11),'Studio A',pg_temp.k(1)),(pg_temp.k(12),'Studio B',pg_temp.k(2));

select ok(not has_table_privilege(r,'public.studio_screens','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),r||' cannot touch studio_screens')
  from unnest(array['anon','authenticated']) r;
select ok(not exists(select from pg_roles where rolname='service_role' and has_table_privilege(oid,'public.studio_screens'::regclass,'SELECT,INSERT,UPDATE,DELETE')),
  'The secret key cannot read QR keys');
select ok((select relrowsecurity from pg_class where oid='public.studio_screens'::regclass),'studio_screens has RLS');
select ok(not has_function_privilege('anon',f,'EXECUTE'),'Anon cannot execute '||f) from unnest(array[
  'public.flocktow_host_punch(jsonb)','public.flocktow_studio_display()','public.flocktow_studio_screens(uuid)',
  'public.flocktow_save_studio_screen(uuid,jsonb)']) f;
select ok(not has_function_privilege('authenticated',f,'EXECUTE'),'Signing stays internal: '||f) from unnest(array[
  'flocktow_private.studio_code(uuid,bytea,integer)','flocktow_private.studio_code_screen(uuid,text,timestamptz)',
  'flocktow_private.screen_account()']) f;
select ok(not exists(select from pg_roles r where r.rolname='service_role' and has_function_privilege(r.oid,f::regprocedure,'EXECUTE')),
  'The secret key cannot execute '||f) from unnest(array['public.flocktow_host_punch(jsonb)','public.flocktow_studio_display()',
  'public.flocktow_studio_screens(uuid)','public.flocktow_save_studio_screen(uuid,jsonb)']) f;

-- Sinta: an ended shift, the running studio shift and one that has not opened.
-- Raka: a running shift from home. Budi belongs to B.
set local role authenticated;
select pg_temp.sign_in(1);
select set_config('test.sinta',flocktow_save_attendance(pg_temp.k(11),pg_temp.host_cmd(21,'Sinta',
  pg_temp.shift(-300,-180),pg_temp.shift(-10,110),pg_temp.shift(180,240)))::text,true);
select set_config('test.raka',flocktow_save_attendance(pg_temp.k(11),pg_temp.host_cmd(22,'Raka',
  pg_temp.shift(-20,100,'Rumah'),pg_temp.shift(100,160,'Rumah')))::text,true);
select set_config('test.dina',flocktow_save_attendance(pg_temp.k(11),pg_temp.host_cmd(27,'Dina',
  pg_temp.shift(-40,20,'Rumah'),pg_temp.shift(20,80,'Rumah')))::text,true);
select pg_temp.sign_in(2);
select set_config('test.budi',flocktow_save_attendance(pg_temp.k(12),pg_temp.host_cmd(23,'Budi',pg_temp.shift(-10,110)))::text,true);
reset role;
update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('flocktow_business',pg_temp.k(11),'flocktow_host',current_setting('test.sinta')) where id=pg_temp.k(4);
update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('flocktow_business',pg_temp.k(11),'flocktow_host',current_setting('test.raka')) where id=pg_temp.k(5);
update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('flocktow_business',pg_temp.k(12),'flocktow_host',current_setting('test.budi')) where id=pg_temp.k(6);
update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('flocktow_business',pg_temp.k(11),'flocktow_host',current_setting('test.dina')) where id=pg_temp.k(3);
update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('flocktow_business',pg_temp.k(11),'flocktow_screen',pg_temp.k(71)) where id in (pg_temp.k(1),pg_temp.k(7),pg_temp.k(10));
update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('flocktow_business',pg_temp.k(12),'flocktow_screen',pg_temp.k(72)) where id=pg_temp.k(8);
update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('flocktow_business',pg_temp.k(11),'flocktow_screen',pg_temp.k(73)) where id=pg_temp.k(9);
set local role authenticated;
select pg_temp.sign_in(1);
select flocktow_save_host_account(pg_temp.k(11),jsonb_build_object('kind','createAccount','request',pg_temp.k(24),'hostId',current_setting('test.sinta'),'userId',pg_temp.k(4)));
select flocktow_save_host_account(pg_temp.k(11),jsonb_build_object('kind','createAccount','request',pg_temp.k(25),'hostId',current_setting('test.raka'),'userId',pg_temp.k(5)));
select flocktow_save_host_account(pg_temp.k(11),jsonb_build_object('kind','createAccount','request',pg_temp.k(28),'hostId',current_setting('test.dina'),'userId',pg_temp.k(3)));
select pg_temp.sign_in(2);
select flocktow_save_host_account(pg_temp.k(12),jsonb_build_object('kind','createAccount','request',pg_temp.k(26),'hostId',current_setting('test.budi'),'userId',pg_temp.k(6)));
reset role;
-- Every Host has replaced the temporary password.
update auth.users set encrypted_password='pribadi-'||right(id::text,2) where id in (pg_temp.k(3),pg_temp.k(4),pg_temp.k(5),pg_temp.k(6));

-- Screens: only an Owner makes them, only from a login made for that screen.
set local role authenticated;
select pg_temp.sign_in(4);
select throws_ok($$select flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(71,'Studio',7))$$,'42501',null,'A Host cannot create a screen');
select pg_temp.sign_in(2);
select throws_ok($$select flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(71,'Studio',7))$$,'42501',null,'The Owner of B cannot create a screen in A');
select pg_temp.sign_in(1);
select throws_ok($$select flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(71,'Studio',1))$$,'42501',null,'An Owner login does not become a screen');
select throws_ok($$select flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(71,'Studio',4))$$,'42501',null,'A Host login does not become a screen');
select throws_ok($$select flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(71,'Studio',9))$$,'42501',null,'A login made for another screen is refused');
select throws_ok($$select flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(72,'Studio',8))$$,'42501',null,'A login made for another business is refused');
select throws_ok(format('select flocktow_save_studio_screen(pg_temp.k(11),%s)',command),'22023',null,label) from (values
  ('null','Missing command'),('pg_temp.screen_cmd(71,''Studio'',7)||''{"kind":"reset"}''','Unknown action'),
  ('pg_temp.screen_cmd(71,''Studio'',7)-''userId''','Missing account'),('pg_temp.screen_cmd(71,''Studio'',7)||''{"email":"x"}''','Extra field'),
  ('pg_temp.screen_cmd(71,''  '',7)','Blank name')) v(command,label);
select lives_ok($$select flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(71,' Lantai 1 ',7))$$,'Owner creates a screen');
select is(flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(71,'Lantai 1',7)),pg_temp.k(71),'Retry returns the screen');
select throws_ok($$select flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(71,'Lantai 2',7))$$,'23505',null,'A screen ID is not reused');
select throws_ok($$select flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(73,'LANTAI 1',9))$$,'23505',null,'Active names are unique');
select lives_ok($$select flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(73,'Lantai 2',9))$$,'A second screen');
select results_eq($$select screen_id,name,user_id,email from flocktow_studio_screens(pg_temp.k(11))$$,
  $$values (pg_temp.k(71),'Lantai 1',pg_temp.k(7),'absen-7@example.invalid'),(pg_temp.k(73),'Lantai 2',pg_temp.k(9),'absen-9@example.invalid')$$,
  'Owner sees the screens of this business');
select results_eq($$select host_id from flocktow_host_accounts(pg_temp.k(11)) order by host_id$$,
  $$select h::uuid from unnest(array[current_setting('test.sinta'),current_setting('test.raka'),current_setting('test.dina')]) h order by 1$$,
  'Screens are not Host accounts');
select results_eq($$select user_id,revoked from flocktow_host_leftover(pg_temp.k(11),'absen-10@example.invalid')$$,
  $$values (pg_temp.k(10),false)$$,'An unlinked screen login can be reclaimed');
select is_empty($$select * from flocktow_host_leftover(pg_temp.k(11),'absen-7@example.invalid')$$,'A linked screen login is not a leftover');
select pg_temp.sign_in(2);
select throws_ok('select * from flocktow_studio_screens(pg_temp.k(11))','42501',null,'Owner of B cannot list the screens of A');
select throws_ok($$select flocktow_save_studio_screen(pg_temp.k(12),jsonb_build_object('kind','revokeScreen','screenId',pg_temp.k(71)))$$,
  '42501',null,'Owner of B cannot revoke a screen of A');
select lives_ok($$select flocktow_save_studio_screen(pg_temp.k(12),pg_temp.screen_cmd(72,'Studio B',8))$$,'B creates its own screen');
reset role;
select throws_ok($$select flocktow_private.set_owner_access(pg_temp.k(1),pg_temp.k(7),'tambah')$$,'22023',null,'A screen never becomes an Owner');
select throws_ok($$select flocktow_private.set_owner_access(pg_temp.k(1),pg_temp.k(10),'tambah')$$,'22023',null,'Nor does an unlinked screen login');
select is((select count(distinct qr_key) from studio_screens),3::bigint,'Every screen has its own key');

-- The screen shows codes and nothing else; no other account can ask for one.
set local role authenticated;
select pg_temp.sign_in(7);
select results_eq($$select screen_name,business_name,length(code),code~'^[A-Za-z0-9_-]{48}$' from flocktow_studio_display()$$,
  $$values ('Lantai 1','Studio A',48,true)$$,'The screen receives a code');
select is((select code from flocktow_studio_display()),pg_temp.code(71),'It is the code of this half minute');
select is_empty('select * from hosts','A screen reads no hosts');
select is_empty('select * from host_attendance','A screen reads no attendance');
select is_empty('select * from businesses','A screen reads no business');
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,-10))','42501',null,'A screen cannot check in');
select throws_ok('select * from flocktow_studio_screens(pg_temp.k(11))','42501',null,'A screen cannot manage screens');
select pg_temp.sign_in(7,99);
select throws_ok('select * from flocktow_studio_display()','42501',null,'A signed-out screen shows nothing');
select throws_ok(format('select pg_temp.sign_in(%s); select * from flocktow_studio_display()',n),'42501',null,'No code for account '||n)
  from unnest(array[1,4]) n;

-- Check-in from the studio needs a fresh code of this business.
select pg_temp.sign_in(1);
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,-10,pg_temp.code(71)))','42501',null,'An Owner cannot check in');
select pg_temp.sign_in(4,99);
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,-10,pg_temp.code(71)))','42501',null,'A signed-out Host cannot check in');
select pg_temp.sign_in(4);
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,-10))','QA002',null,'A studio shift needs the QR');
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,-10,pg_temp.code(71,3)))','QA001',null,'A code of 90 seconds ago has expired');
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,-10,pg_temp.code(71,-1)))','QA001',null,'A code of the future is refused');
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,-10,pg_temp.code(72)))','QA001',null,'A screen of B does not open A');
select throws_ok($$select pg_temp.punch(pg_temp.check_in(30,-10,overlay(pg_temp.code(71) placing
  case when substr(pg_temp.code(71),40,1)='A' then 'B' else 'A' end from 40)))$$,'QA001',null,'A changed signature is refused');
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,-10,repeat(''A'',48)))','QA001',null,'An invented code is refused');
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,-10,''apa saja''))','QA001',null,'Any other text is refused');
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,180,pg_temp.code(71)))','QA003',null,'Too early for the later shift');
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,-300,pg_temp.code(71)))','QA003',null,'The ended shift is closed');
select throws_ok('select pg_temp.punch(pg_temp.check_in(30,-9,pg_temp.code(71)))','22023',null,'Only a scheduled start time');
select throws_ok(format('select pg_temp.punch(%s)',command),'22023',null,label) from (values
  ('null','Missing command'),('pg_temp.check_in(30,-10)-''code''','Missing code field'),
  ('pg_temp.check_in(30,-10)||''{"kind":"correct"}''','Unknown action'),
  ('pg_temp.check_in(30,-10)||''{"hostId":"x"}''','The browser cannot choose the Host'),
  ('pg_temp.check_in(30,-10)||''{"checkIn":"2026-01-01T09:00:00+07:00"}''','The browser cannot choose the time'),
  ('pg_temp.check_in(30,-10)||''{"date":"kemarin"}''','Bad date'),('pg_temp.check_in(30,-10)||''{"shiftStart":7}''','Numeric start')) v(command,label);
select is((select count(*) from host_attendance),0::bigint,'No refused punch wrote anything');
select lives_ok($$select set_config('test.sinta_in',pg_temp.punch(set_config('test.command',
  pg_temp.check_in(31,-10,pg_temp.code(71,2))::text,true)::jsonb)::text,true)$$,'Check-in with a code 60 to 90 seconds old');
select results_eq($$select host_id,status,location,check_out,version,check_in=date_trunc('minute',check_in),
    check_in between statement_timestamp()-interval '2 minutes' and statement_timestamp() from host_attendance$$,
  $$values (current_setting('test.sinta')::uuid,'Sedang Bekerja','Studio',null::timestamptz,1,true,true)$$,'The database records time, shift and place');
select is(pg_temp.punch(current_setting('test.command')::jsonb),current_setting('test.sinta_in')::uuid,'A lost answer can be sent again');
select throws_ok($$select pg_temp.punch(current_setting('test.command')::jsonb||'{"code":null}')$$,'23505',null,'A request ID keeps its command');
select throws_ok('select pg_temp.punch(pg_temp.check_in(32,-10,pg_temp.code(71)))','QA004',null,'One record per shift');
select is((select count(*) from host_attendance),1::bigint,'Still one record');
select pg_temp.sign_in(5);
select throws_ok($$select pg_temp.punch(current_setting('test.command')::jsonb)$$,'23505',null,'A receipt belongs to its Host');
select throws_ok($$select pg_temp.punch(pg_temp.check_out(33,'sinta_in',pg_temp.code(71)))$$,'42501',null,'Raka cannot check out Sinta');

-- From home the button is enough. The Owner's "Belum Hadir" is filled in.
select pg_temp.sign_in(1);
select set_config('test.waiting',flocktow_save_attendance(pg_temp.k(11),pg_temp.record_cmd(38,'raka',-20,'Belum Hadir'))::text,true);
select pg_temp.sign_in(5);
select lives_ok($$select set_config('test.raka_in',pg_temp.punch(pg_temp.check_in(34,-20))::text,true)$$,'Check-in from home without a code');
select is(current_setting('test.raka_in'),current_setting('test.waiting'),'The record already noted is used');
select results_eq($$select location,status,version from host_attendance where id=current_setting('test.raka_in')::uuid$$,
  $$values ('Rumah','Sedang Bekerja',2)$$,'Location from the shift, one new version');
select pg_temp.sign_in(1);
select is((select before_data->>'status' from host_attendance_changes where action='checkIn' and attendance_id=current_setting('test.raka_in')::uuid),
  'Belum Hadir','The audit keeps what the Owner had noted');
reset role;
update host_attendance set check_in=date_trunc('minute',statement_timestamp())+interval '1 minute' where id=current_setting('test.raka_in')::uuid;
set local role authenticated;
select pg_temp.sign_in(5);
select throws_ok($$select pg_temp.punch(pg_temp.check_out(35,'raka_in'))$$,'QA006',null,'Not checked out within the same minute');
reset role;
update host_attendance set check_in=pg_temp.at(-15) at time zone 'Asia/Jakarta' where id=current_setting('test.raka_in')::uuid;
set local role authenticated;
-- Age Sinta's check-in too, so a check-out can follow within this file.
select pg_temp.sign_in(4);
reset role;
update host_attendance set check_in=check_in-interval '5 minutes' where id=current_setting('test.sinta_in')::uuid;
set local role authenticated;
select throws_ok($$select pg_temp.punch(pg_temp.check_out(36,'sinta_in'))$$,'QA002',null,'Check-out from the studio needs the QR');
select throws_ok($$select pg_temp.punch(pg_temp.check_out(36,'sinta_in',pg_temp.code(71,3)))$$,'QA001',null,'Expired code at check-out');
select lives_ok($$select pg_temp.punch(pg_temp.check_out(36,'sinta_in',pg_temp.code(73)))$$,'Any screen of the business works');
select results_eq($$select status,version,check_out=date_trunc('minute',check_out),check_out>check_in from host_attendance
  where id=current_setting('test.sinta_in')::uuid$$,$$values ('Selesai',2,true,true)$$,'Checked out by the database clock');
select throws_ok($$select pg_temp.punch(pg_temp.check_out(37,'sinta_in',pg_temp.code(71)))$$,'QA004',null,'Checked out only once');
select pg_temp.sign_in(1);
select results_eq($$select action,actor,attendance_id is not null,before_data is null from host_attendance_changes
    where action in ('checkIn','checkOut') and host_id=current_setting('test.sinta')::uuid order by created_at$$,
  $$values ('checkIn',pg_temp.k(4),true,true),('checkOut',pg_temp.k(4),true,false)$$,'The audit names the Host');
select is((select count(*) from host_attendance_changes where action='checkIn' and command->>'code' is not null),1::bigint,'Codes are kept only as used');

-- Izin noted by the Owner is not overwritten.
select pg_temp.sign_in(2);
select flocktow_save_attendance(pg_temp.k(12),pg_temp.record_cmd(49,'budi',-10,'Izin'));
select pg_temp.sign_in(6);
select throws_ok('select pg_temp.punch(pg_temp.check_in(50,-10,pg_temp.code(72)))','QA004',null,'No check-in over Izin');

-- Adjacent shifts: check out before the next one, which opens 30 minutes early.
select pg_temp.sign_in(3);
select lives_ok($$select set_config('test.dina_in',pg_temp.punch(pg_temp.check_in(51,-40))::text,true)$$,'First of two adjacent shifts');
select throws_ok('select pg_temp.punch(pg_temp.check_in(52,20))','QA005',null,'Check out before the next shift');
select pg_temp.sign_in(5);
select throws_ok('select pg_temp.punch(pg_temp.check_in(39,100))','QA003',null,'The later shift is still closed');
reset role;
update host_attendance set check_in=check_in-interval '10 minutes' where id=current_setting('test.dina_in')::uuid;
set local role authenticated;
select pg_temp.sign_in(3);
select lives_ok($$select pg_temp.punch(pg_temp.check_out(53,'dina_in'))$$,'Check out early');
select lives_ok('select pg_temp.punch(pg_temp.check_in(52,20))','The next shift, 20 minutes early');

-- An ended shift without check-out does not block the next one. After two hours,
-- or once a newer shift has started, only the Owner can close it.
select pg_temp.sign_in(5);
select lives_ok($$select pg_temp.punch(pg_temp.check_out(40,'raka_in'))$$,'Raka finishes from home');
reset role;
create temporary table forgotten(id uuid,label text);
grant select on forgotten to authenticated;
insert into host_attendance(business_id,host_id,work_date,shift_start,shift_end,location,check_in,status)
  select pg_temp.k(11),current_setting('test.sinta')::uuid,(pg_temp.at(f)::date),pg_temp.at(f)::time,pg_temp.at(t)::time,'Studio',
    pg_temp.at(f) at time zone 'Asia/Jakarta','Sedang Bekerja'
  from (values (-1500,-1380)) v(f,t);
select set_config('test.yesterday',(select id::text from host_attendance where host_id=current_setting('test.sinta')::uuid and status='Sedang Bekerja'),true);
set local role authenticated;
select pg_temp.sign_in(4);
select throws_ok($$select pg_temp.punch(pg_temp.check_out(41,'yesterday',pg_temp.code(71)))$$,'QA007',null,'Yesterday needs the Owner');
reset role;
select pg_temp.forget(current_setting('test.sinta'),current_setting('test.yesterday'));
update host_attendance set check_in=(pg_temp.at(-200) at time zone 'Asia/Jakarta'),work_date=pg_temp.at(-200)::date,
  shift_start=pg_temp.at(-200)::time,shift_end=pg_temp.at(-121)::time where id=current_setting('test.yesterday')::uuid;
set local role authenticated;
select throws_ok($$select pg_temp.punch(pg_temp.check_out(41,'yesterday',pg_temp.code(71)))$$,'QA007',null,'Two hours after the shift needs the Owner');
reset role;
update host_attendance set shift_end=pg_temp.at(-110)::time where id=current_setting('test.yesterday')::uuid;
set local role authenticated;
select lives_ok($$select pg_temp.punch(pg_temp.check_out(41,'yesterday',pg_temp.code(71)))$$,'Within two hours a late check-out still counts');
reset role;
update host_attendance set check_out=null,status='Sedang Bekerja',shift_end=pg_temp.at(-60)::time where id=current_setting('test.yesterday')::uuid;
set local role authenticated;
select lives_ok($$select set_config('test.next',pg_temp.punch(pg_temp.check_in(42,-10,pg_temp.code(71)))::text,true)$$,
  'The next shift starts despite the forgotten one');
select throws_ok($$select pg_temp.punch(pg_temp.check_out(43,'yesterday',pg_temp.code(71)))$$,'QA007',null,
  'Once the next shift started, the forgotten one is for the Owner');

-- Hours already recorded under another start time, as after a schedule edit.
reset role;
select pg_temp.forget(current_setting('test.sinta'));
insert into host_attendance(business_id,host_id,work_date,shift_start,shift_end,location,status)
  values(pg_temp.k(11),current_setting('test.sinta')::uuid,pg_temp.at(-10)::date,
    case when pg_temp.at(-9)::date=pg_temp.at(-10)::date then pg_temp.at(-9) else pg_temp.at(-10) end::time,
    pg_temp.at(20)::time,'Studio','Izin');
set local role authenticated;
select throws_ok($$select pg_temp.punch(pg_temp.check_in(44,-10,pg_temp.code(71)))$$,'QA004',null,'Hours that are already recorded');

-- Access ends at once.
select pg_temp.sign_in(1);
select lives_ok($$select flocktow_save_host_account(pg_temp.k(11),jsonb_build_object('kind','revokeAccount','request',pg_temp.k(45),
  'hostId',current_setting('test.raka'),'userId',pg_temp.k(5),'revision',pg_temp.k(25)))$$,'Revoke Raka');
select is(flocktow_save_studio_screen(pg_temp.k(11),jsonb_build_object('kind','revokeScreen','screenId',pg_temp.k(71))),pg_temp.k(71),'Revoke the screen');
select is(flocktow_save_studio_screen(pg_temp.k(11),jsonb_build_object('kind','revokeScreen','screenId',pg_temp.k(71))),pg_temp.k(71),'Revoke again');
select results_eq('select screen_id from flocktow_studio_screens(pg_temp.k(11))','values (pg_temp.k(73))','One screen left');
select pg_temp.sign_in(5);
select throws_ok('select pg_temp.punch(pg_temp.check_in(46,-20))','42501',null,'A revoked Host cannot check in');
select pg_temp.sign_in(7);
select throws_ok('select * from flocktow_studio_display()','42501',null,'A revoked screen shows nothing');
select pg_temp.sign_in(4);
reset role;
select pg_temp.forget(current_setting('test.sinta'));
set local role authenticated;
select throws_ok($$select pg_temp.punch(pg_temp.check_in(47,-10,pg_temp.code(71)))$$,'QA001',null,'Codes of a revoked screen stop working');
select lives_ok($$select pg_temp.punch(pg_temp.check_in(48,-10,pg_temp.code(73)))$$,'The other screen still works');
select pg_temp.sign_in(1);
select throws_ok($$select flocktow_save_studio_screen(pg_temp.k(11),pg_temp.screen_cmd(71,'Lantai 1',7))$$,'23505',null,'A revoked screen is not reopened');
-- The Owner may record a check-in up to 30 minutes before a shift after midnight.
select set_config('test.malam',flocktow_save_attendance(pg_temp.k(11),pg_temp.host_cmd(54,'Malam',
  jsonb_build_object('shiftStart','00:10','shiftEnd','02:00','days',array[1],'location','Studio')))::text,true);
create temporary table early as select pg_temp.record_cmd(55,'malam',0,'Selesai')||jsonb_build_object('date','2026-03-02','shiftStart','00:10',
  'checkIn','2026-03-01T23:39:00+07:00','checkOut','2026-03-02T01:00:00+07:00') as command;
select throws_ok('select flocktow_save_attendance(pg_temp.k(11),command) from early','22023',null,'More than 30 minutes early');
select lives_ok($$select flocktow_save_attendance(pg_temp.k(11),command||'{"checkIn":"2026-03-01T23:40:00+07:00"}') from early$$,
  'Just before midnight for a 00:10 shift');
reset role;
select is((select count(*) from stock_movements where business_id in (pg_temp.k(11),pg_temp.k(12))),0::bigint,'Attendance moves no stock');
select * from finish();
rollback;
