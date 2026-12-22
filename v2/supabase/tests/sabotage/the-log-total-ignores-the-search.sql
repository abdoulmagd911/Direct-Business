-- Sabotage: the-log-total-ignores-the-search
-- Breaks: sql:HIST-04
-- Expect: and the total says none
-- The total counts the whole log, not what was searched for.
create or replace function audit.activity_total(p_actor uuid default null, p_entity text default null,
                                     p_since timestamptz default null, p_entities text[] default null,
                                     -- Landing 69 (F-18)
                                     p_q text default null)
returns int
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('activity', 'view');
  tbls text[];
  -- Landing 69 (F-18)
  needle text := audit.search_needle(p_q);
begin
  if p_entities is not null and coalesce(array_length(p_entities, 1), 0) > 0 then
    select array_agg(e.table_name order by e.key) into tbls from core.entity e where e.key = any(p_entities);
    if coalesce(array_length(tbls, 1), 0) <> (select count(*)::int from (select distinct k from pg_catalog.unnest(p_entities) k) d) then
      raise exception using errcode = 'P0002', message = 'history.unknown_entity',
        detail = (select k from pg_catalog.unnest(p_entities) k
                  where k not in (select e2.key from core.entity e2) limit 1);
    end if;
  elsif p_entity is not null then
    select array[e.table_name] into tbls from core.entity e where e.key = p_entity;
    if tbls is null then
      raise exception using errcode = 'P0002', message = 'history.unknown_entity', detail = p_entity;
    end if;
  end if;
  return (select count(*)::int
          from audit.request q
          where (p_actor is null or q.actor_id = p_actor)
            and (p_since is null or q.at >= p_since)
            and (tbls is null or exists (select 1 from audit.change c where c.request_id = q.id
                                         and c.table_name = any(tbls)))
            and exists (select 1 from audit.change c where c.request_id = q.id
                        and authz.can_see_as(me, c.table_name, c.row_id))
            -- Landing 69 (F-18)
            );
end
$$;
