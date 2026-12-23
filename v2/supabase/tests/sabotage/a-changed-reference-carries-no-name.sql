-- Sabotage: a-changed-reference-carries-no-name
-- Breaks: sql:HIST-04
-- Expect: a tier set on a side is named, in both languages, by its id
-- A change of a field that points at another record carries the ids alone.
create or replace function audit.activity(p_actor uuid default null, p_entity text default null,
                               p_since timestamptz default null, p_before timestamptz default null,
                               p_limit int default 50, p_entities text[] default null,
                               p_before_id uuid default null,
                               -- Landing 69 (F-18)
                               p_q text default null) returns jsonb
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
  return coalesce((
    select pg_catalog.jsonb_agg(r order by (r ->> 'at')::timestamptz desc, r ->> 'request_id')
    from (
      select pg_catalog.jsonb_build_object(
               'request_id', q.id, 'at', q.at, 'happened_on', q.happened_on, 'actor_id', q.actor_id, 'kind', q.kind,
               'label_key', q.label_key, 'label_args', q.label_args, 'reason', q.reason, 'undone_by', q.undone_by,
               'undo_of', q.undo_of,
               'changes', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                    'entity', coalesce(e.key, c.table_name), 'id', c.row_id, 'action', c.action,
                                    'fields', c.fields, 'before', c.before, 'after', c.after) order by c.id)
                           from audit.change c left join core.entity e on e.table_name = c.table_name
                           where c.request_id = q.id and authz.can_see_as(me, c.table_name, c.row_id)),
               -- Landing 69 (F-21): the record whose page shows the request's first change
               'home', (select audit.home_of(me, c.table_name, c.row_id)
                        from audit.change c
                        where c.request_id = q.id and authz.can_see_as(me, c.table_name, c.row_id)
                        order by c.id limit 1),
               -- Landing 69 (F-22): the names of the records its changed fields point at, by id
               'names', (select pg_catalog.jsonb_object_agg(x.val, x.word)
                         from (select distinct on (v.val) v.val,
                                      null::jsonb as word
                               from audit.change c
                               cross join lateral pg_catalog.unnest(c.fields) f (field)
                               cross join lateral (values (c.before ->> f.field), (c.after ->> f.field)) v (val)
                               where c.request_id = q.id and c.action <> 'insert'
                                 and v.val ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                 and authz.can_see_as(me, c.table_name, c.row_id)
                               order by v.val, c.id) x
                         where x.word is not null)) as r
      from audit.request q
      where (p_actor is null or q.actor_id = p_actor)
        and (p_since is null or q.at >= p_since)
        and (p_before is null or q.at < p_before
             or (p_before_id is not null and q.at = p_before and q.id > p_before_id))
        and (tbls is null or exists (select 1 from audit.change c where c.request_id = q.id
                                     and c.table_name = any(tbls)))
        and exists (select 1 from audit.change c where c.request_id = q.id
                    and authz.can_see_as(me, c.table_name, c.row_id))
        -- Landing 69 (F-18)
        and (needle is null or audit.request_says(me, q.id, needle))
      order by q.at desc, q.id
      limit greatest(1, least(coalesce(p_limit, 50), 500))
    ) page), '[]'::jsonb);
end
$$;
