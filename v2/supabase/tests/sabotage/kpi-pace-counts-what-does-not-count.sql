-- Sabotage: kpi-pace-counts-what-does-not-count
-- Breaks: sql:ACH-17
-- Expect: every reader leaves out the one that does not count
-- KPI pace counts an achievement someone took out of the KPIs, while the other readers leave it out.
create or replace function perf.kpi_pace(p_month date DEFAULT NULL::date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
  today date := core.riyadh_today();
  m date := pg_catalog.date_trunc('month', coalesce(p_month, today)::timestamp)::date;
  m_end date := (m + interval '1 month' - interval '1 day')::date;
  total int := perf.working_days(m, m_end);
  passed int := case when today < m then 0 else perf.working_days(m, least(today, m_end)) end;
  share numeric := case when total > 0 then passed::numeric / total else 0 end;
  rows jsonb;
  hidden int;
begin
  with ach as (
    select a.plan_id, a.category_id, ac.parent_id, a.happened_on, a.deal_value,
           coalesce(a.project_id, tk.project_id) as project_id
    from perf.achievement a
    join perf.achievement_category ac on ac.id = a.category_id
    left join work.task tk on tk.id = a.source_task_id and tk.deleted_at is null
    where a.deleted_at is null and not a.draft  and a.happened_on >= m and a.happened_on <= m_end
  ),
  tgt as (
    select t.id, t.plan_id, t.category_id, t.target_count, t.target_value, c.code, c.name_en, c.name_ar, c.sort,
           c.kpi_source, c.kpi_unit, c.kpi_direction, p.department_id, d.name_en as department_en, d.name_ar as department_ar
    from perf.target t
    join perf.plan p on p.id = t.plan_id and p.deleted_at is null and p.status <> 'draft'
    join perf.achievement_category c on c.id = t.category_id and c.scope <> 'personal' and not c.kpi_hidden
    join core.department d on d.id = p.department_id
    where t.deleted_at is null and t.month = m and perf.sees_department(me, p.department_id)
  ),
  kpi as (
    select t.*, x.measure, x.target,
           (select case x.measure when 'count' then pg_catalog.count(*)::numeric
                                  else coalesce(pg_catalog.sum(a.deal_value), 0) end
            from ach a
            where a.plan_id = t.plan_id and (a.category_id = t.category_id or a.parent_id = t.category_id)) as actual
    from tgt t
    cross join lateral (
      select 'count'::text as measure, t.target_count::numeric as target
      where t.kpi_source = 'counted' and (t.target_count > 0 or t.target_value is null)
      union all
      select case t.kpi_source when 'typed' then 'typed' else 'value' end, t.target_value where t.target_value is not null
    ) x
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', k.id::text || ':' || k.measure, 'target_id', k.id, 'plan_id', k.plan_id, 'category_id', k.category_id,
      'code', k.code, 'name_en', k.name_en, 'name_ar', k.name_ar, 'measure', k.measure,
      'department_id', k.department_id, 'department_en', k.department_en, 'department_ar', k.department_ar,
      'target', k.target, 'actual', case k.measure when 'typed' then f.actual else k.actual end,
      'pace', case k.measure when 'typed' then f.pace else perf.pace_pct(k.actual, k.target, share) end,
      'status', case k.measure when 'typed' then f.status
                               else perf.pace_status(perf.pace_pct(k.actual, k.target, share), k.target, share) end,
      'unit', case k.measure when 'typed' then k.kpi_unit end,
      'direction', case k.measure when 'typed' then k.kpi_direction end,
      'result', case when k.measure = 'typed' then (
        select pg_catalog.jsonb_build_object('id', r.id, 'version', r.version, 'value', r.value, 'as_of', r.as_of,
                                             'final', r.figure_state = 'final', 'note', r.note)
        from perf.kpi_reading r where r.category_id = k.category_id and r.month = m and r.deleted_at is null) end,
      'can_type', k.measure = 'typed' and m <= today and perf.may_type_result(me, k.plan_id, k.category_id),
      'reason_needed', k.measure = 'typed' and perf.kpi_result_needs_reason(k.plan_id, m),
      'responsible', (
        select pg_catalog.jsonb_build_object(
          'id', x.id, 'full_name_en', x.full_name_en, 'full_name_ar', x.full_name_ar, 'nickname_en', x.nickname_en,
          'display_name_en', pr.display_name_en, 'display_name_ar', pr.display_name_ar)
        from perf.kpi_responsible r
        join core.person x on x.id = r.person_id
        left join core.person_profile pr on pr.person_id = x.id
        where r.plan_id = k.plan_id and r.category_id = k.category_id and r.deleted_at is null),
      'daily', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('day', g.day, 'value', g.value) order by g.day)
        from (select a.happened_on as day,
                     case k.measure when 'count' then pg_catalog.count(*)::numeric
                                    else coalesce(pg_catalog.sum(a.deal_value), 0) end as value
              from ach a
              where k.measure <> 'typed' and a.plan_id = k.plan_id and (a.category_id = k.category_id or a.parent_id = k.category_id)
              group by a.happened_on) g), '[]'::jsonb),
      'initiatives', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', g.id, 'name', g.name, 'count', g.n)
                                    order by g.n desc, g.name)
        from (select pj.id, pj.name, pg_catalog.count(*)::int as n
              from ach a
              join work.project pj on pj.id = a.project_id and pj.deleted_at is null
              where k.measure <> 'typed' and a.plan_id = k.plan_id and (a.category_id = k.category_id or a.parent_id = k.category_id)
                and work.sees_department(me, pj.department_id)
              group by pj.id, pj.name) g), '[]'::jsonb))
      order by k.department_en, k.sort, k.code, k.measure), '[]'::jsonb)
  into rows
  from kpi k
  left join lateral perf.typed_figure(array[k.category_id], m, m) f on k.measure = 'typed';

  -- the month's targets that sit in a draft plan: not KPIs yet, and said so on the page
  select pg_catalog.count(*)::int into hidden
  from perf.target t
  join perf.plan p on p.id = t.plan_id and p.deleted_at is null and p.status = 'draft'
  join perf.achievement_category c on c.id = t.category_id and c.scope <> 'personal'
  where t.deleted_at is null and t.month = m and perf.sees_department(me, p.department_id);

  return pg_catalog.jsonb_build_object(
    'month', m, 'today', today, 'working_days', total, 'days_passed', passed, 'share', pg_catalog.round(share, 4),
    'bands', perf.pace_bands(),
    'years', (select pg_catalog.jsonb_agg(pg_catalog.date_part('year', today)::int - b order by b desc)
              from pg_catalog.generate_series(0, (core.setting_at('perf.years_back', null, today) ->> 'kpis')::int) b),
    'can_edit', authz.level('settings.performance') = 'full',
    'can_see_projects', authz.level('projects') <> 'none',
    'draft_hidden', hidden,
    'days', (
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'day', d::date, 'working', not core.is_weekend(d::date),
        'share', case when total > 0 then pg_catalog.round(perf.working_days(m, d::date)::numeric / total, 4) else 0 end)
        order by d)
      from pg_catalog.generate_series(m::timestamp, m_end::timestamp, interval '1 day') d),
    'counts', pg_catalog.jsonb_build_object(
      'on_track', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(rows) r where r ->> 'status' = 'on_track'),
      'at_risk', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(rows) r where r ->> 'status' = 'at_risk'),
      'behind', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(rows) r where r ->> 'status' = 'behind')),
    'rows', rows);
end
$$;
