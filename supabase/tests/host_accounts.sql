-- Synthetic identities in a disposable database only. Never run on Cloud.
begin;
set local search_path = public, extensions;
do $$ begin
  if to_regprocedure('extensions.plan(integer)') is null then create extension if not exists pgtap with schema extensions; end if;
end $$;
select no_plan();
-- 1-3 Owners of A, B and a second Owner of A. 4-9 Host logins. 11/12 businesses.
create function pg_temp.k(n int) returns uuid language sql as $$
  select ('74000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$$;
-- The claims of an Auth access token, including its session.
create function pg_temp.sign_in(member int,session int default null) returns text language sql as $$
  select set_config('request.jwt.claims',jsonb_strip_nulls(jsonb_build_object('sub',pg_temp.k(member),'role','authenticated',
    'session_id',pg_temp.k(session)))::text,true)
$$;
create function pg_temp.host_cmd(n int,title text,hours text) returns jsonb language sql as $$
  select jsonb_build_object('kind','createHost','request',pg_temp.k(n),'name',title,'platform','TikTok','active',true,
    'shifts',jsonb_build_array(jsonb_build_object('shiftStart',hours||':00','shiftEnd',hours||':30','days',array[1,2,3,4,5,6,7],'location','Studio')))
$$;
-- Capture the account revision as it was when the dialog was opened.
create function pg_temp.account_cmd(n int,op text,host text,member int) returns jsonb language sql security definer as $$
  select jsonb_build_object('kind',op,'request',pg_temp.k(n),'hostId',current_setting('test.'||host),'userId',pg_temp.k(member))
    || case when op='createAccount' then '{}'::jsonb else jsonb_build_object('revision',coalesce(
      (select revision from public.host_accounts where user_id=pg_temp.k(member)),pg_temp.k(0))) end
$$;
create function pg_temp.manage(n int,op text,host text,member int) returns uuid language sql as $$
  select flocktow_save_host_account(pg_temp.k(11),pg_temp.account_cmd(n,op,host,member))
$$;
create function pg_temp.visible() returns text language sql as $$
  select concat_ws('/',(select count(*) from hosts),(select count(*) from host_shifts),(select count(*) from host_attendance))
$$;

insert into auth.users(id,email,role,email_confirmed_at,encrypted_password,raw_app_meta_data)
  select pg_temp.k(n),'akun-'||n||'@example.invalid','authenticated',now(),'hash-'||n,'{"provider":"email"}' from generate_series(1,9) n;
insert into auth.sessions(id,user_id) select pg_temp.k(40+n),pg_temp.k(n) from generate_series(1,9) n;
insert into businesses(id,name,owner_id) values (pg_temp.k(11),'A',pg_temp.k(1)),(pg_temp.k(12),'B',pg_temp.k(2));
insert into import_settings(business_id) values(pg_temp.k(11)),(pg_temp.k(12));
insert into marketplace_stores(business_id,platform,name) values(pg_temp.k(11),'Shopee','Uji');
select flocktow_private.set_owner_access(pg_temp.k(1),pg_temp.k(3),'tambah');

select ok(not has_table_privilege(r,'public.host_accounts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),r||' cannot touch host_accounts')
  from unnest(array['anon','authenticated']) r;
select ok(not exists(select from pg_roles where rolname='service_role' and has_table_privilege(oid,'public.host_accounts'::regclass,'SELECT,INSERT,UPDATE,DELETE')),
  'The secret key cannot touch host_accounts');
select ok(not has_function_privilege('anon',f,'EXECUTE'),'Anon cannot execute '||f) from unnest(array[
  'public.flocktow_host_profile()','public.flocktow_host_accounts(uuid)','public.flocktow_host_leftover(uuid,text)',
  'public.flocktow_save_host_account(uuid,jsonb)','flocktow_private.host_account()','flocktow_private.password_mark(text)']) f;
select ok(not exists(select from pg_roles r where r.rolname='service_role' and has_function_privilege(r.oid,f::regprocedure,'EXECUTE')),
  'The secret key cannot execute '||f) from unnest(array['public.flocktow_host_accounts(uuid)','public.flocktow_host_leftover(uuid,text)',
  'public.flocktow_save_host_account(uuid,jsonb)','public.flocktow_host_profile()']) f;
select ok(not has_function_privilege('authenticated','flocktow_private.password_mark(text)','EXECUTE'),'Password marks stay internal');
select ok(not has_schema_privilege('authenticated','flocktow_private','USAGE'),'Private schema stays closed');

-- Two hosts of A, one of B, each with a schedule and one attendance record.
set local role authenticated;
select pg_temp.sign_in(1,41);
select set_config('test.sinta',flocktow_save_attendance(pg_temp.k(11),pg_temp.host_cmd(21,'Sinta','08'))::text,true);
select set_config('test.raka',flocktow_save_attendance(pg_temp.k(11),pg_temp.host_cmd(22,'Raka','10'))::text,true);
select flocktow_save_attendance(pg_temp.k(11),jsonb_build_object('kind','record','request',pg_temp.k(50+n),'hostId',current_setting('test.'||h),
  'hostVersion',1,'shiftStart',s,'date','2026-01-05','status','Izin','checkIn',null,'checkOut',null))
  from (values (1,'sinta','08:00'),(2,'raka','10:00')) v(n,h,s);
select set_config('test.product',flocktow_create_product(pg_temp.k(11),'Produk-A','A',p_initial_stock=>5,p_cost_price=>10)::text,true);
select lives_ok($$select flocktow_save_asset(pg_temp.k(11),jsonb_build_object('kind','create','request',pg_temp.k(23),'asset',
  '{"date":"2026-01-01","name":"Kamera","category":"Peralatan Live","location":"Studio","cost":100,"life":1,"residual":0,"status":"Aktif"}'::jsonb))$$,'Asset of A');
select lives_ok($$select flocktow_save_expense(pg_temp.k(11),jsonb_build_object('kind','create','request',pg_temp.k(24),'expense',
  '{"date":"2026-01-01","description":"Kemasan","category":"Packing","amount":100,"method":"Tunai","status":"Lunas"}'::jsonb))$$,'Expense of A');
-- Otherwise the empty reads of a Host below would prove nothing.
select isnt_empty(format('select * from public.%I',t),'Owner does read '||t) from unnest(array['businesses','products','stock_movements','import_settings',
  'marketplace_stores','operating_expenses','operating_expense_changes','operating_expense_entries','assets','asset_changes','host_attendance_changes']) t;
select pg_temp.sign_in(2,42);
select set_config('test.budi',flocktow_save_attendance(pg_temp.k(12),pg_temp.host_cmd(25,'Budi','12'))::text,true);

-- Linking requires the marks that only the secret key can write.
select pg_temp.sign_in(1,41);
select throws_ok($$select pg_temp.manage(60,'createAccount','sinta',4)$$,'42501',null,'An ordinary Auth account is not linked');
select throws_ok($$select pg_temp.manage(60,'createAccount','sinta',2)$$,'42501',null,'The Owner of B is not linked, so their password cannot be reset');
select throws_ok($$select pg_temp.manage(60,'createAccount','sinta',1)$$,'42501',null,'An Owner does not become their own host');
select throws_ok($$select pg_temp.manage(60,'createAccount','sinta',99)$$,'42501',null,'Unknown account');
reset role;
update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('flocktow_business',pg_temp.k(11),'flocktow_host',current_setting('test.sinta'))
  where id in (pg_temp.k(1),pg_temp.k(3),pg_temp.k(4),pg_temp.k(8));
update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('flocktow_business',pg_temp.k(11),'flocktow_host',current_setting('test.raka'))
  where id in (pg_temp.k(5),pg_temp.k(9));
update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('flocktow_business',pg_temp.k(12),'flocktow_host',current_setting('test.budi'))
  where id=pg_temp.k(6);
set local role authenticated;
select throws_ok($$select pg_temp.manage(60,'createAccount','sinta',5)$$,'42501',null,'Made for another host');
select throws_ok($$select pg_temp.manage(60,'createAccount','sinta',6)$$,'42501',null,'Made for another business');
select throws_ok($$select pg_temp.manage(60,'createAccount','budi',6)$$,'42501',null,'A host of another business');
select throws_ok(format($$select pg_temp.manage(60,'createAccount','sinta',%s)$$,n),'42501',null,'Marks do not turn an Owner into a host: '||n) from unnest(array[1,3]) n;
select throws_ok(format($$select flocktow_save_host_account(pg_temp.k(11),%s)$$,command),'22023',null,label) from (values
  ('null','Missing command'),('''[]''','Command is not an object'),('pg_temp.account_cmd(60,''deleteAccount'',''sinta'',4)','Unknown action'),
  ('pg_temp.account_cmd(60,''createAccount'',''sinta'',4)-''hostId''','Missing host'),
  ('pg_temp.account_cmd(60,''createAccount'',''sinta'',4)||''{"email":"x"}''','Extra field'),
  ('pg_temp.account_cmd(60,''createAccount'',''sinta'',4)||''{"userId":4}''','Numeric account')) v(command,label);
reset role;
-- Every state in which Supabase Auth would not let this account sign in.
create temporary table unusable(change text,label text);
insert into unusable values ('email_confirmed_at=null','unconfirmed'),('encrypted_password=null','without a password'),('encrypted_password=''''','with an empty password'),
  ('deleted_at=now()','deleted'),('banned_until=now()+interval ''1 day''','banned'),('is_anonymous=true','anonymous'),('role=''admin''','with another role');
create function pg_temp.link_with(change text) returns void language plpgsql as $$
begin
  execute 'update auth.users set '||change||' where id=pg_temp.k(4)';
  set local role authenticated;
  perform pg_temp.manage(60,'createAccount','sinta',4);
end $$;
select throws_ok(format('select pg_temp.link_with(%L)',change),'42501',null,'Not linked when '||label) from unusable;
select is_empty('select * from host_accounts','No rejected link is stored');

set local role authenticated;
select is(pg_temp.manage(61,'createAccount','sinta',4),pg_temp.k(4),'Owner links the new login');
select is(pg_temp.manage(61,'createAccount','sinta',4),pg_temp.k(4),'Retry is idempotent');
select throws_ok($$select pg_temp.manage(61,'createAccount','raka',5)$$,'23505',null,'Reused request with other data');
select throws_ok($$select pg_temp.manage(62,'createAccount','sinta',8)$$,'23505',null,'One active account per host');
select pg_temp.sign_in(3,43);
select is(pg_temp.manage(63,'createAccount','raka',5),pg_temp.k(5),'An additional Owner manages the same hosts');
select throws_ok($$select pg_temp.manage(61,'createAccount','sinta',4)$$,'23505',null,'A retry belongs to its own actor');
select results_eq($$select host_id,user_id,email,must_change_password from flocktow_host_accounts(pg_temp.k(11))$$,
  $$values (current_setting('test.sinta')::uuid,pg_temp.k(4),'akun-4@example.invalid',true),(current_setting('test.raka')::uuid,pg_temp.k(5),'akun-5@example.invalid',true)$$,
  'Owner sees the accounts of this business');
select results_eq($$select action,actor,host_id from host_attendance_changes where action='createAccount' order by created_at$$,
  $$values ('createAccount',pg_temp.k(1),current_setting('test.sinta')::uuid),('createAccount',pg_temp.k(3),current_setting('test.raka')::uuid)$$,'Audit keeps the actual actor');
select ok(not exists(select from host_attendance_changes where action='createAccount' and (after_data||command)::text ~ 'mark|hash|example'),
  'Audit holds no mark, hash or email');
select is_empty('select * from flocktow_host_profile()','An Owner is not a host');
select is(pg_temp.visible(),'2/2/2','Owner still reads every host');
select pg_temp.sign_in(2,42);
select throws_ok('select * from flocktow_host_accounts(pg_temp.k(11))','42501',null,'Owner of B cannot list the accounts of A');
select throws_ok($$select * from flocktow_host_leftover(pg_temp.k(11),'akun-8@example.invalid')$$,'42501',null,'Owner of B cannot search the accounts of A');
select throws_ok($$select pg_temp.manage(64,'resetPassword','sinta',4)$$,'42501',null,'Owner of B cannot reset');
select throws_ok($$select pg_temp.manage(64,'revokeAccount','sinta',4)$$,'42501',null,'Owner of B cannot revoke');
select is_empty('select * from flocktow_host_accounts(pg_temp.k(12))','B has no accounts yet');

-- Until the handed-over password is replaced, nothing opens.
select pg_temp.sign_in(4,44);
select results_eq('select * from flocktow_host_profile()',$$values (current_setting('test.sinta')::uuid,'Sinta',true,true)$$,'Host must choose a password first');
select is(pg_temp.visible(),'0/0/0','A temporary password opens no data');
reset role;
update auth.users set encrypted_password='hash-baru-'||right(id::text,1) where id in (pg_temp.k(4),pg_temp.k(5));
set local role authenticated;
select results_eq('select * from flocktow_host_profile()',$$values (current_setting('test.sinta')::uuid,'Sinta',true,false)$$,'The new password is recognised');

-- Own data only, from every table, view and function the API exposes.
select is(pg_temp.visible(),'1/1/1','One own profile, shift and record');
select is((select name from hosts),'Sinta','Own profile');
select is((select shift_start from host_shifts),time '08:00','Own schedule');
select is((select host_id from host_attendance),current_setting('test.sinta')::uuid,'Own attendance');
select is_empty(format('select * from hosts where id=%L',current_setting('test.'||h)),'Cannot read the profile of '||h) from unnest(array['raka','budi']) h;
select is_empty(format('select * from host_shifts where host_id=%L',current_setting('test.'||h)),'Cannot read the schedule of '||h) from unnest(array['raka','budi']) h;
select is_empty(format('select * from host_attendance where host_id=%L',current_setting('test.'||h)),'Cannot read the attendance of '||h) from unnest(array['raka','budi']) h;
select is_empty(format('select * from public.%I',relname),'Host reads nothing from '||relname) from pg_class
  where relnamespace='public'::regnamespace and relkind in ('r','v','m','p') and has_table_privilege('authenticated',oid,'SELECT')
    and relname not in ('hosts','host_shifts','host_attendance');
select throws_ok('select * from host_accounts','42501',null,'Host cannot read account links');
select throws_ok(format('insert into %I default values',t),'42501',null,'Host cannot insert into '||t) from unnest(array['hosts','host_shifts','host_attendance','host_accounts','host_attendance_changes']) t;
select throws_ok(format('update %s',c),'42501',null,'Host cannot change '||c) from unnest(array['hosts set active=true','host_shifts set shift_start=''07:00''',
  'host_attendance set status=''Selesai''','host_accounts set revoked_at=null']) c;
select throws_ok(format('delete from %I',t),'42501',null,'Host cannot delete from '||t) from unnest(array['hosts','host_shifts','host_attendance','host_attendance_changes']) t;
select is_empty('update products set name=''X'' returning id','Host cannot edit products');
-- Every function PostgREST would expose, called with this Host token for the
-- business and product of their Owner. Only their own profile answers. Their
-- own check-in is the one write a Host has; self_attendance.sql covers it.
select throws_ok(format('select * from %s(%s)',p.oid::regproc,(select string_agg(format('%L::%s',case when p.proargnames[n]='p_product_id' then current_setting('test.product')
      when p.proargnames[n]='p_kind' then 'adjustment'
      when t='uuid'::regtype then pg_temp.k(11)::text when t='jsonb'::regtype then '{"kind":"createHost","request":"74000000-0000-4000-8000-000000000060"}'
      when t='boolean'::regtype then 'false' when t='integer[]'::regtype then '{1}' else '1' end,format_type(t,null)),',' order by n)
    from unnest(p.proargtypes::oid[]) with ordinality a(t,n))),'42501',null,'Host is refused by '||p.proname)
  from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'flocktow\_%' and p.prorettype<>'trigger'::regtype and p.proname not in ('flocktow_host_profile','flocktow_host_punch','flocktow_host_live');
select throws_ok('select * from flocktow_host_accounts(null)','42501',null,'No business is not a business');
select throws_ok('select * from flocktow_host_leftover(null,null)','42501',null,'No business is not a business either');
select throws_ok('select flocktow_private.host_account()','42501',null,'Private function is not callable by name');

-- The token alone is not enough; its Auth session and account must still exist.
select pg_temp.sign_in(4);
select is(pg_temp.visible(),'0/0/0','A token without a session opens nothing');
select pg_temp.sign_in(4,45);
select is(pg_temp.visible(),'0/0/0','The session of another account opens nothing');
select pg_temp.sign_in(5,45);
select is((select name from hosts),'Raka','The other host sees only themselves');
select is(pg_temp.visible(),'1/1/1','And only one row of each');
reset role;
delete from auth.sessions where id=pg_temp.k(45);
set local role authenticated;
select is(pg_temp.visible(),'0/0/0','Signing out closes the old token');
select is_empty('select * from flocktow_host_profile()','Also for the profile');
reset role;
insert into auth.sessions(id,user_id) values(pg_temp.k(45),pg_temp.k(5));
update auth.users set banned_until=now()+interval '1 day' where id=pg_temp.k(5);
set local role authenticated;
select is(pg_temp.visible(),'0/0/0','A banned account opens nothing');
reset role;
update auth.users set banned_until=null,deleted_at=now() where id=pg_temp.k(5);
set local role authenticated;
select is(pg_temp.visible(),'0/0/0','A deleted account opens nothing');
reset role;
update auth.users set deleted_at=null where id=pg_temp.k(5);

-- Deactivating the host closes the data, reactivating opens it again.
set local role authenticated;
select pg_temp.sign_in(1,41);
select lives_ok($$select flocktow_save_attendance(pg_temp.k(11),pg_temp.host_cmd(70,'Raka','10')||
  jsonb_build_object('kind','editHost','id',current_setting('test.raka'),'version',1,'active',false))$$,'Deactivate');
select pg_temp.sign_in(5,45);
select results_eq('select name,active from flocktow_host_profile()',$$values ('Raka',false)$$,'Inactive host still learns why');
select is(pg_temp.visible(),'0/0/0','An inactive host opens nothing');
select pg_temp.sign_in(1,41);
select throws_ok($$select pg_temp.manage(71,'createAccount','raka',9)$$,'22023',null,'No new account for an inactive host');
select lives_ok($$select flocktow_save_attendance(pg_temp.k(11),pg_temp.host_cmd(72,'Raka','10')||
  jsonb_build_object('kind','editHost','id',current_setting('test.raka'),'version',2))$$,'Reactivate');
select pg_temp.sign_in(5,45);
select is(pg_temp.visible(),'1/1/1','Access returns with the host');

-- Only one Owner may start a reset for this revision. Auth must confirm the
-- same request before a new password can be handed out.
select pg_temp.sign_in(1,41);
select is((select revision from flocktow_host_accounts(pg_temp.k(11)) where user_id=pg_temp.k(4)),pg_temp.k(61),'Revision on creation');
select throws_ok($$select pg_temp.manage(80,'resetPassword','sinta',4)$$,'40001',null,'Cannot finish a reset without reserving it');
select is(pg_temp.manage(80,'beginReset','sinta',4),pg_temp.k(4),'Reserve the account before calling Auth');
select is(pg_temp.manage(80,'beginReset','sinta',4),pg_temp.k(4),'Retry of reservation');
select is((select reset_pending from flocktow_host_accounts(pg_temp.k(11)) where user_id=pg_temp.k(4)),true,'Pending reset visible');
select pg_temp.sign_in(3,43);
select throws_ok($$select pg_temp.manage(81,'beginReset','sinta',4)$$,'55P03',null,'A second Owner cannot reset concurrently');
select throws_ok($$select pg_temp.manage(80,'resetPassword','sinta',4)$$,'40001',null,'Another Owner cannot finish a reservation');
select pg_temp.sign_in(1,41);
select is(pg_temp.manage(80,'resetPassword','sinta',4),null::uuid,'Auth did not apply the reset: no confirmation');
select is((select reset_pending from flocktow_host_accounts(pg_temp.k(11)) where user_id=pg_temp.k(4)),false,'Reservation released after failure');
select is_empty('select from host_attendance_changes where action=''resetPassword''','No receipt for a failed reset');
select is(pg_temp.manage(81,'beginReset','sinta',4),pg_temp.k(4),'Reserve for a worker that stops');
reset role;
update public.host_accounts set reset_started_at=clock_timestamp()-interval '61 seconds' where user_id=pg_temp.k(4);
set local role authenticated;
select is(pg_temp.manage(73,'beginReset','sinta',4),pg_temp.k(4),'Recover an abandoned reservation');
select throws_ok($$select pg_temp.manage(81,'resetPassword','sinta',4)$$,'40001',null,'Old worker cannot confirm after recovery');
reset role;
update auth.users set encrypted_password='hash-reset',raw_app_meta_data=raw_app_meta_data||jsonb_build_object('flocktow_reset',pg_temp.k(73)) where id=pg_temp.k(4);
delete from auth.sessions where user_id=pg_temp.k(4);
insert into auth.sessions(id,user_id) values(pg_temp.k(84),pg_temp.k(4));
set local role authenticated;
select pg_temp.sign_in(4,84);
select is(pg_temp.visible(),'0/0/0','Interrupted after Auth: new temporary password never opens data');
select pg_temp.sign_in(1,41);
select is(pg_temp.manage(73,'resetPassword','sinta',4),pg_temp.k(4),'Owner resets the password');
select is(flocktow_save_host_account(pg_temp.k(11),pg_temp.account_cmd(73,'resetPassword','sinta',4)||jsonb_build_object('revision',pg_temp.k(61))),pg_temp.k(4),'Lost response: replay original reset receipt');
select is((select revision from flocktow_host_accounts(pg_temp.k(11)) where user_id=pg_temp.k(4)),pg_temp.k(73),'Revision changed');
select throws_ok(format($$select flocktow_save_host_account(pg_temp.k(11),pg_temp.account_cmd(85,%L,'sinta',4)||jsonb_build_object('revision',pg_temp.k(61)))$$,op),'40001',null,'Expired dialog refused: '||op)
  from unnest(array['beginReset','revokeAccount']) op;
select throws_ok($$select pg_temp.manage(74,'resetPassword','raka',4)$$,'40001',null,'The account belongs to another host');
select is((select must_change_password from flocktow_host_accounts(pg_temp.k(11)) where user_id=pg_temp.k(4)),true,'Owner sees that it is temporary again');
select pg_temp.sign_in(4,84);
select is((select must_change_password from flocktow_host_profile()),true,'The new password must be replaced again');
select is(pg_temp.visible(),'0/0/0','A reset closes the data until then');
reset role;
update auth.users set encrypted_password='hash-pilihan' where id=pg_temp.k(4);
set local role authenticated;
select is(pg_temp.visible(),'1/1/1','Open again after the Host chose a password');
select pg_temp.sign_in(4,44);
select is(pg_temp.visible(),'0/0/0','A token from before the reset stays closed');

-- Revocation is immediate, keeps its history and frees the host for a new login.
select pg_temp.sign_in(1,41);
select is(pg_temp.manage(75,'revokeAccount','sinta',4),pg_temp.k(4),'Owner revokes');
select is(pg_temp.manage(75,'revokeAccount','sinta',4),pg_temp.k(4),'Retry is idempotent');
select throws_ok($$select pg_temp.manage(76,'revokeAccount','sinta',4)$$,'40001',null,'Already revoked');
select throws_ok($$select pg_temp.manage(76,'resetPassword','sinta',4)$$,'40001',null,'No reset after revocation');
select is_empty($$select * from flocktow_host_accounts(pg_temp.k(11)) where user_id=pg_temp.k(4)$$,'Gone from the list');
select pg_temp.sign_in(4,84);
select is(pg_temp.visible(),'0/0/0','The current token is closed at once');
select is_empty('select * from flocktow_host_profile()','And it is no longer a host');
select pg_temp.sign_in(1,41);
select throws_ok($$select pg_temp.manage(77,'createAccount','sinta',4)$$,'23505',null,'A revoked login never comes back');
select is(pg_temp.manage(78,'createAccount','sinta',8),pg_temp.k(8),'A new login for the same host');
select throws_ok($$select flocktow_save_host_account(pg_temp.k(11),pg_temp.account_cmd(86,'revokeAccount','sinta',8)||jsonb_build_object('revision',pg_temp.k(73)))$$,'40001',null,'Old dialog cannot revoke replacement');
select is((select count(*) from hosts),2::bigint,'Hosts and schedules are untouched');
select is((select count(*) from host_attendance_changes where action in ('createAccount','resetPassword','revokeAccount')),5::bigint,'Five receipts');
reset role;
select is((select count(*) from host_accounts where host_id=current_setting('test.sinta')::uuid),2::bigint,'Both links are kept');
select throws_ok($$delete from auth.users where id=pg_temp.k(8)$$,'23503',null,'A linked login cannot be hard deleted');

-- Interrupted work is found by email, and nothing else is ever revealed.
set local role authenticated;
select pg_temp.sign_in(1,41);
select results_eq($$select * from flocktow_host_leftover(pg_temp.k(11),' AKUN-4@example.invalid ')$$,$$values (pg_temp.k(4),true)$$,'Revoked, email still taken');
select results_eq($$select * from flocktow_host_leftover(pg_temp.k(11),'akun-9@example.invalid')$$,$$values (pg_temp.k(9),false)$$,'Created, never linked');
select is_empty(format($$select * from flocktow_host_leftover(pg_temp.k(11),'akun-%s@example.invalid')$$,n),label) from (values
  (8,'In use by a host'),(2,'The Owner of B'),(6,'Made for business B'),(7,'An ordinary account'),(99,'Unknown email')) v(n,label);
select pg_temp.sign_in(2,42);
select results_eq($$select * from flocktow_host_leftover(pg_temp.k(12),'akun-6@example.invalid')$$,$$values (pg_temp.k(6),false)$$,'B finds its own');
select is_empty($$select * from flocktow_host_leftover(pg_temp.k(12),'akun-9@example.invalid')$$,'B does not see those of A');
reset role;
select lives_ok($$delete from auth.users where id=pg_temp.k(9)$$,'An unlinked login can be cleaned up');

-- Script 05 refuses every login that was made for a Host.
select throws_ok(format($$select flocktow_private.set_owner_access(pg_temp.k(1),pg_temp.k(%s),'tambah')$$,n),'22023','Akun Host tidak dapat menjadi Owner.',label)
  from (values (8,'Active Host'),(4,'Revoked Host'),(6,'Unlinked Host login')) v(n,label);
select is(flocktow_private.set_owner_access(pg_temp.k(1),pg_temp.k(7),'tambah'),'OWNER_DITAMBAHKAN','An ordinary account can still become an Owner');
select is(flocktow_private.set_owner_access(pg_temp.k(1),pg_temp.k(3),'cabut'),'AKSES_DICABUT','Revoke the additional Owner');
set local role authenticated;
select pg_temp.sign_in(3,43);
select throws_ok('select * from flocktow_host_accounts(pg_temp.k(11))','42501',null,'A former Owner cannot list accounts');
select throws_ok($$select pg_temp.manage(79,'revokeAccount','sinta',8)$$,'42501',null,'Nor manage them');
select * from finish();
rollback;
