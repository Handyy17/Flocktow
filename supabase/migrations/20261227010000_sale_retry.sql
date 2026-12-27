-- Requires Multi-Owner. Preserve the RPC, grants, order numbers and existing rows.
begin;
do $migration$
declare
  definition text := replace(pg_get_functiondef(to_regprocedure(
    'flocktow_private.write_sale(uuid,uuid,uuid,integer,jsonb,boolean)')), E'\r\n', E'\n');
  old_insert constant text := 'on conflict (business_id, request_id) do nothing returning * into sale;';
  retry_check constant text := 'if sale.created_by <> actor or sale.request_hash is distinct from fingerprint';
begin
  if md5(definition) is distinct from 'b3fda0815d0dca21778cebf58a7c9aba'
     or strpos(definition, old_insert) = 0 or strpos(definition, retry_check) = 0 then
    raise exception 'Definisi write_sale tidak cocok dengan audit Multi-Owner. Periksa skema sebelum melanjutkan.';
  end if;

  -- Both request_id and the derived order_number can conflict during a race.
  -- Let PostgreSQL arbitrate both, then use the existing separate SELECT so
  -- READ COMMITTED sees the winner. A matching number alone is never a retry.
  definition := replace(definition, old_insert, 'on conflict do nothing returning * into sale;');
  definition := replace(definition, retry_check, $check$if not found then
        raise exception 'Identitas pesanan sudah digunakan oleh permintaan lain.' using errcode = '23505';
      end if;
      $check$ || retry_check);
  execute definition;
end $migration$;
commit;
