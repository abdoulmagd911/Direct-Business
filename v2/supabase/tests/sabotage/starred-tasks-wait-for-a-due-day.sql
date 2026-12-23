-- Sabotage: starred-tasks-wait-for-a-due-day
-- Breaks: sql:STAR-01
-- Expect: a starred task is on the Today list undated or due in 20 days
-- The Architect's 1 Nov reading undone: the Today list keeps only tasks due within 7 days, starred or not.
create or replace function my.my_tasks(p_person uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', t.id, 'number', t.number, 'title', t.title, 'due_on', t.due_on, 'partner_id', p.id,
           'partner_name', p.trade_name_en, 'client', p.trade_name_en, 'project_id', t.project_id, 'status_id', t.status_id,
           'starred', t.starred,
           'open_action_items', (select pg_catalog.count(*)::int from work.action_item a
                                  where a.task_id = t.id and a.deleted_at is null and a.done_on is null),
           'role', case when t.owner_id = p_person then 'owner' else 'helper' end,
           'group', case when t.owner_id is distinct from p_person then 'helping'
                         when t.due_on < d.today then 'overdue' when t.due_on = d.today then 'today' else 'next' end,
           'carried_over', my.carry_count(p_person, 'work.task', t.id),
           'type', ty.key, 'type_en', ty.name_en, 'type_ar', ty.name_ar)
           order by t.owner_id is distinct from p_person, t.due_on, t.number), '[]'::jsonb)
  from (select core.riyadh_today() as today,
               (core.setting_at('work.today_ahead_days', null, core.riyadh_today()) #>> '{}')::int as ahead) d
  -- V661 (the Architect, 1 Nov): a starred task is on the Today list whatever its due day, undated included
  join work.task t on t.deleted_at is null and t.closed_at is null
                  and ((t.due_on is not null and t.due_on <= d.today + d.ahead))
                  and (t.owner_id = p_person
                       or exists (select 1 from work.task_helper h
                                  where h.task_id = t.id and h.person_id = p_person and h.deleted_at is null))
  left join partner.partner p on p.id = t.partner_id and authz.can_see_as(p_person, 'partner.partner', p.id)
  left join work.task_type ty on ty.id = t.type_id
  -- Landing 34b: a task whose status means done or cancelled is not current, whatever its closed stamp says
  join work.task_status st on st.id = t.status_id and st.meaning not in ('done', 'cancelled')
  where not work.task_is_past(t)
$$;
