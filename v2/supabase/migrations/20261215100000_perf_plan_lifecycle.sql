-- Landing 60 — KPI plans work (owner's yes, 15 Dec 2026; V632 Stage 5 / P5-5 "Plan editor", V449 pace bands).
--
-- Until now a plan was made `draft` and stayed `draft` for ever: no function changed its status and nothing read it,
-- so a draft counted in KPI pace exactly like a plan in force. This migration gives the status its meaning and its
-- door, and shows who is Responsible on the plan screen:
--
--   draft   the plan is being set up: its targets are edited, but it does not count in KPI pace;
--   active  the plan in force: its targets are the KPIs and count in KPI pace;
--   closed  the year is over: it keeps its numbers (still read by KPI pace, so a past month shows what it was).
--
-- Allowed moves: draft → active, active → closed, closed → active (a year closed by mistake). Admins only (Full on
-- Settings → Performance, like every plan edit). Logging an achievement is unchanged: it still goes to the plan of
-- the year whatever its status (past work lands on closed years' plans and the owner's 2024 and 2025 plans stay
-- draft until someone decides otherwise) — only KPI pace reads the status.
--
-- Also here: a personal category (a person's own credit, V99-personal) cannot carry a department target and is
-- never a KPI in pace (it would have counted toward the department's pace); and the plan screen's read of who is
-- Responsible for each KPI of the plan.
-- Forward-only (V103). No existing row changes; no money touched.

-- ================================================================ the status door
create function perf.plan_set_status(p_id uuid, p_status text, p_version int default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.performance', 'full');
  pl perf.plan;
  req uuid;
begin
  if p_status is null or p_status not in ('draft', 'active', 'closed') then
    raise exception using errcode = 'P0001', message = 'plan.status_invalid', detail = coalesce(p_status, '');
  end if;
  select * into pl from perf.plan p where p.id = p_id and p.deleted_at is null for update;
  if pl.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  perform core.check_version('perf.plan', p_id, p_version, array['status']);
  if not ((pl.status = 'draft' and p_status = 'active')
          or (pl.status = 'active' and p_status = 'closed')
          or (pl.status = 'closed' and p_status = 'active')) then
    raise exception using errcode = 'P0001', message = 'plan.status_invalid',
      detail = pl.status || ' > ' || p_status;
  end if;
  req := audit.begin('ui', case p_status when 'active' then case when pl.status = 'closed' then 'plan.reopened'
                                                             else 'plan.activated' end
                                         else 'plan.closed' end,
                     pg_catalog.jsonb_build_object('plan', p_id, 'year', pl.year, 'from', pl.status));
  update perf.plan x set
    status = p_status,
    activated_at = case when p_status = 'active' and pl.status = 'draft' then pg_catalog.now() else x.activated_at end,
    closed_at = case when p_status = 'closed' then pg_catalog.now() else null end
  where x.id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'status', p_status,
    'version', (select x.version from perf.plan x where x.id = p_id), 'request_id', req);
end
$$;

create function api.plan_set_status(p_id uuid, p_status text, p_version int default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select perf.plan_set_status(p_id, p_status, p_version) $$;

-- ================================================================ who is Responsible, for the plan screen
-- One row per KPI of the plan that has someone Responsible: the category and the person.
create function perf.plan_responsibles(p_plan uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
begin
  if not exists (select 1 from perf.plan p where p.id = p_plan and p.deleted_at is null
                 and perf.sees_department(me, p.department_id)) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('category_id', r.category_id, 'person_id', r.person_id)
                                order by r.created_at)
    from perf.kpi_responsible r
    where r.plan_id = p_plan and r.deleted_at is null), '[]'::jsonb);
end
$$;

create function api.plan_responsibles(p_plan uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select perf.plan_responsibles(p_plan) $$;

-- ================================================================ a personal category is never a department KPI
create or replace function perf.target_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  yr int;
begin
  if tg_op = 'INSERT' or new.category_id is distinct from old.category_id
     or new.plan_id is distinct from old.plan_id or new.month is distinct from old.month then
    select p.year into yr from perf.plan p where p.id = new.plan_id and p.deleted_at is null;
    if yr is null or pg_catalog.date_part('year', new.month)::int <> yr then
      raise exception using errcode = 'P0001', message = 'target.invalid', detail = new.month::text;
    end if;
    if not exists (select 1 from perf.achievement_category c
                   where c.id = new.category_id and c.plan_id = new.plan_id and c.deleted_at is null) then
      raise exception using errcode = 'P0001', message = 'target.category_invalid';
    end if;
    if exists (select 1 from perf.achievement_category c where c.id = new.category_id and c.scope = 'personal') then
      raise exception using errcode = 'P0001', message = 'target.category_personal';
    end if;
  end if;
  return new;
end
$$;

-- ================================================================ KPI pace reads the status
-- The same function as Landing 54's, with two differences: a draft plan's targets are not KPIs (the answer says how
-- many it left out, `draft_hidden`, so the page can say why a month looks empty), and a personal category is never
-- one. Everything else — bands, curve, counts, initiatives — is unchanged.
create or replace function perf.kpi_pace(p_month date default null) returns jsonb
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
    where a.deleted_at is null and not a.draft and a.happened_on >= m and a.happened_on <= m_end
  ),
  tgt as (
    select t.id, t.plan_id, t.category_id, t.target_count, t.target_value, c.code, c.name_en, c.name_ar, c.sort,
           p.department_id, d.name_en as department_en, d.name_ar as department_ar
    from perf.target t
    join perf.plan p on p.id = t.plan_id and p.deleted_at is null and p.status <> 'draft'
    join perf.achievement_category c on c.id = t.category_id and c.scope <> 'personal'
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
      where t.target_count > 0 or t.target_value is null
      union all
      select 'value', t.target_value where t.target_value is not null
    ) x
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', k.id::text || ':' || k.measure, 'target_id', k.id, 'plan_id', k.plan_id, 'category_id', k.category_id,
      'code', k.code, 'name_en', k.name_en, 'name_ar', k.name_ar, 'measure', k.measure,
      'department_id', k.department_id, 'department_en', k.department_en, 'department_ar', k.department_ar,
      'target', k.target, 'actual', k.actual,
      'pace', perf.pace_pct(k.actual, k.target, share),
      'status', perf.pace_status(perf.pace_pct(k.actual, k.target, share), k.target, share),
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
              where a.plan_id = k.plan_id and (a.category_id = k.category_id or a.parent_id = k.category_id)
              group by a.happened_on) g), '[]'::jsonb),
      'initiatives', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', g.id, 'name', g.name, 'count', g.n)
                                    order by g.n desc, g.name)
        from (select pj.id, pj.name, pg_catalog.count(*)::int as n
              from ach a
              join work.project pj on pj.id = a.project_id and pj.deleted_at is null
              where a.plan_id = k.plan_id and (a.category_id = k.category_id or a.parent_id = k.category_id)
                and work.sees_department(me, pj.department_id)
              group by pj.id, pj.name) g), '[]'::jsonb))
      order by k.department_en, k.sort, k.code, k.measure), '[]'::jsonb)
  into rows
  from kpi k;

  -- the month's targets that sit in a draft plan: not KPIs yet, and said so on the page
  select pg_catalog.count(*)::int into hidden
  from perf.target t
  join perf.plan p on p.id = t.plan_id and p.deleted_at is null and p.status = 'draft'
  join perf.achievement_category c on c.id = t.category_id and c.scope <> 'personal'
  where t.deleted_at is null and t.month = m and perf.sees_department(me, p.department_id);

  return pg_catalog.jsonb_build_object(
    'month', m, 'today', today, 'working_days', total, 'days_passed', passed, 'share', pg_catalog.round(share, 4),
    'bands', perf.pace_bands(),
    'years', pg_catalog.jsonb_build_array(pg_catalog.date_part('year', today)::int - 2,
                                           pg_catalog.date_part('year', today)::int - 1,
                                           pg_catalog.date_part('year', today)::int),
    'can_edit', authz.level('settings.performance') = 'full',
    'can_see_projects', authz.level('projects') <> 'none',
    'draft_hidden', hidden,
    'days', (
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'day', d::date, 'working', pg_catalog.date_part('dow', d) not in (5, 6),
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

grant execute on function perf.plan_set_status(uuid, text, int), perf.plan_responsibles(uuid) to authenticated;
grant execute on function api.plan_set_status(uuid, text, int), api.plan_responsibles(uuid) to authenticated;
