-- Sabotage: an-outcome-in-use-is-removed
-- Breaks: sql:MORE-08
-- Expect: an outcome's use is counted
-- An entry held beside another column is not counted as used.
create or replace function core.list_holders(p_table text) returns table (tbl text, col text, by_key boolean, soft boolean)
language sql stable security definer set search_path = ''
as $$
  select c.conrelid::regclass::text, own.attname::text, ref.attname = 'key',
         exists (select 1 from pg_catalog.pg_attribute d where d.attrelid = c.conrelid and d.attname = 'deleted_at'
                 and not d.attisdropped)
  from pg_catalog.pg_constraint c
  cross join lateral pg_catalog.generate_subscripts(c.confkey, 1) i
  join pg_catalog.pg_attribute ref on ref.attrelid = c.confrelid and ref.attnum = c.confkey[i]
  join pg_catalog.pg_attribute own on own.attrelid = c.conrelid and own.attnum = c.conkey[i]
  where pg_catalog.cardinality(c.conkey) = 1 and c.contype = 'f' and c.confrelid = pg_catalog.to_regclass(p_table) and ref.attname in ('id', 'key')
$$;
