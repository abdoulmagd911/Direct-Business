-- Sabotage: undo-removes-an-entry-in-use
-- Breaks: sql:UNDO-08
-- Expect: an entry in use is not taken back
-- The Undo of an addition never asks what uses the entry.
create or replace function audit.refuse_in_use(p_request uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  c record;
  gone boolean;
  n bigint;
begin
  if exists (select 1 from audit.change x where x.request_id = p_request and x.table_name not in ('core.role', 'core.team')) then
    return;
  end if;
  for c in
    select distinct x.table_name, x.row_id from audit.change x
    where x.request_id = p_request
      and case when x.table_name in ('core.role', 'core.team')
                 -- a team retired by its own door keeps its old work (D11); a role has no such door
                 then x.action = 'insert' or (x.table_name = 'core.role' and 'active' = any (x.fields))
               else x.action in ('insert', 'restore')
                    and exists (select 1 from core.entity e where e.table_name = x.table_name and e.is_list and e.active)
                    -- a stage and a project status have a rule of their own for what is in use (V364)
                    and not exists (select 1 from pg_catalog.pg_trigger g
                                    where g.tgrelid = pg_catalog.to_regclass(x.table_name) and g.tgname = 'in_use') end
  loop
    execute pg_catalog.format('select coalesce(pg_catalog.to_jsonb(t) ->> ''deleted_at'' is not null, false)
      or ($2 and not (pg_catalog.to_jsonb(t) ->> ''active'')::boolean) from %s t where t.id = $1',
      pg_catalog.to_regclass(c.table_name)) into gone using c.row_id, c.table_name in ('core.role', 'core.team');
    continue when not coalesce(gone, false);
    -- the levels and abilities given to a role or a team go quiet with it: only people and work hold it
    select coalesce(pg_catalog.sum((u ->> 'count')::bigint), 0) into n
    from pg_catalog.jsonb_array_elements(core.list_uses(c.table_name, c.row_id) -> 'uses') u
    where u ->> 'table' not in ('core.role_page_level', 'core.role_capability', 'core.team_page_level');
    if n > 0 then
      raise exception using errcode = 'P0001', message = 'list.in_use', detail = n::text;
    end if;
  end loop;
end
$$;
