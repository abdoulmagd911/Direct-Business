-- Landing 62f — a KPI whose result is typed once a month (V93, V500; V570 to V574).
--
-- A KPI's actual could only be counted from achievements, or be the sum of their deal values. A KPI measured another way
-- (revenue, satisfaction, a percentage) now has its result typed for each month. What this migration adds:
--
--   * on a plan's category: how its KPI is measured (counted, as before, or typed), the unit (a number, SAR or a
--     percentage), whether higher or lower is better, and how months combine (added up, the latest, or the average);
--   * perf.kpi_reading — the typed result of one KPI for one month: its value, the day it was true ("as of"), whether it
--     is Final, and a note. A month with no row is not measured, never 0;
--   * perf.typed_figure — the one copy of the rule that turns a period's typed results into a figure, a pace and a
--     status. KPI pace, the Overview, the reports and the appraisal's evidence all read it;
--   * the doors: perf.kpi_measure_set, perf.kpi_result_save, perf.kpi_result_remove.
--
-- Replaced whole, from their newest version, so they read a typed KPI: perf.kpi_pace, overview.kpi_quarter,
-- overview.my_kpis, report.kpi_rows, report.indicators, perf.appraisal_evidence, perf.plan_kpis, perf.targets,
-- perf.categories, perf.target_save, perf.target_period_set, perf.kpi_remove, perf.plan_add, perf.plan_open_inner,
-- perf.category_guard and perf.achievement_guard. A counted KPI reads exactly as before.
-- Forward-only (V103). Every existing category stays counted; nothing is seeded; a typed figure is never Finance money
-- (V505).

-- ================================================================ how a category's KPI is measured
alter table perf.achievement_category
  add column kpi_source text not null default 'counted' check (kpi_source in ('counted', 'typed')),
  add column kpi_unit text not null default 'number' check (kpi_unit in ('number', 'sar', 'percent')),
  add column kpi_direction text not null default 'higher' check (kpi_direction in ('higher', 'lower')),
  add column kpi_combine text not null default 'sum' check (kpi_combine in ('sum', 'latest', 'average')),
  add constraint achievement_category_percent_never_added check (kpi_unit <> 'percent' or kpi_combine <> 'sum'),
  add constraint achievement_category_typed_is_department check (kpi_source = 'counted' or scope <> 'personal');
comment on column perf.achievement_category.kpi_source is
  'Landing 62f: counted = the KPI reads the achievements logged; typed = its result is typed for each month (perf.kpi_reading).';
comment on column perf.achievement_category.kpi_combine is
  'Landing 62f: how a typed KPI''s months make a quarter: added up, the latest typed, or the average of the typed ones.';

-- ================================================================ the typed results
create table perf.kpi_reading (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references perf.plan (id),
  category_id uuid not null references perf.achievement_category (id),
  month date not null check (month = pg_catalog.date_trunc('month', month::timestamp)::date),   -- the month it is for (V459)
  value numeric(16,2) not null,
  as_of date not null check (as_of >= month),                                                    -- the day it was true (V500)
  figure_state text not null default 'provisional' check (figure_state in ('provisional', 'final')),
  note text check (pg_catalog.btrim(note) <> '' and pg_catalog.length(note) <= 500),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create unique index kpi_reading_one_per_month on perf.kpi_reading (category_id, month) where deleted_at is null;
create index kpi_reading_plan on perf.kpi_reading (plan_id);
create index kpi_reading_category on perf.kpi_reading (category_id);
create index kpi_reading_created_by on perf.kpi_reading (created_by);
comment on table perf.kpi_reading is
  'The result typed for one KPI and one month (V500, Landing 62f). No row = not measured, never 0. The change log keeps every value it held.';
alter table perf.kpi_reading enable row level security;
select audit.track('perf.kpi_reading'::regclass);

-- A result belongs to a typed KPI of its own plan and to a month of that plan's year, by any door and by an Undo.
create function perf.kpi_reading_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.deleted_at is null and not exists (
       select 1 from perf.achievement_category c join perf.plan p on p.id = c.plan_id
       where c.id = new.category_id and c.plan_id = new.plan_id and c.deleted_at is null and c.kpi_source = 'typed'
         and p.deleted_at is null and p.year = pg_catalog.date_part('year', new.month)::int) then
    raise exception using errcode = 'P0001', message = 'kpi.not_typed';
  end if;
  return new;
end
$$;
create trigger guard before insert or update on perf.kpi_reading for each row execute function perf.kpi_reading_guard();

-- A month's target stays while a result sits under it, by any door and by an Undo: without its target the result would
-- show nowhere (V573). Removing the whole KPI takes its results first.
create function perf.target_result_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.deleted_at is null
     and (new.deleted_at is not null or new.category_id <> old.category_id or new.month <> old.month
          or new.plan_id <> old.plan_id or new.target_value is null)
     and exists (select 1 from perf.kpi_reading r
                 where r.category_id = old.category_id and r.month = old.month and r.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'kpi.result_under_target';
  end if;
  return new;
end
$$;
revoke all on function perf.target_result_guard() from public;
create trigger result_guard before update on perf.target
  for each row execute function perf.target_result_guard();

-- Who may type a result (V93, V405): Full on KPIs in a department the person sees, or the KPI's own Responsible with at
-- least Own on KPIs. A reader types nothing.
create function perf.may_type_result(p_person uuid, p_plan uuid, p_category uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from perf.plan p
    where p.id = p_plan and p.deleted_at is null and perf.sees_department(p_person, p.department_id)
      and (authz.level_of(p_person, 'kpis') = 'full'
           or (authz.level_of(p_person, 'kpis') = 'own'
               and exists (select 1 from perf.kpi_responsible r where r.plan_id = p.id and r.category_id = p_category
                           and r.person_id = p_person and r.deleted_at is null))))
$$;

-- The level a person has on one typed result, for the change log and Undo: theirs on KPIs, in a department they see.
create function perf.kpi_reading_level(p_table text, p_id uuid, p_person uuid) returns core.level
language sql stable security definer set search_path = ''
as $$
  select coalesce((select case when perf.sees_department(p_person, p.department_id)
                               then authz.level_of(p_person, 'kpis') else 'none'::core.level end
                   from perf.kpi_reading r join perf.plan p on p.id = r.plan_id where r.id = p_id), 'none'::core.level)
$$;

-- ================================================================ the rule, one copy (V571, V572)
-- p_due is what was due: the target, or for months that add up the share of it due by the day the result was true.
-- Lower is better turns the ratio over: at or under what was due is 100 %, a target of 0 is met only by 0.
create function perf.typed_pace(p_actual numeric, p_due numeric, p_lower boolean) returns int
language sql immutable security invoker set search_path = ''
as $$
  select case
    when p_actual is null or p_due is null then null
    when p_lower and p_actual <= p_due then 100
    when p_lower then pg_catalog.round(100 * p_due / p_actual)::int
    when p_due <= 0 then null
    else least(greatest(pg_catalog.round(100 * p_actual / p_due), 0), 99999)::int
  end
$$;

-- One typed KPI over the months from p_from to p_to, from its month targets and the results typed for them. The same KPI in
-- two years' plans is given as both its categories.
--   sum      target = the months added; actual = the typed months added; due = the typed months' targets, each by the
--            working days passed on its as-of day (a Final result, or one typed after the month, is due in full)
--   latest   target = the last month's; actual = the last month typed
--   average  target and actual = the average of the months that have one
-- A month with no result is left out of the pace, never counted as 0; measured says how many of the months were typed.
create function perf.typed_figure(p_categories uuid[], p_from date, p_to date)
returns table (target numeric, actual numeric, pace int, status text, measured int, months int, as_of date, provisional boolean)
language sql stable security definer set search_path = ''
as $$
  with how as (
    select c.kpi_combine as combine, c.kpi_direction = 'lower' as lower
    from perf.achievement_category c join perf.plan p on p.id = c.plan_id
    where c.id = any (p_categories) order by p.year desc limit 1
  ), m as (
    select t.month, t.target_value as target, r.value, r.as_of, r.figure_state,
           case when r.id is null then null
                when r.figure_state = 'final' or r.as_of >= e.last then 1
                else perf.working_days(t.month, r.as_of)::numeric / nullif(perf.working_days(t.month, e.last), 0) end as share
    from perf.target t
    cross join lateral (select (t.month + interval '1 month' - interval '1 day')::date as last) e
    left join perf.kpi_reading r on r.category_id = t.category_id and r.month = t.month and r.deleted_at is null
    where t.category_id = any (p_categories) and t.deleted_at is null and t.target_value is not null
      and t.month between p_from and p_to
  ), s as (
    select how.lower, how.combine, count(m.month)::int as months, count(m.value)::int as measured,
           max(m.as_of) as as_of, coalesce(bool_or(m.figure_state = 'provisional'), false) as provisional,
           case how.combine when 'sum' then sum(m.target)
                            when 'latest' then (array_agg(m.target order by m.month desc))[1]
                            else round(avg(m.target), 2) end as target,
           case how.combine when 'sum' then sum(m.value)
                            when 'latest' then (array_agg(m.value order by m.month desc) filter (where m.value is not null))[1]
                            else round(avg(m.value), 2) end as actual,
           case when sum(m.share) > 0 then sum(m.target * m.share) end as due
    from how left join m on true
    group by how.lower, how.combine
  ), x as (
    select s.*, perf.typed_pace(s.actual, case s.combine when 'sum' then s.due else s.target end, s.lower) as pace from s
  )
  select x.target, x.actual, x.pace,
         case when p_from > core.riyadh_today() then 'not_started'
              when x.pace is null then 'not_measured'
              when x.pace >= (perf.pace_bands() ->> 'on_track')::int then 'on_track'
              when x.pace >= (perf.pace_bands() ->> 'at_risk')::int then 'at_risk'
              else 'behind' end,
         x.measured, x.months, x.as_of, x.provisional
  from x
$$;

-- ================================================================ how a KPI is measured is set (V570)
-- p_values: 'source' and, for a typed KPI, 'unit', 'direction' and 'combine'. Changing between counted and typed takes the
-- KPI's targets off: a number of achievements is not a target for a typed figure. The guard refuses it while
-- achievements or results sit under the KPI.
create function perf.kpi_measure_set(p_plan uuid, p_category uuid, p_values jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.performance', 'full');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  c perf.achievement_category;
  n perf.achievement_category;
  req uuid;
begin
  if exists (select 1 from pg_catalog.jsonb_object_keys(v) k where k not in ('source', 'unit', 'direction', 'combine')) then
    raise exception using errcode = 'P0001', message = 'common.field_unknown',
      detail = (select pg_catalog.string_agg(k, ', ') from pg_catalog.jsonb_object_keys(v) k
                where k not in ('source', 'unit', 'direction', 'combine'));
  end if;
  select * into c from perf.achievement_category x
  where x.id = p_category and x.plan_id = p_plan and x.deleted_at is null for update;
  if c.id is null then
    raise exception using errcode = 'P0001', message = 'target.category_invalid';
  end if;
  if c.scope = 'personal' then
    raise exception using errcode = 'P0001', message = 'target.category_personal';
  end if;
  n := c;
  n.kpi_source := coalesce(v ->> 'source', c.kpi_source);
  n.kpi_unit := coalesce(v ->> 'unit', c.kpi_unit);
  n.kpi_direction := coalesce(v ->> 'direction', c.kpi_direction);
  n.kpi_combine := coalesce(v ->> 'combine', c.kpi_combine);
  if (n.kpi_source, n.kpi_unit, n.kpi_direction, n.kpi_combine) is not distinct from
     (c.kpi_source, c.kpi_unit, c.kpi_direction, c.kpi_combine) then
    return pg_catalog.jsonb_build_object('source', c.kpi_source, 'request_id', null);
  end if;
  req := audit.begin('ui', 'kpi.measure_set', pg_catalog.jsonb_build_object('plan', p_plan, 'category', c.code) || v);
  begin
    update perf.achievement_category x set kpi_source = n.kpi_source, kpi_unit = n.kpi_unit,
      kpi_direction = n.kpi_direction, kpi_combine = n.kpi_combine
    where x.id = c.id;
  exception when check_violation then
    raise exception using errcode = 'P0001', message = 'kpi.measure_invalid';
  end;
  if n.kpi_source <> c.kpi_source then
    update perf.target t set deleted_at = pg_catalog.now(), deleted_by = me,
      delete_reason = 'How its KPI is measured was changed', version = version + 1
    where t.category_id = c.id and t.deleted_at is null;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('source', n.kpi_source, 'request_id', req);
end
$$;

-- ================================================================ a month's result is typed, corrected, removed (V573)
-- p_values: 'value' (needed the first time), 'as_of' (today when not given), 'final', 'note'. A reason is needed to make a
-- result Final, to change a Final one, and to type or change one whose month is already in an issued report (V500).
create function perf.kpi_result_needs_reason(p_plan uuid, p_month date) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from report.report r join perf.plan p on p.department_id = r.department_id
                 where p.id = p_plan and r.status = 'issued' and r.deleted_at is null
                   and p_month between r.period_start and r.period_end)
$$;

create function perf.kpi_result_save(p_plan uuid, p_category uuid, p_month date, p_values jsonb,
                                     p_version int default null, p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
  today date := core.riyadh_today();
  v jsonb := coalesce(p_values, '{}'::jsonb);
  pl perf.plan;
  c perf.achievement_category;
  cur perf.kpi_reading;
  n perf.kpi_reading;
  why text;
  req uuid;
begin
  if exists (select 1 from pg_catalog.jsonb_object_keys(v) k where k not in ('value', 'as_of', 'final', 'note')) then
    raise exception using errcode = 'P0001', message = 'common.field_unknown',
      detail = (select pg_catalog.string_agg(k, ', ') from pg_catalog.jsonb_object_keys(v) k
                where k not in ('value', 'as_of', 'final', 'note'));
  end if;
  select * into pl from perf.plan p
  where p.id = p_plan and p.deleted_at is null and perf.sees_department(me, p.department_id);
  if pl.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if not perf.may_type_result(me, pl.id, p_category) then
    raise exception using errcode = '42501', message = 'kpi.result_not_yours';
  end if;
  -- the KPI's row is held, so two people typing one month at once take turns
  select * into c from perf.achievement_category x
  where x.id = p_category and x.plan_id = pl.id and x.deleted_at is null for update;
  if c.id is null or c.kpi_source <> 'typed' then
    raise exception using errcode = 'P0001', message = 'kpi.not_typed';
  end if;
  if pl.status = 'draft' then
    raise exception using errcode = 'P0001', message = 'kpi.plan_draft';
  end if;
  if p_month is null or not exists (select 1 from perf.target t where t.category_id = c.id and t.month = p_month
                                    and t.deleted_at is null and t.target_value is not null) then
    raise exception using errcode = 'P0001', message = 'kpi.no_target';
  end if;
  if p_month > today then
    raise exception using errcode = 'P0001', message = 'kpi.month_not_started';
  end if;
  select * into cur from perf.kpi_reading r where r.category_id = c.id and r.month = p_month and r.deleted_at is null for update;
  if cur.id is not null and p_version is null then
    raise exception using errcode = '23505', message = 'kpi.result_taken', detail = cur.id::text;
  elsif cur.id is null and p_version is not null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  elsif cur.id is not null then
    perform core.check_version('perf.kpi_reading', cur.id, p_version,
      array(select case k when 'final' then 'figure_state' else k end from pg_catalog.jsonb_object_keys(v) k));
  end if;
  n := cur;
  if v ? 'value' or cur.id is null then
    if coalesce(v ->> 'value', '') !~ '^-?[0-9]{1,12}(\.[0-9]{1,2})?$' then
      raise exception using errcode = 'P0001', message = 'kpi.value_invalid', detail = coalesce(v ->> 'value', '');
    end if;
    n.value := (v ->> 'value')::numeric(16,2);
  end if;
  if v ? 'as_of' or cur.id is null then
    if v ->> 'as_of' is not null and (v ->> 'as_of') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' then
      raise exception using errcode = 'P0001', message = 'kpi.as_of_invalid', detail = v ->> 'as_of';
    end if;
    begin
      n.as_of := coalesce((v ->> 'as_of')::date, today);
    exception when datetime_field_overflow then
      raise exception using errcode = 'P0001', message = 'kpi.as_of_invalid', detail = v ->> 'as_of';
    end;
    if n.as_of < p_month or n.as_of > today then
      raise exception using errcode = 'P0001', message = 'kpi.as_of_invalid', detail = n.as_of::text;
    end if;
  end if;
  n.figure_state := case when v ? 'final' then case when coalesce((v ->> 'final')::boolean, false) then 'final' else 'provisional' end
                         else coalesce(cur.figure_state, 'provisional') end;
  if v ? 'note' then
    n.note := nullif(pg_catalog.btrim(v ->> 'note'), '');
    if pg_catalog.length(n.note) > 500 then
      raise exception using errcode = 'P0001', message = 'kpi.note_long';
    end if;
  end if;
  if cur.id is not null and (n.value, n.as_of, n.figure_state, n.note) is not distinct from
                            (cur.value, cur.as_of, cur.figure_state, cur.note) then
    return pg_catalog.jsonb_build_object('id', cur.id, 'version', cur.version, 'request_id', null);
  end if;
  if 'final' in (n.figure_state, cur.figure_state) or perf.kpi_result_needs_reason(pl.id, p_month) then
    why := core.access_reason(p_reason);
  else
    why := nullif(pg_catalog.btrim(p_reason), '');
  end if;
  req := audit.begin('ui', case when cur.id is null then 'kpi.result_typed' else 'kpi.result_changed' end,
                     pg_catalog.jsonb_build_object('plan', pl.id, 'category', c.code, 'month', p_month), why);
  if cur.id is null then
    insert into perf.kpi_reading (plan_id, category_id, month, value, as_of, figure_state, note)
    values (pl.id, c.id, p_month, n.value, n.as_of, n.figure_state, n.note) returning * into n;
  else
    update perf.kpi_reading r set value = n.value, as_of = n.as_of, figure_state = n.figure_state, note = n.note
    where r.id = cur.id;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', n.id, 'version', (select r.version from perf.kpi_reading r where r.id = n.id),
                                       'request_id', req);
end
$$;

create function perf.kpi_result_remove(p_id uuid, p_version int, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
  why text := core.access_reason(p_reason);
  cur perf.kpi_reading;
  req uuid;
begin
  select r.* into cur from perf.kpi_reading r join perf.plan p on p.id = r.plan_id
  where r.id = p_id and r.deleted_at is null and perf.sees_department(me, p.department_id) for update of r;
  if cur.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if not perf.may_type_result(me, cur.plan_id, cur.category_id) then
    raise exception using errcode = '42501', message = 'kpi.result_not_yours';
  end if;
  perform core.check_version('perf.kpi_reading', cur.id, p_version, array['value', 'as_of', 'figure_state', 'note']);
  req := audit.begin('ui', 'kpi.result_removed', pg_catalog.jsonb_build_object('plan', cur.plan_id, 'month', cur.month), why);
  update perf.kpi_reading r set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = why where r.id = cur.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', cur.id, 'request_id', req);
end
$$;

-- ================================================================ the readers and doors that already stood
-- A KPI changes between counted and typed only while nothing sits under it (V570); an Undo asks the same.
create or replace function perf.category_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.parent_id is not null and not exists (
       select 1 from perf.achievement_category p
       where p.id = new.parent_id and p.plan_id = new.plan_id and p.parent_id is null and p.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'achievement_category.parent_invalid';
  end if;
  if new.parent_id is not null and exists (select 1 from perf.achievement_category s
                                           where s.parent_id = new.id and s.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'achievement_category.parent_invalid';
  end if;
  if tg_op = 'UPDATE' and new.kpi_source is distinct from old.kpi_source then
    if new.kpi_source = 'typed' and new.code = 'CONTRACT' then   -- a signed tender logs its achievement here itself (V503)
      raise exception using errcode = 'P0001', message = 'kpi.logged_by_app';
    end if;
    if new.kpi_source = 'typed' and exists (select 1 from perf.achievement a
                                            where a.category_id = new.id and a.deleted_at is null) then
      raise exception using errcode = 'P0001', message = 'kpi.achievements_held';
    end if;
    if new.kpi_source = 'counted' and exists (select 1 from perf.kpi_reading r
                                              where r.category_id = new.id and r.deleted_at is null) then
      raise exception using errcode = 'P0001', message = 'kpi.results_held';
    end if;
  end if;
  return new;
end
$$;

drop trigger guard on perf.achievement_category;
create trigger guard before insert or update of parent_id, plan_id, kpi_source on perf.achievement_category
  for each row execute function perf.category_guard();

-- No achievement is logged under a typed KPI: it would count nowhere.
create or replace function perf.achievement_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  yr int := pg_catalog.date_part('year', coalesce(new.happened_on, core.riyadh_day(new.logged_at)))::int;
  pl uuid := perf.plan_of(new.department_id, yr);
  c perf.achievement_category;
begin
  if pl is null then
    raise exception using errcode = 'P0001', message = 'achievement.no_plan', detail = yr::text;
  end if;
  select * into c from perf.achievement_category x where x.id = new.category_id;
  if c.plan_id is distinct from pl then
    select * into c from perf.achievement_category x where x.plan_id = pl and x.code = c.code and x.deleted_at is null;
    if c.id is null then
      raise exception using errcode = 'P0001', message = 'achievement.category_not_in_plan', detail = yr::text;
    end if;
    new.category_id := c.id;
  end if;
  if (tg_op = 'INSERT' or new.category_id is distinct from old.category_id) and (c.deleted_at is not null or not c.active) then
    raise exception using errcode = 'P0001', message = 'achievement.category_retired', detail = c.code;
  end if;
  if c.kpi_source = 'typed' and new.deleted_at is null
     and (tg_op = 'INSERT' or new.category_id is distinct from old.category_id or old.deleted_at is not null) then
    raise exception using errcode = 'P0001', message = 'achievement.category_typed', detail = c.code;
  end if;
  new.plan_id := pl;
  -- kept by the guard, not generated, so that undo can write a row back whole (QA-513)
  new.draft := new.happened_on is null;
  if tg_op = 'UPDATE' and new.number is distinct from old.number then
    raise exception using errcode = 'P0001', message = 'achievement.number_fixed';
  end if;
  if new.deal_value is not null and not c.has_deal_value then
    raise exception using errcode = 'P0001', message = 'achievement.no_deal_value', detail = c.code;
  end if;
  if new.owner_id is null and not perf.is_past(new.origin, new.happened_on) then
    raise exception using errcode = 'P0001', message = 'achievement.owner_required';
  end if;
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not perf.person_ok(new.owner_id) then
    raise exception using errcode = 'P0001', message = 'person.unavailable', detail = new.owner_id::text;
  end if;
  return new;
end
$$;

-- The categories of a named plan include its typed KPIs; the ones offered to log under do not.
create or replace function perf.categories(p_plan uuid default null, p_year int default null, p_department uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
  pl uuid := p_plan;
begin
  if pl is null then
    pl := perf.plan_of(coalesce(p_department, (select p.department_id from core.person p where p.id = me)),
                       coalesce(p_year, pg_catalog.date_part('year', core.riyadh_today())::int));
  end if;
  if pl is null or not exists (select 1 from perf.plan p where p.id = pl and p.deleted_at is null
                               and perf.sees_department(me, p.department_id)) then
    return '[]'::jsonb;
  end if;
  return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', c.id, 'plan_id', c.plan_id, 'code', c.code, 'name_en', c.name_en, 'name_ar', c.name_ar,
      'parent_id', c.parent_id, 'parent_code', p.code, 'is_money_link', c.is_money_link, 'has_deal_value', c.has_deal_value,
      'sets_prospect', c.sets_prospect or coalesce(p.sets_prospect, false),
      'required_ref_system', r.key, 'line_template_en', c.line_template_en, 'line_template_ar', c.line_template_ar,
      'sort', c.sort, 'active', c.active, 'scope', c.scope, 'kpi_source', c.kpi_source, 'kpi_unit', c.kpi_unit,
      'appraisal_section_code', c.appraisal_section_code, 'version', c.version)
      order by coalesce(p.sort, c.sort), coalesce(p.code, c.code), c.parent_id nulls first, c.sort, c.code)
    from perf.achievement_category c
    left join perf.achievement_category p on p.id = c.parent_id
    left join work.ref_system r on r.id = c.required_ref_system_id
    where c.plan_id = pl and c.deleted_at is null and (p_plan is not null or c.kpi_source = 'counted')), '[]'::jsonb);
end
$$;

-- A typed KPIs month has one target, its value; it has no count.
create or replace function perf.target_save(p_id uuid, p_plan uuid, p_values jsonb, p_version int default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.performance', 'full');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  t perf.target;
  pl perf.plan;
  cat perf.achievement_category;
  m date;
  cnt int;
  val numeric(14,2);
  req uuid;
  tid uuid;
  what text;
  allowed text[] := array['category', 'month', 'target_count', 'target_value'];
begin
  if exists (select 1 from pg_catalog.jsonb_object_keys(v) k where k <> all (allowed)) then
    raise exception using errcode = 'P0001', message = 'common.field_unknown',
      detail = (select pg_catalog.string_agg(k, ', ') from pg_catalog.jsonb_object_keys(v) k where k <> all (allowed));
  end if;
  if p_id is not null then
    select * into t from perf.target x where x.id = p_id and x.deleted_at is null;
    if t.id is null then
      raise exception using errcode = 'P0002', message = 'common.not_found';
    end if;
    perform core.check_version('perf.target', p_id, p_version,
      array(select case k when 'category' then 'category_id' else k end
            from pg_catalog.jsonb_object_keys(v) k));
    select * into pl from perf.plan p where p.id = t.plan_id;
  elsif p_plan is null or not exists (select 1 from perf.plan p where p.id = p_plan and p.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  else
    select * into pl from perf.plan p where p.id = p_plan;
  end if;
  if v ? 'category' then
    if (v ->> 'category') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception using errcode = 'P0001', message = 'target.category_invalid';
    end if;
    select * into cat from perf.achievement_category x
    where x.id = (v ->> 'category')::uuid and x.deleted_at is null;
    if cat.id is null or cat.plan_id is distinct from pl.id then
      raise exception using errcode = 'P0001', message = 'target.category_invalid';
    end if;
    if not cat.active then
      raise exception using errcode = 'P0001', message = 'achievement.category_retired', detail = cat.code;
    end if;
  elsif p_id is null then
    raise exception using errcode = 'P0001', message = 'target.invalid', detail = 'category';
  else
    cat := (select c from perf.achievement_category c where c.id = t.category_id);
  end if;
  if v ? 'month' then
    if (v ->> 'month') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-01$' then
      raise exception using errcode = 'P0001', message = 'target.invalid', detail = v ->> 'month';
    end if;
    m := (v ->> 'month')::date;
    if pg_catalog.date_part('year', m)::int <> pl.year then
      raise exception using errcode = 'P0001', message = 'target.invalid', detail = v ->> 'month';
    end if;
  elsif p_id is null then
    raise exception using errcode = 'P0001', message = 'target.invalid', detail = 'month';
  else
    m := t.month;
  end if;
  if v ? 'target_count' then
    if (v ->> 'target_count') !~ '^[0-9]+$' then
      raise exception using errcode = 'P0001', message = 'target.invalid', detail = v ->> 'target_count';
    end if;
    cnt := (v ->> 'target_count')::int;
  else
    cnt := coalesce(t.target_count, 0);
  end if;
  if v ? 'target_value' then
    if nullif(pg_catalog.btrim(v ->> 'target_value'), '') is null then
      val := null;
    elsif (v ->> 'target_value') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
      raise exception using errcode = 'P0001', message = 'target.invalid', detail = v ->> 'target_value';
    else
      val := (v ->> 'target_value')::numeric(14,2);
    end if;
  else
    val := t.target_value;
  end if;
  if cat.kpi_source = 'typed' and (cnt > 0 or val is null) then
    raise exception using errcode = 'P0001', message = 'target.invalid', detail = 'target_value';
  end if;
  if val is not null and cat.kpi_source = 'counted' and not cat.has_deal_value then
    raise exception using errcode = 'P0001', message = 'achievement.no_deal_value', detail = cat.code;
  end if;
  req := audit.begin('ui', case when p_id is null then 'target.added' else 'target.changed' end,
                     pg_catalog.jsonb_build_object('category', cat.code, 'month', m));
  begin
    if p_id is null then
      insert into perf.target (plan_id, category_id, month, target_count, target_value)
      values (pl.id, cat.id, m, cnt, val)
      returning id into tid;
    else
      update perf.target x set
        category_id = case when v ? 'category' then cat.id else x.category_id end,
        month = case when v ? 'month' then m else x.month end,
        target_count = case when v ? 'target_count' then cnt else x.target_count end,
        target_value = case when v ? 'target_value' then val else x.target_value end
      where x.id = p_id;
      tid := p_id;
    end if;
  exception
    when unique_violation then
      raise exception using errcode = '23505', message = 'target.taken',
        detail = (select x.id::text from perf.target x
                  where x.plan_id = pl.id and x.category_id = cat.id and x.month = m and x.deleted_at is null);
    when check_violation or not_null_violation then
      get stacked diagnostics what = constraint_name;
      raise exception using errcode = 'P0001', message = 'target.invalid', detail = coalesce(what, '');
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', tid, 'version',
    (select x.version from perf.target x where x.id = tid), 'request_id', req);
end
$$;

-- A typed KPIs target: months that add up share it; for the latest or the average every month has the same one (V571).
create or replace function perf.target_period_set(p_plan uuid, p_category uuid, p_period text, p_values jsonb) returns jsonb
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
  if v ? 'count' and cat.kpi_source = 'typed' then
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
    if cat.kpi_source = 'counted' and not cat.has_deal_value then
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
                    when cat.kpi_source = 'typed' and cat.kpi_combine <> 'sum' then val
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

-- A removed KPIs typed results go with its targets.
create or replace function perf.kpi_remove(p_plan uuid, p_category uuid, p_reason text) returns jsonb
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
  update perf.kpi_reading r set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = why
  where r.category_id = cat.id and r.deleted_at is null;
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

-- A copied plan keeps how each KPI is measured, never its results.
create or replace function perf.plan_add(p_department uuid, p_year integer, p_name text, p_from uuid, p_with jsonb DEFAULT NULL::jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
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
  if p_year is null or p_year < core.first_year() or p_year > pg_catalog.date_part('year', core.riyadh_today())::int + 1 then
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
                                           scope, appraisal_section_code, kpi_hidden,
                                           kpi_source, kpi_unit, kpi_direction, kpi_combine)
    select pid, c.code, c.name_en, c.name_ar, c.is_money_link, c.has_deal_value, c.sets_prospect, c.required_ref_system_id,
           c.line_template_en, c.line_template_ar, c.sort, c.active, c.scope, c.appraisal_section_code, c.kpi_hidden,
           c.kpi_source, c.kpi_unit, c.kpi_direction, c.kpi_combine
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

-- The same where a years plan is opened by the first achievement logged in it.
create or replace function perf.plan_open_inner(p_department uuid, p_year int, p_name text default null) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  src uuid;
  pid uuid;
begin
  select p.id into src from perf.plan p
  where p.department_id = p_department and p.deleted_at is null
  order by (p.year < p_year) desc, pg_catalog.abs(p.year - p_year), p.year
  limit 1;
  insert into perf.plan (department_id, year, name, copied_from_plan_id)
  values (p_department, p_year,
          coalesce(nullif(pg_catalog.btrim(p_name), ''),
                   (select d.name_en from core.department d where d.id = p_department) || ' ' || p_year),
          src)
  returning id into pid;
  if src is null then
    perform perf.categories_seed(pid);
  else
    insert into perf.achievement_category (plan_id, code, name_en, name_ar, is_money_link, has_deal_value, sets_prospect,
                                           required_ref_system_id, line_template_en, line_template_ar, sort, active,
                                           scope, appraisal_section_code, kpi_source, kpi_unit, kpi_direction, kpi_combine)
    select pid, c.code, c.name_en, c.name_ar, c.is_money_link, c.has_deal_value, c.sets_prospect, c.required_ref_system_id,
           c.line_template_en, c.line_template_ar, c.sort, c.active, c.scope, c.appraisal_section_code,
           c.kpi_source, c.kpi_unit, c.kpi_direction, c.kpi_combine
    from perf.achievement_category c where c.plan_id = src and c.deleted_at is null;
    update perf.achievement_category n set parent_id = np.id
    from perf.achievement_category o
    join perf.achievement_category op on op.id = o.parent_id
    join perf.achievement_category np on np.plan_id = pid and np.code = op.code and np.deleted_at is null
    where o.plan_id = src and o.deleted_at is null and o.parent_id is not null
      and n.plan_id = pid and n.code = o.code and n.deleted_at is null;
  end if;
  return pid;
end
$$;

-- The plan screens read says how each KPI is measured, and whether that can still change.
create or replace function perf.plan_kpis(p_plan uuid) returns jsonb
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
          'source', c.kpi_source, 'unit', c.kpi_unit, 'direction', c.kpi_direction, 'combine', c.kpi_combine,
          'source_fixed', case when c.code = 'CONTRACT' then 'app'
                               when exists (select 1 from perf.achievement a where a.category_id = c.id and a.deleted_at is null)
                                 then 'achievements'
                               when exists (select 1 from perf.kpi_reading r where r.category_id = c.id and r.deleted_at is null)
                                 then 'results' end,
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

-- A typed KPIs month shows its typed result, or none.
create or replace function perf.targets(p_plan uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
begin
  if p_plan is null or not exists (select 1 from perf.plan p where p.id = p_plan and p.deleted_at is null
                                   and perf.sees_department(me, p.department_id)) then
    return '[]'::jsonb;
  end if;
  return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', t.id, 'plan_id', t.plan_id, 'category_id', t.category_id, 'category_code', c.code,
      'category_name_en', c.name_en, 'category_name_ar', c.name_ar, 'month', t.month,
      'target_count', t.target_count, 'target_value', t.target_value,
      'achieved_count', (select pg_catalog.count(*)::int from perf.achievement a
                         join perf.achievement_category ac on ac.id = a.category_id
                         where a.plan_id = t.plan_id and (a.category_id = t.category_id or ac.parent_id = t.category_id)
                           and a.deleted_at is null
                           and not a.draft and a.happened_on >= t.month
                           and a.happened_on < (t.month + pg_catalog.make_interval(months => 1))::date),
      'typed_value', (select r.value from perf.kpi_reading r
                      where r.category_id = t.category_id and r.month = t.month and r.deleted_at is null),
      'achieved_value', (select coalesce(pg_catalog.sum(a.deal_value), 0) from perf.achievement a
                         join perf.achievement_category ac on ac.id = a.category_id
                         where a.plan_id = t.plan_id and (a.category_id = t.category_id or ac.parent_id = t.category_id)
                           and a.deleted_at is null
                           and not a.draft and a.happened_on >= t.month
                           and a.happened_on < (t.month + pg_catalog.make_interval(months => 1))::date),
      'version', t.version)
      order by t.month, c.sort, c.code)
    from perf.target t
    join perf.achievement_category c on c.id = t.category_id
    where t.plan_id = p_plan and t.deleted_at is null), '[]'::jsonb);
end
$$;

-- KPI pace: a typed KPIs row comes from perf.typed_figure.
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
    where a.deleted_at is null and not a.draft and a.happened_on >= m and a.happened_on <= m_end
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

-- The Overviews quarter reads the same rule.
create or replace function overview.kpi_quarter(p_year int, p_quarter int) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
  today date := core.riyadh_today();
  y0 int := overview.first_year();
  y1 int := greatest(pg_catalog.date_part('year', today)::int + 1,
                     coalesce((select pg_catalog.max(p.year) from perf.plan p
                               where p.deleted_at is null and p.status <> 'draft' and perf.sees_department(me, p.department_id)), 0));
  f date;
  t date;
  out_rows jsonb;
begin
  if p_quarter is null or p_quarter not between 1 and 4 or p_year is null or p_year not between y0 and y1 then
    raise exception using errcode = 'P0001', message = 'overview.period_invalid';
  end if;
  f := pg_catalog.make_date(p_year, 3 * p_quarter - 2, 1);
  t := (f + interval '3 months' - interval '1 day')::date;
  with month as (
    select m::date as m,
           case when today < m::date then 0
                else perf.working_days(m::date, least(today, (m + interval '1 month' - interval '1 day')::date))::numeric
                     / nullif(perf.working_days(m::date, (m + interval '1 month' - interval '1 day')::date), 0) end as share
    from pg_catalog.generate_series(f::timestamp, t::timestamp, interval '1 month') m
  ), k as (
    select g.plan_id, g.category_id, c.name_en, c.name_ar, c.sort, c.code, c.kpi_unit, d.name_en as department_en,
           x.measure, pg_catalog.sum(x.target) as target, pg_catalog.sum(x.target * month.share) as due
    from perf.target g
    join month on month.m = g.month
    join perf.plan p on p.id = g.plan_id and p.deleted_at is null and p.status <> 'draft'
    join perf.achievement_category c on c.id = g.category_id and c.scope <> 'personal' and not c.kpi_hidden
    join core.department d on d.id = p.department_id
    cross join lateral (
      select 'count'::text as measure, g.target_count::numeric as target
      where c.kpi_source = 'counted' and (g.target_count > 0 or g.target_value is null)
      union all
      select case c.kpi_source when 'typed' then 'typed' else 'value' end, g.target_value where g.target_value is not null) x
    where g.deleted_at is null and perf.sees_department(me, p.department_id)
    group by g.plan_id, g.category_id, c.name_en, c.name_ar, c.sort, c.code, c.kpi_unit, d.name_en, x.measure
  ), v as (
    select k.*, case when k.target > 0 then k.due / k.target end as share,
           (select case k.measure when 'count' then pg_catalog.count(*)::numeric
                                  else coalesce(pg_catalog.sum(a.deal_value), 0) end
            from perf.achievement a join perf.achievement_category ac on ac.id = a.category_id
            where a.deleted_at is null and not a.draft and a.plan_id = k.plan_id and a.happened_on between f and t
              and (a.category_id = k.category_id or ac.parent_id = k.category_id)) as actual
    from k
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', v.plan_id::text || ':' || v.category_id::text || ':' || v.measure, 'name_en', v.name_en,
      'name_ar', v.name_ar, 'measure', v.measure,
      'unit', case v.measure when 'typed' then v.kpi_unit end, 'measured', w.measured, 'months', w.months, 'provisional', w.provisional,
      'target', case v.measure when 'typed' then w.target else v.target end,
      'actual', case v.measure when 'typed' then w.actual else v.actual end,
      'pace', case v.measure when 'typed' then w.pace else perf.pace_pct(v.actual, v.target, v.share) end,
      'status', case v.measure when 'typed' then w.status
                               else perf.pace_status(perf.pace_pct(v.actual, v.target, v.share), v.target, v.share) end)
      order by v.department_en, v.sort, v.code, v.measure), '[]'::jsonb)
  into out_rows from v
  left join lateral perf.typed_figure(array[v.category_id], f, t) w on v.measure = 'typed';
  return pg_catalog.jsonb_build_object(
    'year', p_year, 'quarter', p_quarter, 'from', f, 'to', t,
    'years', (select pg_catalog.jsonb_agg(y order by y) from pg_catalog.generate_series(y0, y1) y),
    'counts', pg_catalog.jsonb_build_object(
      'on_track', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(out_rows) r where r ->> 'status' = 'on_track'),
      'at_risk', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(out_rows) r where r ->> 'status' = 'at_risk'),
      'behind', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(out_rows) r where r ->> 'status' = 'behind')),
    'rows', out_rows);
end
$$;

-- A numbered report reads the same rule.
create or replace function report.kpi_rows(p_department uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with today as (select core.riyadh_today() as d), month as (
    select m::date as m,
           case when today.d < m::date then 0
                else perf.working_days(m::date, least(today.d, (m + interval '1 month' - interval '1 day')::date))::numeric
                     / nullif(perf.working_days(m::date, (m + interval '1 month' - interval '1 day')::date), 0) end as share
    from today, pg_catalog.generate_series(p_from::timestamp, p_to::timestamp, interval '1 month') m
  ), k as (
    select c.code, x.measure, pg_catalog.max(c.name_en) as name_en, pg_catalog.max(c.name_ar) as name_ar,
           (pg_catalog.array_agg(c.kpi_unit order by p.year desc))[1] as kpi_unit, pg_catalog.min(c.sort) as sort, pg_catalog.sum(x.target) as target, pg_catalog.sum(x.target * month.share) as due,
           (pg_catalog.array_agg(q.person_id order by p.year desc) filter (where q.person_id is not null))[1] as person_id,
           pg_catalog.array_agg(distinct g.category_id) as categories
    from perf.target g
    join month on month.m = g.month
    join perf.plan p on p.id = g.plan_id and p.deleted_at is null and p.status <> 'draft' and p.department_id = p_department
    join perf.achievement_category c on c.id = g.category_id and c.scope <> 'personal' and not c.kpi_hidden
    left join perf.kpi_responsible q on q.plan_id = p.id and q.category_id = c.id and q.deleted_at is null
    cross join lateral (
      select 'count'::text as measure, g.target_count::numeric as target
      where c.kpi_source = 'counted' and (g.target_count > 0 or g.target_value is null)
      union all
      select case c.kpi_source when 'typed' then 'typed' else 'value' end, g.target_value where g.target_value is not null) x
    where g.deleted_at is null
    group by c.code, x.measure
  ), v as (
    select k.*, case when k.target > 0 then k.due / k.target end as share,
           (select case k.measure when 'count' then pg_catalog.count(*)::numeric else coalesce(pg_catalog.sum(a.deal_value), 0) end
            from perf.achievement a join perf.achievement_category ac on ac.id = a.category_id
            where a.deleted_at is null and not a.draft and a.department_id = p_department and a.happened_on between p_from and p_to
              and (a.category_id = any (k.categories) or ac.parent_id = any (k.categories))) as actual
    from k
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'code', v.code, 'measure', v.measure, 'name_en', v.name_en, 'name_ar', v.name_ar, 'person_id', v.person_id,
      'unit', case v.measure when 'typed' then v.kpi_unit end, 'measured', w.measured, 'months', w.months, 'provisional', w.provisional,
      'target', case v.measure when 'typed' then w.target else v.target end,
      'actual', case v.measure when 'typed' then w.actual else v.actual end,
      'pace', case v.measure when 'typed' then w.pace else perf.pace_pct(v.actual, v.target, v.share) end,
      'status', case v.measure when 'typed' then w.status
                               else perf.pace_status(perf.pace_pct(v.actual, v.target, v.share), v.target, v.share) end)
      order by v.sort, v.code, v.measure), '[]'::jsonb)
  from v left join lateral perf.typed_figure(v.categories, p_from, p_to) w on v.measure = 'typed'
$$;

-- An indicator that reads a KPI reads a typed one too, in its unit.
create or replace function report.indicators(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r report.report;
  money boolean := authz.level('finance') >= 'view'::core.level;
  fin jsonb;
  kpis jsonb;
  share numeric;
  today date := core.riyadh_today();
begin
  select * into r from report.report x where x.id = p_id;
  if money and exists (select 1 from report.indicator i where i.kind_id = r.kind_id and i.shown and i.deleted_at is null
                       and i.source in ('revenue', 'cost', 'profit', 'bookings')) then
    fin := finance.period_figures(r.period_start, r.period_end);
  end if;
  kpis := report.kpi_rows(r.department_id, r.period_start, r.period_end);
  share := case when today < r.period_start then 0
                else perf.working_days(r.period_start, least(today, r.period_end))::numeric
                     / nullif(perf.working_days(r.period_start, r.period_end), 0) end;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', v.id, 'source', v.source, 'name_en', v.name_en, 'name_ar', v.name_ar, 'percent', v.percent or coalesce(v.kpi ->> 'unit' = 'percent', false),
        'finance', v.finance, 'hidden', v.finance and not money,
        'target', case when v.finance and not money then null else v.target end, 'actual', v.actual,
        'pace', case when v.finance and not money then null else v.pace end,
        'status', case when v.finance and not money then 'not_measured' else v.status end)
        || case when v.kpi ->> 'unit' is null then '{}'::jsonb
                else pg_catalog.jsonb_build_object('unit', v.kpi -> 'unit', 'measured', v.kpi -> 'measured',
                       'months', v.kpi -> 'months', 'provisional', v.kpi -> 'provisional') end order by v.sort, v.id)
    from (
      select x.*, case when x.kpi is not null then (x.kpi ->> 'pace')::int else perf.pace_pct(x.actual, x.target, share, x.percent) end as pace,
             case when x.kpi is not null then x.kpi ->> 'status'
                  when x.source in ('kpi_count', 'kpi_value') then 'not_measured'
                  else perf.pace_status(perf.pace_pct(x.actual, x.target, share, x.percent), x.target, share, x.percent) end as status
      from (
        select i.id, i.source, i.sort, i.percent, k.v as kpi, i.source in ('revenue', 'cost', 'profit', 'bookings') as finance,
               coalesce(i.name_en, k.v ->> 'name_en', c.name_en, i.category_code) as name_en,
               coalesce(i.name_ar, k.v ->> 'name_ar', c.name_ar) as name_ar,
               case when i.category_code is not null then (k.v ->> 'target')::numeric else f.target end as target,
               case i.source when 'revenue' then (fin ->> 'revenue')::numeric when 'cost' then (fin ->> 'cost')::numeric
                             when 'profit' then (fin ->> 'profit')::numeric when 'bookings' then (fin ->> 'units')::numeric
                             when 'typed' then f.actual else (k.v ->> 'actual')::numeric end as actual
        from report.indicator i
        left join report.figure f on f.indicator_id = i.id and f.report_id = r.id and f.deleted_at is null
        left join lateral (select e.v from pg_catalog.jsonb_array_elements(kpis) e (v)
                           where e.v ->> 'code' = i.category_code
                             and e.v ->> 'measure' in ('typed', case i.source when 'kpi_value' then 'value' else 'count' end) limit 1) k on true
        left join lateral (select x.name_en, x.name_ar from perf.achievement_category x join perf.plan p on p.id = x.plan_id
                           where x.code = i.category_code and x.deleted_at is null and p.department_id = r.department_id
                           order by p.year desc limit 1) c on true
        where i.kind_id = r.kind_id and i.shown and i.deleted_at is null) x) v), '[]'::jsonb);
end
$$;

-- The appraisals evidence shows the departments typed KPIs; nobody has a counted share of one.
create or replace function perf.appraisal_evidence(p_person uuid DEFAULT NULL::uuid, p_cycle date DEFAULT NULL::date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  who uuid := coalesce(p_person, me);
  today date := core.riyadh_today();
  c_start date := perf.appraisal_cycle_start(coalesce(p_cycle, today));
  c_end date := perf.appraisal_end_of(pg_catalog.date_part('year', c_start)::int);
  back int := (core.setting_at('perf.years_back', null, today) ->> 'appraisal')::int;
  per core.person;
  achs jsonb;
  kpis jsonb;
  people jsonb;
begin
  select * into per from core.person p where p.id = who and p.deleted_at is null;
  -- V96: the person, their direct manager, and an admin — everyone else is told there is no such person
  if per.id is null or not (who = me or authz.reports_to(who) or authz.is_admin()) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;

  with a as (
    select x.*, c.code as cat_code, c.name_en as cat_en, c.name_ar as cat_ar, c.parent_id as cat_parent,
           c.scope as cat_scope, c.appraisal_section_code as section, perf.achievement_flags(x) as fl, perf.sees_achievement(me, x) as visible,
           coalesce(x.happened_on, (x.logged_at at time zone 'Asia/Riyadh')::date) as day
    from perf.achievement x
    join perf.achievement_category c on c.id = x.category_id
    where x.deleted_at is null and x.owner_id = who
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', a.id, 'number', a.number, 'title', a.title, 'happened_on', a.happened_on, 'day', a.day,
      'category_id', a.category_id, 'category_code', a.cat_code, 'category_en', a.cat_en, 'category_ar', a.cat_ar,
      'scope', a.cat_scope, 'section', a.section, 'deal_value', a.deal_value,
      'undated', a.draft, 'no_evidence', (a.fl ->> 'no_evidence')::boolean,
      'counted', not a.draft and not (a.fl ->> 'no_evidence')::boolean,
      'linkable', a.visible)
      order by a.day desc, a.number desc), '[]'::jsonb)
  into achs
  from a
  where a.day between c_start and c_end;

  -- the department's KPIs in this cycle (a plan in force or closed), with the person's own counted share
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'category_id', k.category_id, 'code', k.code, 'name_en', k.name_en, 'name_ar', k.name_ar, 'year', k.year,
      'unit', case k.kpi_source when 'typed' then k.kpi_unit end,
      'target', case k.kpi_source when 'typed' then f.target else k.target end,
      'actual', case k.kpi_source when 'typed' then f.actual else k.actual end,
      'mine', case k.kpi_source when 'counted' then k.mine end) order by k.sort, k.code), '[]'::jsonb)
  into kpis
  from (
    select t.category_id, c.code, c.name_en, c.name_ar, c.sort, c.kpi_source, c.kpi_unit, p.year,
           pg_catalog.sum(t.target_count)::int as target,
           (select pg_catalog.count(*)::int from perf.achievement x
            join perf.achievement_category xc on xc.id = x.category_id
            where x.deleted_at is null and not x.draft and x.plan_id = t.plan_id
              and (x.category_id = t.category_id or xc.parent_id = t.category_id)
              and x.happened_on between c_start and c_end) as actual,
           (select pg_catalog.count(*)::int from perf.achievement x
            join perf.achievement_category xc on xc.id = x.category_id
            where x.deleted_at is null and not x.draft and x.owner_id = who and x.plan_id = t.plan_id
              and (x.category_id = t.category_id or xc.parent_id = t.category_id)
              and x.happened_on between c_start and c_end
              and (x.source_kind is not null
                   or exists (select 1 from perf.achievement_ref r where r.achievement_id = x.id and r.deleted_at is null)
                   or exists (select 1 from core.file_link f where f.entity_table = 'perf.achievement'
                              and f.entity_id = x.id and f.deleted_at is null))) as mine
    from perf.target t
    join perf.plan p on p.id = t.plan_id and p.deleted_at is null and p.status <> 'draft'
    join perf.achievement_category c on c.id = t.category_id and c.scope <> 'personal'
    where t.deleted_at is null and t.month between c_start and c_end and p.department_id = per.department_id
    group by t.plan_id, t.category_id, c.code, c.name_en, c.name_ar, c.sort, c.kpi_source, c.kpi_unit, p.year
  ) k left join lateral perf.typed_figure(array[k.category_id], c_start, c_end) f on k.kpi_source = 'typed';

  -- who this reader may look at: themselves, their direct reports, and — for an admin — every live staff person
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'full_name_en', x.full_name_en,
      'full_name_ar', x.full_name_ar, 'me', x.id = me) order by (x.id = me) desc, x.full_name_en), '[]'::jsonb)
  into people
  from core.person x
  where x.deleted_at is null and x.active and x.kind = 'staff'
    and (x.id = me or x.manager_id = me or authz.is_admin());

  return pg_catalog.jsonb_build_object(
    'person', pg_catalog.jsonb_build_object('id', per.id, 'full_name_en', per.full_name_en,
      'full_name_ar', per.full_name_ar, 'job_title_en', per.job_title_en, 'job_title_ar', per.job_title_ar,
      'department_id', per.department_id, 'me', per.id = me),
    'cycle', pg_catalog.jsonb_build_object('start', c_start, 'end', c_end,
      'label', perf.appraisal_label(c_start)),
    'cycles', (select pg_catalog.jsonb_agg(perf.appraisal_start_of(
                 pg_catalog.date_part('year', perf.appraisal_cycle_start(today))::int - b) order by b)
               from pg_catalog.generate_series(0, back) b),
    'totals', pg_catalog.jsonb_build_object(
      'all', pg_catalog.jsonb_array_length(achs),
      'counted', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(achs) e where (e ->> 'counted')::boolean),
      'undated', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(achs) e where (e ->> 'undated')::boolean),
      'no_evidence', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(achs) e
                      where (e ->> 'no_evidence')::boolean and not (e ->> 'undated')::boolean),
      'deal_value', (select coalesce(pg_catalog.sum((e ->> 'deal_value')::numeric), 0) from pg_catalog.jsonb_array_elements(achs) e
                     where (e ->> 'counted')::boolean)),
    'achievements', achs, 'kpis', kpis, 'people', people);
end
$$;

-- My KPIs on the Overview is one persons counted share, so a typed KPI is not in it.
create or replace function overview.my_kpis(p_year integer)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'view');
  this_year int := pg_catalog.date_part('year', perf.appraisal_cycle_start(core.riyadh_today()))::int;
  y0 int := overview.first_year();
  e jsonb;
begin
  if p_year is null or p_year not between y0 and this_year + 1 then
    raise exception using errcode = 'P0001', message = 'overview.period_invalid';
  end if;
  e := perf.appraisal_evidence(me, perf.appraisal_start_of(p_year));
  return pg_catalog.jsonb_build_object(
    'year', p_year, 'years', (select pg_catalog.jsonb_agg(y order by y) from pg_catalog.generate_series(y0, this_year + 1) y),
    'from', e -> 'cycle' -> 'start', 'to', e -> 'cycle' -> 'end',
    'starts', (select pg_catalog.jsonb_object_agg(y, perf.appraisal_start_of(y)) from pg_catalog.generate_series(y0, this_year + 1) y),
    'rows', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'id', x.category_id, 'name_en', x.name_en, 'name_ar', x.name_ar, 'actual', x.mine, 'target', x.target,
          'pct', case when x.target > 0 then pg_catalog.round(100.0 * x.mine / x.target)::int end) order by x.o)
      from (select (k.v ->> 'category_id')::uuid as category_id, k.v ->> 'name_en' as name_en, k.v ->> 'name_ar' as name_ar,
                   (k.v ->> 'mine')::int as mine, (k.v ->> 'target')::int as target, k.o
            from pg_catalog.jsonb_array_elements(e -> 'kpis') with ordinality k (v, o)) x
      join perf.achievement_category c on c.id = x.category_id and not c.kpi_hidden and c.kpi_source = 'counted'), '[]'::jsonb));
end
$$;

-- ================================================================ the Data API's doors (V124) and the grants
create function api.kpi_measure_set(p_plan uuid, p_category uuid, p_values jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select perf.kpi_measure_set(p_plan, p_category, p_values) $$;
create function api.kpi_result_save(p_plan uuid, p_category uuid, p_month date, p_values jsonb,
                                    p_version int default null, p_reason text default null) returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select perf.kpi_result_save(p_plan, p_category, p_month, p_values, p_version, p_reason) $$;
create function api.kpi_result_remove(p_id uuid, p_version int, p_reason text) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select perf.kpi_result_remove(p_id, p_version, p_reason) $$;

grant execute on function
  perf.kpi_measure_set(uuid, uuid, jsonb), perf.kpi_result_save(uuid, uuid, date, jsonb, int, text),
  perf.kpi_result_remove(uuid, int, text) to authenticated;
grant execute on function
  api.kpi_measure_set(uuid, uuid, jsonb), api.kpi_result_save(uuid, uuid, date, jsonb, int, text),
  api.kpi_result_remove(uuid, int, text) to authenticated;
