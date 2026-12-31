-- Career and Vision say an appraisal's step by the name its cycle gave it (tracker row 182; V891). Forward-only (V103);
-- two reads get one more field each, step_name; nothing else in them changes.

create function appraisal.step_name(p_cycle uuid, p_step text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('title_en', s.x -> 'title_en', 'title_ar', s.x -> 'title_ar')
  from pg_catalog.jsonb_array_elements(appraisal.steps_of(p_cycle)) as s(x)
  where s.x ->> 'step' = p_step
$$;
revoke all on function appraisal.step_name(uuid, text) from public;

create or replace function perf.vision_board()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      select a.id, a.step, c.id as cycle_id, c.name, c.starts_on into ap
      from appraisal.appraisal a
      join appraisal.cycle c on c.id = a.cycle_id and c.deleted_at is null
      where a.person_id = me and a.deleted_at is null
      order by (today between c.starts_on and c.ends_on) desc, c.starts_on desc
      limit 1;
      ev := perf.appraisal_evidence(me, coalesce(ap.starts_on, today));
      if ap.id is not null then
        nodes := appraisal.compute(ap.id, 'self') -> 'nodes';
      end if;
      -- the items with a target, as the template reads: section, then group, then item
      a_appraisal := pg_catalog.jsonb_build_object(
        'allowed', true, 'id', ap.id, 'step', ap.step, 'step_name', appraisal.step_name(ap.cycle_id, ap.step),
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
$function$;

create or replace function perf.career_view(p_person uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.require('career', 'own');
  who uuid := coalesce(p_person, me);
  per core.person;
  blocks jsonb;
  most jsonb;
  cycles jsonb := '[]'::jsonb;
  strengths jsonb;
  best appraisal.appraisal;
  best_cycle text;
  best_start date;
  best_nodes jsonb;
  total int;
  r record;
  a appraisal.appraisal;
  scored jsonb;
  ev jsonb;
  res jsonb;
  strong numeric;
begin
  perform authz.require('appraisal', 'own');
  select * into per from core.person p where p.id = who and p.deleted_at is null;
  if per.id is null or not (who = me or authz.reports_to(who) or authz.is_admin()) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;

  select coalesce(pg_catalog.jsonb_agg(e.v - 'shown' order by e.ord), '[]'::jsonb) into blocks
  from pg_catalog.jsonb_array_elements(
    coalesce(core.setting_at('career.view', per.department_id, core.riyadh_today()), '[]'::jsonb)) with ordinality e(v, ord)
  where (e.v ->> 'shown')::boolean;
  select coalesce(pg_catalog.jsonb_object_agg(x.k, x.n), '{}'::jsonb) into most
  from (select b ->> 'type' as k, pg_catalog.max((b ->> 'rows')::int) as n
        from pg_catalog.jsonb_array_elements(blocks) b group by 1) x;

  select pg_catalog.count(*)::int into total
  from appraisal.appraisal x join appraisal.cycle c on c.id = x.cycle_id and c.deleted_at is null
  where x.person_id = who and x.deleted_at is null;

  -- ------------------------------------------------------------------ the cycles, the newest first
  for r in
    select x.id, c.id as cycle_id, c.name, c.starts_on, c.ends_on, c.pass_mark
    from appraisal.appraisal x join appraisal.cycle c on c.id = x.cycle_id and c.deleted_at is null
    where x.person_id = who and x.deleted_at is null
    order by c.starts_on desc, c.name desc
  loop
    select * into a from appraisal.appraisal x where x.id = r.id;
    res := null;
    scored := null;
    if perf.career_result_shown(a) then
      scored := appraisal.compute(a.id, 'manager');
      if a.step = 'locked' then
        res := pg_catalog.jsonb_build_object('pct', a.final_pct_locked, 'grade', a.grade_locked,
                 'passed', a.final_pct_locked >= r.pass_mark);
      elsif (scored ->> 'missing')::int = 0 and scored ->> 'final_pct' is not null then
        res := pg_catalog.jsonb_build_object('pct', scored -> 'final_pct', 'grade', scored -> 'grade',
                 'passed', (scored ->> 'final_pct')::numeric >= r.pass_mark);
      end if;
      if res is not null and best.id is null then
        best := a;
        best_cycle := r.name;
        best_start := r.starts_on;
        best_nodes := scored -> 'nodes';
      end if;
    end if;
    if pg_catalog.jsonb_array_length(cycles) < coalesce((most ->> 'cycles')::int, (most ->> 'company_kpis')::int) then
      ev := case when most ? 'cycles' then perf.appraisal_evidence(who, r.starts_on) end;
      cycles := cycles || pg_catalog.jsonb_build_object(
        'id', a.id, 'name', r.name, 'starts_on', r.starts_on, 'ends_on', r.ends_on, 'step', a.step,
        'step_name', appraisal.step_name(a.cycle_id, a.step), 'result', res,
        'counted', (ev -> 'totals' ->> 'counted')::int, 'evidence_from', ev -> 'cycle' -> 'start',
        -- the company's figures, entered once for everyone and scored as each cycle scores them
        'company_kpis', case when most ? 'company_kpis' then coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'title_en', k.title_en,
                   'title_ar', k.title_ar, 'unit', k.unit, 'scoring', k.scoring, 'rating_max', k.rating_max,
                   'target', k.target, 'actual', k.actual, 'pct', k.pct) order by k.at)
          from (
            select n.id, n.title_en, n.title_ar, n.unit, n.scoring, n.rating_max, i.v -> 'target' as target,
                   i.v -> 'actual' as actual,
                   case when pg_catalog.jsonb_typeof(i.v -> 'actual') = 'number' then i.v -> 'pct' end as pct,
                   pg_catalog.row_number() over (order by coalesce(g.sort, p.sort), p.sort, n.sort, n.code) as at
            from pg_catalog.jsonb_array_elements(coalesce(scored, appraisal.compute(a.id, 'self')) -> 'nodes') i(v)
            join appraisal.cycle_node n on n.id = (i.v ->> 'id')::uuid
            left join appraisal.cycle_node p on p.id = n.parent_id
            left join appraisal.cycle_node g on g.id = p.parent_id
            where n.kind = 'item' and n.source = 'corporate') k
          where k.at <= (most ->> 'company_kpis')::int), '[]'::jsonb) end);
    end if;
  end loop;

  -- ------------------------------------------------------------------ the strength points
  if most ? 'strengths' and best.id is not null then
    strong := (core.setting_at('career.strength_from_pct', per.department_id, core.riyadh_today()) #>> '{}')::numeric;
    ev := perf.appraisal_evidence(who, best_start);
    with item as (
      select n.id, n.code, n.title_en, n.title_ar, n.unit, n.scoring, n.direction, n.rating_max, i.v -> 'target' as target,
             i.v -> 'actual' as actual, (i.v ->> 'pct')::numeric as pct, p.code as parent_code,
             pg_catalog.row_number() over (order by (i.v ->> 'pct')::numeric desc, n.weight desc, n.sort, n.code) as at
      from pg_catalog.jsonb_array_elements(best_nodes) i(v)
      join appraisal.cycle_node n on n.id = (i.v ->> 'id')::uuid
      left join appraisal.cycle_node p on p.id = n.parent_id
      where n.kind = 'item' and n.source <> 'corporate'
        and pg_catalog.jsonb_typeof(i.v -> 'actual') = 'number' and (i.v ->> 'pct')::numeric >= strong
    ),
    kept as (select * from item where item.at <= (most ->> 'strengths')::int),
    ach as (
      select e.v, e.ord, e.v ->> 'section' as section
      from pg_catalog.jsonb_array_elements(ev -> 'achievements') with ordinality e(v, ord)
      where (e.v ->> 'counted')::boolean and (e.v ->> 'linkable')::boolean and e.v ->> 'section' is not null
    ),
    -- an achievement stands under one strength: the item it names first, then the highest scored of its group
    claimed as (
      select distinct on (ach.ord) ach.ord, ach.v, kept.id
      from ach join kept on pg_catalog.upper(ach.section) in (pg_catalog.upper(kept.code), pg_catalog.upper(kept.parent_code))
      order by ach.ord, (pg_catalog.upper(ach.section) = pg_catalog.upper(kept.code)) desc, kept.at
    ),
    proof as (select distinct on (claimed.id) claimed.id, claimed.v from claimed order by claimed.id, claimed.ord)
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'title_en', k.title_en,
             'title_ar', k.title_ar, 'unit', k.unit, 'scoring', k.scoring, 'direction', k.direction,
             'rating_max', k.rating_max, 'target', k.target, 'actual', k.actual, 'pct', k.pct,
             'achievement', case when p.id is not null then pg_catalog.jsonb_build_object('id', p.v -> 'id',
               'number', p.v -> 'number', 'title', p.v -> 'title', 'happened_on', p.v -> 'happened_on') end)
             order by k.at), '[]'::jsonb)
    into strengths
    from kept k left join proof p on p.id = k.id;
  end if;

  return pg_catalog.jsonb_build_object(
    'person', pg_catalog.jsonb_build_object('id', per.id, 'full_name_en', per.full_name_en,
      'full_name_ar', per.full_name_ar, 'me', per.id = me),
    'people', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id,
                 'full_name_en', x.full_name_en, 'full_name_ar', x.full_name_ar, 'me', x.id = me)
                 order by (x.id = me) desc, x.full_name_en), '[]'::jsonb)
               from core.person x
               where x.deleted_at is null and x.active and x.kind = 'staff'
                 and (x.id = me or x.manager_id = me or authz.is_admin())),
    'can_edit', authz.level('settings.performance') = 'full',
    'blocks', blocks, 'cycles_on_record', total, 'cycles', cycles,
    'strengths', strengths, 'strengths_cycle', best_cycle);
end
$function$;
