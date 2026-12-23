-- Sabotage: the-vision-board-shows-the-managers-score
-- Breaks: sql:VBD-01
-- Expect: with the person's own figure, never the manager's
-- The person reads their manager's figures before calibration.
create or replace function perf.vision_board() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('vision', 'view');
  today date := core.riyadh_today();
  m date := pg_catalog.date_trunc('month', today::timestamp)::date;
  m_end date := (m + interval '1 month' - interval '1 day')::date;
  y int := pg_catalog.date_part('year', today)::int;
  dept uuid := (select p.department_id from core.person p where p.id = me);
  layout jsonb := perf.vision_layout(dept);
  -- what the shown rows ask for, and the longest list each kind of block asks for
  asks text[] := coalesce((select pg_catalog.array_agg(k) from (
    select c ->> 'type' as k from pg_catalog.jsonb_array_elements(layout) c
    union
    select b ->> 'type' from pg_catalog.jsonb_array_elements(layout) c, pg_catalog.jsonb_array_elements(c -> 'blocks') b) x), '{}');
  most jsonb := coalesce((select pg_catalog.jsonb_object_agg(x.k, x.n) from (
    select b ->> 'type' as k, pg_catalog.max((b ->> 'rows')::int) as n
    from pg_catalog.jsonb_array_elements(layout) c, pg_catalog.jsonb_array_elements(c -> 'blocks') b group by 1) x), '{}'::jsonb);
  sees_appraisal boolean := authz.level('appraisal') >= 'own';
  sees_tasks boolean := authz.level('tasks') <> 'none';
  sees_kpis boolean := authz.level('kpis') <> 'none';
  no jsonb := pg_catalog.jsonb_build_object('allowed', false);
  ap record;
  ev jsonb;
  nodes jsonb;
  pace jsonb;
  a_appraisal jsonb;
  a_tasks jsonb;
  a_achievements jsonb;
  a_plan jsonb;
  a_pace jsonb;
  a_year jsonb;
begin
  -- ------------------------------------------------------------------ the reader's own appraisal
  if asks && array['column_appraisal', 'personal_kpis', 'evidence'] then
    if not sees_appraisal then
      a_appraisal := no;
    else
      select a.id, a.step, c.name, c.starts_on into ap
      from appraisal.appraisal a
      join appraisal.cycle c on c.id = a.cycle_id and c.deleted_at is null
      where a.person_id = me and a.deleted_at is null
      order by (today between c.starts_on and c.ends_on) desc, c.starts_on desc
      limit 1;
      ev := perf.appraisal_evidence(me, coalesce(ap.starts_on, today));
      if ap.id is not null then
        nodes := appraisal.compute(ap.id, 'manager') -> 'nodes';
      end if;
      -- the items with a target, as the template reads: section, then group, then item
      a_appraisal := pg_catalog.jsonb_build_object(
        'allowed', true, 'id', ap.id, 'step', ap.step,
        'cycle', coalesce(ap.name, ev -> 'cycle' ->> 'label'),
        'counted', (ev -> 'totals' ->> 'counted')::int,
        'not_counted', (ev -> 'totals' ->> 'all')::int - (ev -> 'totals' ->> 'counted')::int,
        'kpis', coalesce((
          with n as (select e.n, e.ord, e.n ->> 'id' as id, e.n ->> 'parent_id' as parent
                     from pg_catalog.jsonb_array_elements(nodes) with ordinality e(n, ord)),
          k as (select i.n, pg_catalog.row_number() over (
                         order by pg_catalog.array_remove(array[g.ord, p.ord, i.ord], null)) as at
                from n i left join n p on p.id = i.parent left join n g on g.id = p.parent
                where i.n ->> 'kind' = 'item' and pg_catalog.jsonb_typeof(i.n -> 'target') = 'number')
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.n -> 'id', 'title_en', k.n -> 'title_en',
                   'title_ar', k.n -> 'title_ar', 'target', k.n -> 'target', 'actual', k.n -> 'actual',
                   'pct', case when pg_catalog.jsonb_typeof(k.n -> 'actual') = 'number' then k.n -> 'pct' end) order by k.at)
          from k where k.at <= coalesce((most ->> 'personal_kpis')::int, 0)), '[]'::jsonb));
    end if;
  end if;

  -- ------------------------------------------------------------------ the reader's own work
  if 'my_tasks' = any (asks) then
    a_tasks := case when not sees_tasks then no else (
      select pg_catalog.jsonb_build_object(
        'allowed', true,
        'open', pg_catalog.count(*) filter (where s.meaning in ('not_started', 'in_progress'))::int,
        'due_today', pg_catalog.count(*) filter (where s.meaning in ('not_started', 'in_progress') and t.due_on = today)::int,
        'done_month', pg_catalog.count(*) filter (where s.meaning = 'done'
                        and core.riyadh_day(t.closed_at) between m and m_end)::int)
      from work.task t
      join work.task_status s on s.id = t.status_id
      where t.deleted_at is null and work.in_my_work(t, me)
        and (s.meaning = 'done' or not work.task_is_past(t))) end;
  end if;
  if 'latest_achievements' = any (asks) then
    a_achievements := case when not sees_kpis then no else pg_catalog.jsonb_build_object(
      'allowed', true,
      'total', (select pg_catalog.count(*)::int from perf.achievement a
                where a.deleted_at is null and a.owner_id = me and not a.draft
                  and a.happened_on between pg_catalog.make_date(y, 1, 1) and pg_catalog.make_date(y, 12, 31)),
      'rows', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'number', x.number, 'title', x.title,
                 'happened_on', x.happened_on) order by x.happened_on desc, x.number desc)
        from (select a.id, a.number, a.title, a.happened_on from perf.achievement a
              where a.deleted_at is null and a.owner_id = me and not a.draft
                and a.happened_on between pg_catalog.make_date(y, 1, 1) and pg_catalog.make_date(y, 12, 31)
              order by a.happened_on desc, a.number desc limit (most ->> 'latest_achievements')::int) x), '[]'::jsonb)) end;
  end if;

  -- ------------------------------------------------------------------ the reader's department
  if 'column_department' = any (asks) then
    a_plan := case when not sees_kpis then no else coalesce((
      select pg_catalog.jsonb_build_object('allowed', true, 'year', p.year, 'status', p.status)
      from perf.plan p where p.department_id = dept and p.year = y and p.deleted_at is null),
      pg_catalog.jsonb_build_object('allowed', true, 'year', y, 'status', null)) end;
  end if;
  if 'kpi_pace' = any (asks) then
    if not sees_kpis then
      a_pace := no;
    else
      -- the same read as Reports → KPI pace, so the two can never disagree
      pace := perf.kpi_pace(null);
      a_pace := (
        select pg_catalog.jsonb_build_object(
          'allowed', true,
          'on_track', pg_catalog.count(*) filter (where r.n ->> 'status' = 'on_track')::int,
          'at_risk', pg_catalog.count(*) filter (where r.n ->> 'status' = 'at_risk')::int,
          'behind', pg_catalog.count(*) filter (where r.n ->> 'status' = 'behind')::int,
          'total', pg_catalog.count(*)::int,
          'rows', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r.n -> 'id',
                    'name_en', r.n -> 'name_en', 'name_ar', r.n -> 'name_ar', 'measure', r.n -> 'measure',
                    'pace', r.n -> 'pace', 'status', r.n -> 'status') order by r.at)
                    filter (where r.at <= (most ->> 'kpi_pace')::int), '[]'::jsonb))
        from (select e.n, pg_catalog.row_number() over (order by e.ord) as at
              from pg_catalog.jsonb_array_elements(pace -> 'rows') with ordinality e(n, ord)
              where e.n ->> 'department_id' = dept::text) r);
    end if;
  end if;
  if 'department_year' = any (asks) then
    a_year := pg_catalog.jsonb_build_object(
      'allowed', sees_kpis or sees_tasks,
      'achievements', case when sees_kpis then (
        select pg_catalog.count(*)::int from perf.achievement a
        where a.deleted_at is null and not a.draft and a.department_id = dept
          and a.happened_on between pg_catalog.make_date(y, 1, 1) and pg_catalog.make_date(y, 12, 31)) end,
      'tasks', case when sees_tasks then (
        select pg_catalog.jsonb_build_object(
          'open', pg_catalog.count(*) filter (where x.meaning <> 'done')::int,
          'done_month', pg_catalog.count(*) filter (where x.meaning = 'done')::int)
        from (
          select s.meaning, t.id
          from work.task t
          join work.task_status s on s.id = t.status_id
          where t.deleted_at is null and t.department_id = dept
            and ((s.meaning in ('not_started', 'in_progress') and not work.task_is_past(t))
                 or (s.meaning = 'done' and core.riyadh_day(t.closed_at) between m and m_end))
          offset 0) x
        where work.row_level('work.task', x.id, me) >= 'view') end);
  end if;

  return pg_catalog.jsonb_build_object(
    'month', m, 'today', today, 'columns', layout,
    'can_edit', authz.level('settings.performance') = 'full',
    'appraisal', a_appraisal, 'tasks', a_tasks, 'achievements', a_achievements,
    'plan', a_plan, 'pace', a_pace, 'year', a_year,
    'links', pg_catalog.jsonb_build_object('appraisal', sees_appraisal, 'tasks', sees_tasks,
      'kpi_pace', sees_kpis and authz.level('reports') <> 'none'));
end
$$;
