-- Sabotage: a-record-is-named-to-anyone
-- Breaks: sql:HIST-04
-- Expect: and not for a reader who may not
-- A record a field points at is named whether or not the reader may see it.
create or replace function audit.reference_word(p_me uuid, p_table text, p_field text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  rel regclass := pg_catalog.to_regclass(p_table);
  target text;
  e core.entity;
  r jsonb;
  en text;
  ar text;
begin
  if rel is null or p_id is null then
    return null;
  end if;
  select n.nspname || '.' || t.relname into target
  from pg_catalog.pg_constraint c
  join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  join pg_catalog.pg_class t on t.oid = c.confrelid
  join pg_catalog.pg_namespace n on n.oid = t.relnamespace
  where c.conrelid = rel and c.contype = 'f' and pg_catalog.cardinality(c.conkey) = 1 and a.attname = p_field
  limit 1;
  if target is null then
    return null;
  end if;
  select * into e from core.entity where table_name = target and active;
  if e.id is null then
    return null;
  end if;
  r := audit.row_as_json(target, p_id);
  if r is null then
    return null;
  end if;
  en := coalesce(nullif(pg_catalog.btrim(r ->> 'name_en'), ''), nullif(pg_catalog.btrim(r ->> 'trade_name_en'), ''),
                 nullif(pg_catalog.btrim(r ->> 'full_name_en'), ''), nullif(pg_catalog.btrim(r ->> 'title'), ''),
                 nullif(pg_catalog.btrim(r ->> 'value_raw'), ''), nullif(pg_catalog.btrim(r ->> 'number'), ''),
                 nullif(pg_catalog.btrim(r ->> 'code'), ''), nullif(pg_catalog.btrim(r ->> 'label'), ''));
  ar := coalesce(nullif(pg_catalog.btrim(r ->> 'name_ar'), ''), nullif(pg_catalog.btrim(r ->> 'trade_name_ar'), ''),
                 nullif(pg_catalog.btrim(r ->> 'full_name_ar'), ''));
  if en is null and ar is null then
    return null;
  end if;
  return pg_catalog.jsonb_build_object('en', en, 'ar', ar);
end
$$;
