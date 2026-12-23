-- Sabotage: a-value-used-in-recently-deleted-is-removed
-- Breaks: sql:SETS-01
-- Expect: a record in Recently deleted still uses the value, counted apart
-- "Used in" forgets records waiting in Recently deleted: the value is removed and a restore brings back a reference to it.
create or replace function core.list_uses(p_table text, p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r record;
  n bigint;
  gone bigint;
  total bigint := 0;
  days int := coalesce((core.setting_at('audit.recently_deleted_days', null, core.riyadh_today()) #>> '{}')::int, 30);
  uses jsonb := '[]';
  own_key text;
  held text;
begin
  if exists (select 1 from core.list_holders(p_table) h where h.by_key) then
    execute pg_catalog.format('select t.key from %s t where t.id = $1', pg_catalog.to_regclass(p_table)) into own_key using p_id;
  end if;
  for r in
    select * from core.list_holders(p_table) order by 1, 2
  loop
    held := case when r.by_key then own_key else p_id::text end;
    execute pg_catalog.format('select pg_catalog.count(*) from %s t where t.%I = %L%s', r.tbl, r.col, held,
                              case when r.soft then ' and t.deleted_at is null' else '' end)
      into n;
    gone := 0;
    if false then
      execute pg_catalog.format('select pg_catalog.count(*) from %s t where t.%I = %L and t.deleted_at is not null'
                                || ' and t.deleted_at > core.clock() - pg_catalog.make_interval(days => $1)', r.tbl, r.col, held)
        into gone using days;
    end if;
    if n + gone > 0 then
      total := total + n + gone;
      uses := uses || pg_catalog.jsonb_build_object('table', r.tbl, 'column', r.col, 'count', n, 'in_recently_deleted', gone);
    end if;
  end loop;
  return pg_catalog.jsonb_build_object('total', total, 'uses', uses);
end
$$;
