-- Sabotage: a-report-waits-on-everyone
-- Breaks: sql:RPT-03
-- Expect: the quarter that is over waits on its Responsible, not the month still running
-- A draft that is over waits on everyone who writes reports (V717).
create or replace function overview.waits(p_rows int default 5) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('overview', 'view');
  today date := core.riyadh_today();
begin
  return (
    with w as (
      select case a.step when 'self' then 'appraisal_self' else 'appraisal_acknowledge' end as kind,
             'appraisal' as entity, a.id, c.name as title, null::uuid as who, null::date as on_day, a.updated_at as at
      from appraisal.appraisal a join appraisal.cycle c on c.id = a.cycle_id
      where a.deleted_at is null and a.person_id = me and a.step in ('self', 'calibration')
        and authz.level('appraisal') >= 'view'::core.level
      union all
      select case a.step when 'draft' then 'appraisal_start' when 'manager_review' then 'appraisal_review'
                         else 'appraisal_lock' end,
             'appraisal', a.id, c.name, a.person_id, null, a.updated_at
      from appraisal.appraisal a join appraisal.cycle c on c.id = a.cycle_id
      where a.deleted_at is null and a.evaluator_id = me and a.step in ('draft', 'manager_review', 'acknowledged')
        and authz.level('appraisal') >= 'view'::core.level
      union all
      select 'task_raised', 'task', t.id, t.title, t.escalated_by, t.due_on, t.escalated_at
      from work.task t
      where t.escalated and t.escalated_to = me and t.deleted_at is null
        and work.row_level('work.task', t.id, me) >= 'view'::core.level
      union all
      select 'question', e.key, q.entity_id, work.comment_record_label(q.entity_table, q.entity_id), q.created_by,
             core.riyadh_day(q.created_at), q.created_at
      from core.comment q join core.entity e on e.table_name = q.entity_table and e.active
      where q.asked_to = me and q.question_open and q.deleted_at is null
        and authz.can_see_as(me, q.entity_table, q.entity_id)
      union all
      select 'project_start', 'project', p.id, p.name, null, p.start_on, p.created_at
      from work.project p join work.project_status s on s.id = p.status_id
      where p.owner_id = me and p.deleted_at is null and s.category = 'planned' and p.start_on <= today
        and authz.level('projects') >= 'view'::core.level
      union all
      -- a report whose period is over, still a draft: its Responsible issues it (Landing 79)
      select 'report_issue', 'report', r.id, coalesce(k.name_en, ''), null, r.due_on, r.created_at
      from report.report r join report.kind k on k.id = r.kind_id
      where r.status = 'draft' and r.deleted_at is null and r.period_end < today
        and report.can_write()
    ), n as (
      select w.*, pg_catalog.row_number() over (order by w.on_day nulls last, w.at, w.id) as o from w
    )
    select pg_catalog.jsonb_build_object(
      'total', (select pg_catalog.count(*)::int from n),
      'rows', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'kind', n.kind, 'entity', n.entity, 'id', n.id, 'title', n.title, 'on', n.on_day,
            'who_en', p.full_name_en, 'who_ar', p.full_name_ar,
            'report', case when n.kind = 'report_issue' then report.head(n.id) end) order by n.o)
        from n left join core.person p on p.id = n.who
        where n.o <= least(greatest(coalesce(p_rows, 5), 1), 20)), '[]'::jsonb)));
end
$$;
