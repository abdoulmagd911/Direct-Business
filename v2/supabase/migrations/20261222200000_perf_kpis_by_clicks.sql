-- Landing 62e — department KPIs kept by clicks (the owner's orders of 22 Dec 2026; V670).
--
-- "Department KPIs run per calendar year, January to December, with a target per quarter and for the year … an admin
-- must be able to open a new year's plan (copy and edit, or blank), add, edit, remove and hide KPIs … all by clicks"
-- and "nothing is hard-coded". What a KPI is does not change (Landing 54): a plan's category with targets, its actual
-- read from the achievements logged, never stored. What this migration adds:
--
--   * the two figures that were fixed in a function become settings: the pace bands (On track from 90 %, At risk from
--     70 %) and how many KPIs one person may be Responsible for in a plan year (3);
--   * perf.plan_add — opens a department's plan for a year either blank (no category at all) or copied from a plan the
--     admin picks: its categories always, its targets (moved to the new year, month for month) and its Responsibles
--     when asked. The older perf.plan_open (copy the categories of the nearest year) stays as it is: logging an
--     achievement in a year with no plan still uses it;
--   * perf.target_period_set — a KPI's target for a quarter or for the year, spread over the months of the period
--     (a count evenly, the extra ones to the earlier months; a deal value to the halala, the remainder on the last
--     month). The month rows stay the one place a target is kept, so KPI pace reads what it always read, and a quarter
--     or a year is the sum of its months;
--   * a KPI can be hidden (kept with its targets and its Responsible, left out of KPI pace) and shown again, or removed
--     (its targets taken off with a reason, its Responsible cleared; the category stays for logging);
--   * perf.plan_kpis — the plan screen's read: every department category of the plan with its month targets, whether
--     it is hidden, who is Responsible, and how many KPIs each person holds in the plan's year;
--   * perf.plans also counts a plan's KPIs.
-- Forward-only (V103). No existing row changes; nothing is seeded; no money touched.

-- ================================================================ two fixed figures become settings
-- The registry sync that follows this migration registers both settings with these starting values; the fallback keeps
-- every reader right in between.
-- Both run past row-level security to read a setting, so each asks who is calling (SEC-02): a sign-in with no person
-- behind it is answered nothing; a person, and the database's own work (no sign-in at all), are answered.
create or replace function perf.pace_bands() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when auth.uid() is null or authz.me() is not null then
    coalesce(core.setting_at('perf.pace_bands', null, core.riyadh_today()),
             pg_catalog.jsonb_build_object('on_track', 90, 'at_risk', 70))
  end
$$;

create or replace function perf.kpi_responsible_max() returns int
language sql stable security definer set search_path = ''
as $$
  select case when auth.uid() is null or authz.me() is not null then
    coalesce((core.setting_at('perf.kpi_responsible_max', null, core.riyadh_today()) #>> '{}')::int, 3)
  end
$$;

-- ================================================================ a KPI can be hidden
alter table perf.achievement_category add column kpi_hidden boolean not null default false;
comment on column perf.achievement_category.kpi_hidden is
  'Landing 62e: the category''s KPI is kept with its targets and Responsible but left out of KPI pace until shown again.';

create function perf.kpi_hide(p_plan uuid, p_category uuid, p_hidden boolean) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.performance', 'full');
  cat perf.achievement_category;
  req uuid;
begin
  select * into cat from perf.achievement_category c
  where c.id = p_category and c.plan_id = p_plan and c.deleted_at is null for update;
  if cat.id is null or p_hidden is null then
    raise exception using errcode = 'P0001', message = 'target.category_invalid';
  end if;
  if cat.kpi_hidden = p_hidden then
    return pg_catalog.jsonb_build_object('hidden', p_hidden, 'request_id', null);
  end if;
  req := audit.begin('ui', case when p_hidden then 'kpi.hidden' else 'kpi.shown' end,
                     pg_catalog.jsonb_build_object('plan', p_plan, 'category', cat.code));
  update perf.achievement_category c set kpi_hidden = p_hidden where c.id = cat.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('hidden', p_hidden, 'request_id', req);
end
$$;

-- ================================================================ a KPI is removed
-- Every live target of the category in the plan is taken off with the reason, its Responsible is cleared and it is
-- no longer hidden. The category stays: achievements are still logged under it.
create function perf.kpi_remove(p_plan uuid, p_category uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.performance', 'full');
  why text := core.access_reason(p_reason);
  cat perf.achievement_category;
  req uuid;
  n int;
begin
  select * into cat from perf.achievement_category c
  where c.id = p_category and c.plan_id = p_plan and c.deleted_at is null for update;
  if cat.id is null then
    raise exception using errcode = 'P0001', message = 'target.category_invalid';
  end if;
  req := audit.begin('ui', 'kpi.removed', pg_catalog.jsonb_build_object('plan', p_plan, 'category', cat.code), why);
  update perf.target t set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = why, version = version + 1
  where t.plan_id = p_plan and t.category_id = cat.id and t.deleted_at is null;
  get diagnostics n = row_count;
  update perf.kpi_responsible r set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'KPI removed'
  where r.plan_id = p_plan and r.category_id = cat.id and r.deleted_at is null;
  update perf.achievement_category c set kpi_hidden = false where c.id = cat.id and c.kpi_hidden;
  perform audit.end();
  return pg_catalog.jsonb_build_object('removed', n, 'request_id', req);
end
$$;

-- ================================================================ a target for a quarter, or for the year
-- p_values: 'count' (a whole number, 0 or more) and/or 'value' (a deal-value total, or null for none; only on a
-- category that carries a deal value). A key that is not sent leaves that figure of every month as it is.
create function perf.target_period_set(p_plan uuid, p_category uuid, p_period text, p_values jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.performance', 'full');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  pl perf.plan;
  cat perf.achievement_category;
  first_m int;
  n int;
  cnt int;
  val numeric(14,2);
  each_val numeric(14,2);
  i int;
  m date;
  cur perf.target;
  new_cnt int;
  new_val numeric(14,2);
  changed int := 0;
  req uuid;
begin
  if exists (select 1 from pg_catalog.jsonb_object_keys(v) k where k not in ('count', 'value')) then
    raise exception using errcode = 'P0001', message = 'common.field_unknown',
      detail = (select pg_catalog.string_agg(k, ', ') from pg_catalog.jsonb_object_keys(v) k where k not in ('count', 'value'));
  end if;
  select * into pl from perf.plan p where p.id = p_plan and p.deleted_at is null;
  if pl.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  select * into cat from perf.achievement_category c
  where c.id = p_category and c.plan_id = p_plan and c.deleted_at is null;
  if cat.id is null then
    raise exception using errcode = 'P0001', message = 'target.category_invalid';
  end if;
  if not cat.active then
    raise exception using errcode = 'P0001', message = 'achievement.category_retired', detail = cat.code;
  end if;
  if cat.scope = 'personal' then
    raise exception using errcode = 'P0001', message = 'target.category_personal';
  end if;
  case p_period
    when 'q1' then first_m := 1; n := 3;
    when 'q2' then first_m := 4; n := 3;
    when 'q3' then first_m := 7; n := 3;
    when 'q4' then first_m := 10; n := 3;
    when 'year' then first_m := 1; n := 12;
    else raise exception using errcode = 'P0001', message = 'target.invalid', detail = coalesce(p_period, 'period');
  end case;
  if not (v ? 'count') and not (v ? 'value') then
    raise exception using errcode = 'P0001', message = 'target.invalid', detail = 'count';
  end if;
  if v ? 'count' then
    if pg_catalog.jsonb_typeof(v -> 'count') <> 'number' or (v ->> 'count') !~ '^[0-9]{1,7}$' then
      raise exception using errcode = 'P0001', message = 'target.invalid', detail = coalesce(v ->> 'count', 'count');
    end if;
    cnt := (v ->> 'count')::int;
  end if;
  if v ? 'value' and pg_catalog.jsonb_typeof(v -> 'value') <> 'null' then
    if pg_catalog.jsonb_typeof(v -> 'value') <> 'number' or (v ->> 'value') !~ '^[0-9]{1,11}(\.[0-9]{1,2})?$' then
      raise exception using errcode = 'P0001', message = 'target.invalid', detail = v ->> 'value';
    end if;
    if not cat.has_deal_value then
      raise exception using errcode = 'P0001', message = 'achievement.no_deal_value', detail = cat.code;
    end if;
    val := (v ->> 'value')::numeric(14,2);
    each_val := pg_catalog.trunc(val / n, 2);
  end if;
  req := audit.begin('ui', 'target.period_set',
                     pg_catalog.jsonb_build_object('category', cat.code, 'period', p_period, 'year', pl.year) || v);
  for i in 1 .. n loop
    m := pg_catalog.make_date(pl.year, first_m + i - 1, 1);
    select * into cur from perf.target t
    where t.plan_id = pl.id and t.category_id = cat.id and t.month = m and t.deleted_at is null for update;
    new_cnt := case when v ? 'count' then cnt / n + case when i <= cnt % n then 1 else 0 end
                    else coalesce(cur.target_count, 0) end;
    new_val := case when not (v ? 'value') then cur.target_value
                    when val is null then null
                    when i = n then val - each_val * (n - 1)
                    else each_val end;
    if cur.id is null then
      if new_cnt > 0 or new_val is not null then
        insert into perf.target (plan_id, category_id, month, target_count, target_value)
        values (pl.id, cat.id, m, new_cnt, new_val);
        changed := changed + 1;
      end if;
    elsif new_cnt = 0 and new_val is null then
      update perf.target t set deleted_at = pg_catalog.now(), deleted_by = me,
        delete_reason = 'Its quarter or year target was set to nothing', version = version + 1
      where t.id = cur.id;
      changed := changed + 1;
    elsif new_cnt <> cur.target_count or new_val is distinct from cur.target_value then
      update perf.target t set target_count = new_cnt, target_value = new_val where t.id = cur.id;
      changed := changed + 1;
    end if;
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('changed', changed, 'request_id', case when changed > 0 then req end);
end
$$;

-- ================================================================ a year's plan: blank, or copied from a chosen plan
-- p_with: 'targets' and 'responsibles' (true to copy them too). A blank plan (p_from null) has no category at all.
create function perf.plan_add(p_department uuid, p_year int, p_name text, p_from uuid, p_with jsonb default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.performance', 'full');
  w jsonb := coalesce(p_with, '{}'::jsonb);
  src perf.plan;
  pid uuid;
  req uuid;
  held uuid;
  n_cat int := 0;
  n_tgt int := 0;
  n_res int := 0;
begin
  if p_department is null or not exists (select 1 from core.department d where d.id = p_department and d.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if p_year is null or p_year < 2024 or p_year > pg_catalog.date_part('year', core.riyadh_today())::int + 1 then
    raise exception using errcode = 'P0001', message = 'plan.year_invalid', detail = coalesce(p_year::text, '');
  end if;
  if exists (select 1 from pg_catalog.jsonb_object_keys(w) k where k not in ('targets', 'responsibles')) then
    raise exception using errcode = 'P0001', message = 'common.field_unknown',
      detail = (select pg_catalog.string_agg(k, ', ') from pg_catalog.jsonb_object_keys(w) k where k not in ('targets', 'responsibles'));
  end if;
  held := perf.plan_of(p_department, p_year);
  if held is not null then
    raise exception using errcode = '23505', message = 'plan.year_taken', detail = held::text;
  end if;
  if p_from is not null then
    select * into src from perf.plan p
    where p.id = p_from and p.deleted_at is null and perf.sees_department(me, p.department_id);
    if src.id is null then
      raise exception using errcode = 'P0002', message = 'common.not_found';
    end if;
  end if;
  req := audit.begin('ui', 'plan.opened', pg_catalog.jsonb_build_object(
           'year', p_year, 'from', case when src.id is null then 'blank' else src.year::text end) || w);
  insert into perf.plan (department_id, year, name, copied_from_plan_id)
  values (p_department, p_year,
          coalesce(nullif(pg_catalog.btrim(p_name), ''),
                   (select d.name_en from core.department d where d.id = p_department) || ' ' || p_year),
          src.id)
  returning id into pid;
  if src.id is not null then
    insert into perf.achievement_category (plan_id, code, name_en, name_ar, is_money_link, has_deal_value, sets_prospect,
                                           required_ref_system_id, line_template_en, line_template_ar, sort, active,
                                           scope, appraisal_section_code, kpi_hidden)
    select pid, c.code, c.name_en, c.name_ar, c.is_money_link, c.has_deal_value, c.sets_prospect, c.required_ref_system_id,
           c.line_template_en, c.line_template_ar, c.sort, c.active, c.scope, c.appraisal_section_code, c.kpi_hidden
    from perf.achievement_category c where c.plan_id = src.id and c.deleted_at is null;
    get diagnostics n_cat = row_count;
    update perf.achievement_category n set parent_id = np.id
    from perf.achievement_category o
    join perf.achievement_category op on op.id = o.parent_id
    join perf.achievement_category np on np.plan_id = pid and np.code = op.code and np.deleted_at is null
    where o.plan_id = src.id and o.deleted_at is null and o.parent_id is not null
      and n.plan_id = pid and n.code = o.code and n.deleted_at is null;
    if coalesce((w ->> 'targets')::boolean, false) then
      insert into perf.target (plan_id, category_id, month, target_count, target_value)
      select pid, nc.id, pg_catalog.make_date(p_year, pg_catalog.date_part('month', t.month)::int, 1),
             t.target_count, t.target_value
      from perf.target t
      join perf.achievement_category oc on oc.id = t.category_id and oc.deleted_at is null and oc.scope <> 'personal'
      join perf.achievement_category nc on nc.plan_id = pid and nc.code = oc.code and nc.deleted_at is null
      where t.plan_id = src.id and t.deleted_at is null;
      get diagnostics n_tgt = row_count;
    end if;
    if coalesce((w ->> 'responsibles')::boolean, false) then
      insert into perf.kpi_responsible (plan_id, category_id, person_id)
      select pid, nc.id, r.person_id
      from perf.kpi_responsible r
      join perf.achievement_category oc on oc.id = r.category_id and oc.deleted_at is null
      join perf.achievement_category nc on nc.plan_id = pid and nc.code = oc.code and nc.deleted_at is null
      join core.person x on x.id = r.person_id and x.deleted_at is null and x.active and x.kind = 'staff'
      where r.plan_id = src.id and r.deleted_at is null;
      get diagnostics n_res = row_count;
    end if;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', pid, 'version', 1, 'categories', n_cat, 'targets', n_tgt,
                                       'responsibles', n_res, 'request_id', req);
end
$$;

-- ================================================================ the plan screen's read of its KPIs
create function perf.plan_kpis(p_plan uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
  pl perf.plan;
begin
  select * into pl from perf.plan p
  where p.id = p_plan and p.deleted_at is null and perf.sees_department(me, p.department_id);
  if pl.id is null then
    return null;
  end if;
  return pg_catalog.jsonb_build_object(
    'plan_id', pl.id, 'year', pl.year, 'status', pl.status,
    'max_responsible', perf.kpi_responsible_max(),
    'can_edit', authz.level('settings.performance') = 'full',
    'can_assign', authz.level('kpis') = 'full',
    'held', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('person_id', h.person_id, 'count', h.n))
      from (select r.person_id, pg_catalog.count(*)::int as n
            from perf.kpi_responsible r join perf.plan p on p.id = r.plan_id and p.deleted_at is null
            where r.deleted_at is null and p.year = pl.year
            group by r.person_id) h), '[]'::jsonb),
    'kpis', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'category_id', c.id, 'code', c.code, 'name_en', c.name_en, 'name_ar', c.name_ar,
          'parent_code', pc.code, 'has_deal_value', c.has_deal_value, 'active', c.active, 'hidden', c.kpi_hidden,
          'responsible', (select r.person_id from perf.kpi_responsible r
                          where r.plan_id = pl.id and r.category_id = c.id and r.deleted_at is null),
          'months', coalesce((
            select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                'id', t.id, 'month', pg_catalog.date_part('month', t.month)::int,
                'count', t.target_count, 'value', t.target_value, 'version', t.version) order by t.month)
            from perf.target t
            where t.plan_id = pl.id and t.category_id = c.id and t.deleted_at is null), '[]'::jsonb))
          order by coalesce(pc.sort, c.sort), coalesce(pc.code, c.code), c.parent_id nulls first, c.sort, c.code)
      from perf.achievement_category c
      left join perf.achievement_category pc on pc.id = c.parent_id
      where c.plan_id = pl.id and c.deleted_at is null and c.scope <> 'personal'), '[]'::jsonb));
end
$$;

-- ================================================================ the plans list also counts each plan's KPIs
create or replace function perf.plans(p_department uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
begin
  return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', p.id, 'department_id', p.department_id, 'year', p.year, 'name', p.name, 'status', p.status,
      'copied_from_plan_id', p.copied_from_plan_id, 'version', p.version,
      'categories', (select pg_catalog.count(*)::int from perf.achievement_category c
                     where c.plan_id = p.id and c.deleted_at is null),
      'kpis', (select pg_catalog.count(distinct t.category_id)::int from perf.target t
               join perf.achievement_category c on c.id = t.category_id and c.deleted_at is null and not c.kpi_hidden
               where t.plan_id = p.id and t.deleted_at is null)) order by p.year desc, p.name)
    from perf.plan p
    where p.deleted_at is null and perf.sees_department(me, p.department_id)
      and (p_department is null or p.department_id = p_department)), '[]'::jsonb);
end
$$;

-- ================================================================ KPI pace leaves a hidden KPI out
-- The same function as Landing 60's, with one difference: a hidden KPI is not read.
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

-- ================================================================ the Data API's doors (V124) and the grants
create function api.kpi_hide(p_plan uuid, p_category uuid, p_hidden boolean) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select perf.kpi_hide(p_plan, p_category, p_hidden) $$;
create function api.kpi_remove(p_plan uuid, p_category uuid, p_reason text) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select perf.kpi_remove(p_plan, p_category, p_reason) $$;
create function api.target_period_set(p_plan uuid, p_category uuid, p_period text, p_values jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select perf.target_period_set(p_plan, p_category, p_period, p_values) $$;
create function api.plan_add(p_department uuid, p_year int, p_name text, p_from uuid, p_with jsonb default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select perf.plan_add(p_department, p_year, p_name, p_from, p_with) $$;
create function api.plan_kpis(p_plan uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select perf.plan_kpis(p_plan) $$;

grant execute on function
  perf.kpi_hide(uuid, uuid, boolean), perf.kpi_remove(uuid, uuid, text),
  perf.target_period_set(uuid, uuid, text, jsonb), perf.plan_add(uuid, int, text, uuid, jsonb), perf.plan_kpis(uuid)
  to authenticated;
grant execute on function
  api.kpi_hide(uuid, uuid, boolean), api.kpi_remove(uuid, uuid, text),
  api.target_period_set(uuid, uuid, text, jsonb), api.plan_add(uuid, int, text, uuid, jsonb), api.plan_kpis(uuid)
  to authenticated;
