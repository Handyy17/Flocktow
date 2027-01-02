-- Tahap 6.0–6G.4: jalankan utuh di SQL Editor proyek lama.
-- Hanya katalog skema; tidak mengubah data, grant, RLS, fungsi atau migrasi.
-- Hasil satu kolom JSON. Ketersediaan objek bukan bukti kesetaraan definisi.
begin transaction isolation level repeatable read read only;
set local statement_timeout = '30s';

with wanted(name,stage,kind) as (values
  ('businesses',2,'r'), ('products',2,'r'), ('stock_movements',2,'r'),
  ('sales_orders',3,'r'), ('sales_order_items',3,'r'),
  ('import_settings',4,'r'), ('marketplace_stores',4,'r'), ('marketplace_reports',4,'r'),
  ('import_sessions',4,'r'), ('import_staging',4,'r'), ('import_changes',4,'r'), ('import_examples',4,'r'),
  ('marketplace_orders',4,'v'), ('marketplace_expenses',4,'v'), ('marketplace_cash',4,'v'), ('import_batches',4,'v'),
  ('import_undos',5,'r'),
  ('operating_expenses',6,'r'), ('operating_expense_changes',6,'r'), ('operating_expense_entries',6,'v'),
  ('assets',6,'r'), ('asset_changes',6,'r'),
  ('hosts',6,'r'), ('host_shifts',6,'r'), ('host_attendance',6,'r'), ('host_attendance_changes',6,'r'),
  ('business_members',6,'r'), ('host_accounts',6,'r'), ('studio_screens',6,'r'),
  ('live_sessions',6,'r'), ('live_session_changes',6,'r')
), objects as (
  select w.*, c.oid, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.reloptions
  from wanted w left join pg_catalog.pg_class c on c.oid=to_regclass('public.'||w.name)
), rpc(signature,stage) as (values
  ('public.flocktow_create_product(uuid,text,text,text,text,text,text,text,text,integer,integer,numeric,numeric)',2),
  ('public.flocktow_change_stock(uuid,integer,text,text,text)',2),
  ('public.flocktow_create_sale(uuid,uuid,jsonb)',3),
  ('public.flocktow_update_sale(uuid,uuid,integer,jsonb)',3),
  ('public.flocktow_cancel_sale(uuid,uuid,integer)',3),
  ('public.flocktow_stage_import(uuid,uuid,integer,integer,integer,integer,jsonb,jsonb)',4),
  ('public.flocktow_import_sales(uuid,uuid,integer)',4),
  ('public.flocktow_correct_return(uuid,uuid,text,integer,integer[])',4),
  ('public.flocktow_import_csv(uuid,uuid,integer)',5),
  ('public.flocktow_preview_undo(uuid,uuid,boolean)',5),
  ('public.flocktow_undo_import(uuid,uuid,boolean,text)',5),
  ('public.flocktow_save_expense(uuid,jsonb)',6),
  ('public.flocktow_save_asset(uuid,jsonb)',6),
  ('public.flocktow_save_attendance(uuid,jsonb)',6),
  ('public.flocktow_host_profile()',6),
  ('public.flocktow_host_accounts(uuid)',6),
  ('public.flocktow_host_leftover(uuid,text)',6),
  ('public.flocktow_save_host_account(uuid,jsonb)',6),
  ('public.flocktow_host_punch(jsonb)',6),
  ('public.flocktow_studio_display()',6),
  ('public.flocktow_studio_screens(uuid)',6),
  ('public.flocktow_save_studio_screen(uuid,jsonb)',6),
  ('public.flocktow_host_live(jsonb)',6),
  ('public.flocktow_correct_live(uuid,jsonb)',6)
), internal(signature) as (values
  ('flocktow_private.write_sale(uuid,uuid,uuid,integer,jsonb,boolean)'),
  ('flocktow_private.import_owner(uuid)'),
  ('flocktow_private.owner_business()'),
  ('flocktow_private.set_owner_access(uuid,uuid,text)'),
  ('flocktow_private.host_account()'),
  ('flocktow_private.password_mark(text)'),
  ('flocktow_private.shift_end_at(date,time,time)'),
  ('flocktow_private.open_until(date,time,time,timestamptz,timestamptz)'),
  ('flocktow_private.studio_code(uuid,bytea,integer)'),
  ('flocktow_private.studio_code_screen(uuid,text,timestamptz)'),
  ('flocktow_private.screen_account()'),
  ('flocktow_private.check_out_closed(public.host_attendance,timestamptz)')
)
select jsonb_build_object(
  'audit', 'flocktow-cloud-6g4',
  'postgres_version', current_setting('server_version'),
  'read_only', current_setting('transaction_read_only'),
  -- Prasyarat 6G.3: QR ditandatangani dengan pgcrypto di skema extensions.
  'pgcrypto', to_regprocedure('extensions.hmac(bytea,bytea,text)') is not null
    and to_regprocedure('extensions.gen_random_bytes(integer)') is not null,
  'migration_registry_present', to_regclass('supabase_migrations.schema_migrations') is not null,
  'objects', (select jsonb_agg(jsonb_build_object(
    'name',name, 'stage',stage, 'present',oid is not null,
    'expected_kind',kind, 'actual_kind',relkind, 'rls',relrowsecurity,
    'force_rls',relforcerowsecurity, 'options',reloptions,
    'anon_select',has_table_privilege('anon',oid,'SELECT'),
    'anon_write',has_table_privilege('anon',oid,'INSERT,UPDATE,DELETE,TRUNCATE'),
    'owner_select',has_table_privilege('authenticated',oid,'SELECT'),
    'owner_table_write',has_table_privilege('authenticated',oid,'INSERT,UPDATE,DELETE,TRUNCATE')
  ) order by stage,name) from objects),
  'columns', (select jsonb_agg(jsonb_build_object(
    'table',o.name, 'column',a.attname, 'type',format_type(a.atttypid,a.atttypmod),
    'not_null',a.attnotnull, 'default',pg_get_expr(d.adbin,d.adrelid),
    'owner_update',has_column_privilege('authenticated',o.oid,a.attnum,'UPDATE'),
    'anon_select',has_column_privilege('anon',o.oid,a.attnum,'SELECT')
  ) order by o.name,a.attnum)
    from objects o join pg_catalog.pg_attribute a on a.attrelid=o.oid
    left join pg_catalog.pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
    where a.attnum>0 and not a.attisdropped),
  'constraints', (select jsonb_agg(jsonb_build_object(
    'table',o.name, 'name',c.conname, 'definition',pg_get_constraintdef(c.oid), 'validated',c.convalidated
  ) order by o.name,c.conname) from objects o join pg_catalog.pg_constraint c on c.conrelid=o.oid),
  'indexes', (select jsonb_agg(jsonb_build_object(
    'table',o.name, 'definition',pg_get_indexdef(i.indexrelid), 'valid',i.indisvalid
  ) order by o.name,i.indexrelid::regclass::text) from objects o join pg_catalog.pg_index i on i.indrelid=o.oid),
  'policies', (select jsonb_agg(to_jsonb(p) order by p.tablename,p.policyname)
    from pg_catalog.pg_policies p join wanted w on w.name=p.tablename where p.schemaname='public'),
  'rpc', (select jsonb_agg(jsonb_build_object(
    'signature',r.signature, 'stage',r.stage, 'present',p.oid is not null,
    'security_definer',p.prosecdef, 'settings',p.proconfig,
    'anon_execute',has_function_privilege('anon',p.oid,'EXECUTE'),
    'owner_execute',has_function_privilege('authenticated',p.oid,'EXECUTE'),
    'definition_fingerprint',md5(pg_get_functiondef(p.oid)),
    'definition_lf',md5(replace(pg_get_functiondef(p.oid),E'\r\n',E'\n'))
  ) order by r.stage,r.signature) from rpc r left join pg_catalog.pg_proc p on p.oid=to_regprocedure(r.signature)),
  'owner_functions', (select jsonb_agg(jsonb_build_object(
    'signature',i.signature, 'present',p.oid is not null,
    'security_definer',p.prosecdef, 'settings',p.proconfig,
    'anon_execute',has_function_privilege('anon',p.oid,'EXECUTE'),
    'owner_execute',has_function_privilege('authenticated',p.oid,'EXECUTE'),
    'definition_lf',md5(replace(pg_get_functiondef(p.oid),E'\r\n',E'\n'))
  ) order by i.signature) from internal i left join pg_catalog.pg_proc p on p.oid=to_regprocedure(i.signature)),
  'private_schema', (select jsonb_build_object(
    'anon_usage',has_schema_privilege('anon',n.oid,'USAGE'),
    'owner_usage',has_schema_privilege('authenticated',n.oid,'USAGE')
  ) from pg_catalog.pg_namespace n where n.nspname='flocktow_private'),
  'triggers', (select jsonb_agg(jsonb_build_object(
    'table',o.name, 'name',t.tgname, 'enabled',t.tgenabled, 'definition',pg_get_triggerdef(t.oid)
  ) order by o.name,t.tgname) from objects o join pg_catalog.pg_trigger t on t.tgrelid=o.oid where not t.tgisinternal)
) as audit;

rollback;
