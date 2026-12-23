-- Landing 82 (V733): a record's own History carries what the whole log carries since Landing 69 (F-21, F-22): the
-- changed row's id, the record it lives on, and the names of the records its changed fields point at. The body is
-- 20261109000013's word for word with the marked lines added; who may read which change does not move. Forward only
-- (V103).
create or replace function audit.record_history(p_entity text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  e core.entity := core.can_see_record(p_entity, p_id);
  me uuid := authz.me();
begin
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'change_id', c.id, 'request_id', q.id, 'at', c.at, 'actor_id', q.actor_id, 'kind', q.kind,
             'label_key', q.label_key, 'label_args', q.label_args, 'reason', q.reason, 'action', c.action,
             'fields', c.fields, 'before', c.before, 'after', c.after, 'undone', q.undone_by is not null,
             'undo_of', q.undo_of, 'happened_on', q.happened_on,
             'entity', coalesce(x.key, c.table_name),
             -- Landing 82 (V733): what the whole log says since Landing 69 — the changed row, the record whose page
             -- shows it, and the names of the records its changed fields point at, for this reader
             'id', c.row_id, 'home', audit.home_of(me, c.table_name, c.row_id),
             'names', case when c.action <> 'insert' then (
               select pg_catalog.jsonb_object_agg(w.val, w.word)
               from (select distinct on (v.val) v.val,
                            audit.reference_word(me, c.table_name, f.field, v.val::uuid) as word
                     from pg_catalog.unnest(c.fields) f (field)
                     cross join lateral (values (c.before ->> f.field), (c.after ->> f.field)) v (val)
                     where v.val ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                     order by v.val) w
               where w.word is not null) end) order by c.id desc)
    from audit.change c
    join audit.request q on q.id = c.request_id
    left join core.entity x on x.table_name = c.table_name
    where c.id in (
      -- the record's own changes
      select a.id from audit.change a where a.table_name = e.table_name and a.row_id = p_id
      union all
      -- a task's helpers, added and taken off
      select a.id from audit.change a join work.task_helper h on h.id = a.row_id
      where e.table_name = 'work.task' and a.table_name = 'work.task_helper' and h.task_id = p_id
      union all
      -- the record's timeline notes, added and changed — the flag note among them, with its text
      select a.id from audit.change a join core.note n on n.id = a.row_id
      where a.table_name = 'core.note' and n.entity_table = e.table_name and n.entity_id = p_id
      union all
      -- the reader's own follow-ups on the record: their reminders, never anyone else's
      select a.id from audit.change a
      join core.reminder r on r.id = a.row_id
      join my.note n on n.id = r.note_id
      where a.table_name = 'core.reminder' and r.person_id = me
        and n.about_table = e.table_name and n.about_id = p_id)), '[]'::jsonb);
end
$$;
