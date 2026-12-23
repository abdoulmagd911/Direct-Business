-- Sabotage: the-overviews-today-counts-a-colleagues-tasks
-- Breaks: sql:OVW-02
-- Expect: my day: one due, two open, one done today
-- My day counts the department's tasks (V712).
create or replace function overview.today(p_view text, p_rows int default 3) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := overview.check_view(p_view);
  today date := core.riyadh_today();
begin
  perform authz.require('tasks', 'view');
  return (
    with mine as materialized (
      select t.id, t.number, t.title, t.due_on, t.owner_id, t.partner_id, s.meaning, t.closed_at
      from work.task t join work.task_status s on s.id = t.status_id
      where t.deleted_at is null and s.meaning <> 'cancelled'
        and (s.meaning <> 'done' or core.riyadh_day(t.closed_at) = today)
        and true
        and not work.task_is_past(t)
        and work.row_level('work.task', t.id, me) >= 'view'::core.level
    )
    select pg_catalog.jsonb_build_object(
      'due_today', (select pg_catalog.count(*)::int from mine m where m.meaning <> 'done' and m.due_on = today),
      'overdue', (select pg_catalog.count(*)::int from mine m where m.meaning <> 'done' and m.due_on < today),
      'open', (select pg_catalog.count(*)::int from mine m where m.meaning <> 'done'),
      'done_today', (select pg_catalog.count(*)::int from mine m where m.meaning = 'done'),
      'rows', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'id', x.id, 'number', x.number, 'title', x.title, 'due_on', x.due_on, 'overdue', x.due_on < today,
            'owner_en', o.full_name_en, 'owner_ar', o.full_name_ar,
            'partner_en', pt.trade_name_en, 'partner_ar', pt.trade_name_ar) order by x.n)
        from (select m.*, pg_catalog.row_number() over (order by (m.due_on = today) desc, m.due_on, m.number) as n
              from mine m where m.meaning <> 'done' and m.due_on <= today) x
        left join core.person o on o.id = x.owner_id
        left join partner.partner pt on pt.id = x.partner_id
        where x.n <= least(greatest(coalesce(p_rows, 3), 1), 20)), '[]'::jsonb)));
end
$$;
