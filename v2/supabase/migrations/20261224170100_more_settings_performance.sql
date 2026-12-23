-- Landing 84 (2 of 4) — performance: the appraisal year, the first year, the possible repeat and how far back one may
-- look become settings (V743 to V745). Forward-only (V103): every function changed here is the statement the database
-- held, with only the lines that held the value changed.
--   perf.appraisal_year_start  the month the appraisal year starts in (April)
--   overview.first_year        the one first year (2024), now read by plans, achievements and past work too
--   perf.repeat_rule           a new achievement may be a repeat: how many months back, how alike the titles (12, 60%)
--   perf.years_back            the earlier years offered on KPI pace and in the appraisal evidence (2 and 2)
-- Tests: MORE-03, MORE-04.

-- ================================================================ the appraisal year
-- A year's start is the month that was in force on 1 January of that year, so a change never moves a year that has
-- begun. A cycle that exists, open or locked, keeps its own dates: a whole-year cycle is its year, and a start that
-- would fall inside a cycle waits for the day after that cycle ends.
create function perf.appraisal_start_of(p_year int) returns date
language plpgsql stable security definer set search_path = ''
as $$
declare
  own date;
  s date;
  m int;
begin
  select min(c.starts_on) into own from appraisal.cycle c
  where c.deleted_at is null and pg_catalog.date_part('year', c.starts_on)::int = p_year
    and pg_catalog.date_part('day', c.starts_on) = 1 and c.ends_on = (c.starts_on + interval '1 year' - interval '1 day')::date;
  if own is not null then
    return own;
  end if;
  m := pg_catalog.array_position(array['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september',
                                       'october', 'november', 'december'],
         core.setting_at('perf.appraisal_year_start', null, pg_catalog.make_date(p_year, 1, 1)) #>> '{}');
  s := pg_catalog.make_date(p_year, coalesce(m, 4), 1);
  return coalesce((select max(c.ends_on) + 1 from appraisal.cycle c
                   where c.deleted_at is null and pg_catalog.date_part('day', c.starts_on) = 1
                     and c.ends_on = (c.starts_on + interval '1 year' - interval '1 day')::date
                     and s > c.starts_on and s <= c.ends_on), s);
end
$$;
comment on function perf.appraisal_start_of(int) is
  'Landing 84 (V743): the day the appraisal year of this year starts — a whole-year cycle''s own start, else the month in force on 1 January (perf.appraisal_year_start), never inside a cycle that exists.';

-- its last day: the cycle's own, else the day before the next year starts
create function perf.appraisal_end_of(p_year int) returns date
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select max(c.ends_on) from appraisal.cycle c
     where c.deleted_at is null and c.starts_on = perf.appraisal_start_of(p_year)
       and c.ends_on = (c.starts_on + interval '1 year' - interval '1 day')::date),
    perf.appraisal_start_of(p_year + 1) - 1)
$$;
comment on function perf.appraisal_end_of(int) is
  'Landing 84 (V743): the last day of the appraisal year that starts in this year.';

-- 2026-27; a year that starts in January is one calendar year, and says so
create function perf.appraisal_label(p_start date) returns text
language sql immutable set search_path = ''
as $$
  select pg_catalog.date_part('year', p_start)::int || case when pg_catalog.date_part('month', p_start) = 1 then ''
    else '-' || pg_catalog.right((pg_catalog.date_part('year', p_start)::int + 1)::text, 2) end
$$;
comment on function perf.appraisal_label(date) is 'The name of the appraisal year that starts on this day: 2026-27, or 2027 when it starts in January.';
revoke all on function perf.appraisal_start_of(int), perf.appraisal_end_of(int), perf.appraisal_label(date) from public;

create or replace function perf.appraisal_cycle_start(p_day date) returns date
language sql stable security definer set search_path = ''
as $$
  select max(s) from (
    select perf.appraisal_start_of(pg_catalog.date_part('year', p_day)::int - b) as s from pg_catalog.generate_series(0, 1) b
  ) x where s <= p_day
$$;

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
      'target', k.target, 'actual', k.actual, 'mine', k.mine) order by k.sort, k.code), '[]'::jsonb)
  into kpis
  from (
    select t.category_id, c.code, c.name_en, c.name_ar, c.sort, p.year,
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
    group by t.plan_id, t.category_id, c.code, c.name_en, c.name_ar, c.sort, p.year
  ) k;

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
      join perf.achievement_category c on c.id = x.category_id and not c.kpi_hidden), '[]'::jsonb));
end
$$;

-- ================================================================ the reports that follow the appraisal year
create or replace function report.year_of(p_follows text, p_day date) returns int
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.date_part('year', case when p_follows = 'appraisal' then perf.appraisal_cycle_start(p_day) else p_day end)::int
$$;

create function report.year_start(p_follows text, p_year int) returns date
language sql stable security definer set search_path = ''
as $$
  select case when p_follows = 'appraisal' then perf.appraisal_start_of(p_year) else pg_catalog.make_date(p_year, 1, 1) end
$$;
comment on function report.year_start(text, int) is
  'Landing 84 (V743): the first day of a year as a kind of report follows it — January, or the appraisal year''s own start.';
revoke all on function report.year_start(text, int) from public;

-- a period starts on the first of a month, a whole number of periods after its year began
create or replace function report.period_ok(p_follows text, p_months int, p_start date) returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_start is not null and pg_catalog.date_part('day', p_start) = 1
         and ((pg_catalog.date_part('year', p_start)::int * 12 + pg_catalog.date_part('month', p_start)::int)
              - (pg_catalog.date_part('year', y.s)::int * 12 + pg_catalog.date_part('month', y.s)::int)) % p_months = 0
  from (select report.year_start(p_follows, report.year_of(p_follows, p_start)) as s) y
$$;

create or replace function report.list(p_year integer DEFAULT NULL::integer)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('reports', 'view');
  w boolean := report.can_write();
  today date := core.riyadh_today();
  y0 int := overview.first_year();
  y1 int := pg_catalog.date_part('year', today)::int + 1;
  y int := coalesce(p_year, y1 - 1);
begin
  if y not between y0 and y1 then
    raise exception using errcode = 'P0001', message = 'report.period_invalid';
  end if;
  return pg_catalog.jsonb_build_object(
    'year', y, 'years', (select pg_catalog.jsonb_agg(g order by g) from pg_catalog.generate_series(y0, y1) g),
    -- the day each appraisal year starts, for the periods New report offers
    'starts', (select pg_catalog.jsonb_object_agg(g, perf.appraisal_start_of(g)) from pg_catalog.generate_series(y0, y1 + 1) g),
    'can_write', w, 'can_set_up', authz.is_admin(), 'department_id', report.department_of(me),
    'kinds', (select coalesce(pg_catalog.jsonb_agg(report.kind_json(k) order by k.months, k.created_at, k.id), '[]'::jsonb)
              from report.kind k where k.deleted_at is null
                and (k.shown or exists (select 1 from report.report r where r.kind_id = k.id and r.deleted_at is null))),
    'people', (select coalesce(pg_catalog.jsonb_agg(p.id order by p.full_name_en), '[]'::jsonb) from core.person p
               where w and p.active and p.deleted_at is null and p.kind = 'staff' and authz.can_of(p.id, 'reports.write')
                 and authz.level_of(p.id, 'reports') >= 'view'::core.level),
    -- the periods already taken, in every year: New report offers the others
    'taken', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind_id', r.kind_id, 'from', r.period_start)), '[]'::jsonb)
              from report.report r where w and r.deleted_at is null and r.department_id = report.department_of(me)),
    'rows', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'id', r.id, 'kind_id', r.kind_id, 'from', r.period_start, 'to', r.period_end, 'year', r.year,
                 'year_start', report.year_start((select k.follows from report.kind k where k.id = r.kind_id), r.year),
                 'status', r.status, 'number', r.number, 'due_on', r.due_on, 'issued_on', core.riyadh_day(r.issued_at),
                 'person_id', coalesce(r.issued_by, r.person_id),
                 'sections', case when r.status = 'issued' then pg_catalog.jsonb_array_length(r.snapshot -> 'sections')
                                  else (select pg_catalog.count(*)::int from report.section s
                                        where s.kind_id = r.kind_id and s.shown and s.deleted_at is null) end)
                 order by r.status, r.seq desc nulls first, r.period_end desc, r.due_on desc, r.id), '[]'::jsonb)
             from report.report r where r.deleted_at is null and r.year = y and report.sees(r.id, me)));
end
$$;

create or replace function report.get(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('reports', 'view');
  r report.report;
  k report.kind;
  n report.numbering;
  w boolean := report.can_write();
begin
  select * into r from report.report x where x.id = p_id and x.deleted_at is null;
  if r.id is null or not report.sees(r.id, me) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  select * into k from report.kind x where x.id = r.kind_id;
  select * into n from report.numbering;
  return pg_catalog.jsonb_build_object(
    'id', r.id, 'version', r.version, 'status', r.status, 'from', r.period_start, 'to', r.period_end, 'year', r.year,
    'year_start', report.year_start(k.follows, r.year),
    'due_on', r.due_on, 'number', r.number, 'issued_on', core.riyadh_day(r.issued_at), 'issued_by', r.issued_by,
    'person_id', r.person_id,
    'kind', report.kind_json(k) || case when r.status = 'issued' then coalesce(r.snapshot -> 'kind', '{}'::jsonb) else '{}'::jsonb end,
    'can_write', w and r.status = 'draft', 'ended', r.period_end < core.riyadh_today(),
    'next_number', case when w and r.status = 'draft' then report.number_of(r.year, report.next_seq(r.year), n) end,
    'sections', case when r.status = 'issued' then report.sections_kept(r.snapshot) else report.sections_now(r.id) end);
end
$$;

create or replace function report.head(p_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('kind_en', k.name_en, 'kind_ar', k.name_ar, 'months', k.months, 'follows', k.follows,
    'from', r.period_start, 'to', r.period_end, 'year', r.year, 'year_start', report.year_start(k.follows, r.year), 'number', r.number, 'status', r.status, 'due_on', r.due_on)
  from report.report r join report.kind k on k.id = r.kind_id where r.id = p_id
$$;

create or replace function appraisal.setup()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
begin
  return pg_catalog.jsonb_build_object(
    'starting', pg_catalog.jsonb_build_object(
      'pass_mark', appraisal.conf('pass_mark'), 'item_cap_pct', appraisal.conf('item_cap_pct'),
      'section_weights', appraisal.conf('section_weights'), 'grade_bands_start', appraisal.conf('grade_bands_start'),
      'can_edit', authz.level_of(me, 'settings.performance') = 'full'),
    -- the dates a new cycle starts from: the first appraisal year, from the one that holds today, that no cycle covers
    'next_cycle', (
      select pg_catalog.jsonb_build_object('name', perf.appraisal_label(perf.appraisal_start_of(y)),
               'starts_on', perf.appraisal_start_of(y), 'ends_on', perf.appraisal_end_of(y))
      from pg_catalog.generate_series(pg_catalog.date_part('year', perf.appraisal_cycle_start(core.riyadh_today()))::int,
                                      pg_catalog.date_part('year', core.riyadh_today())::int + 50) y
      where not exists (select 1 from appraisal.cycle c where c.deleted_at is null
                        and perf.appraisal_start_of(y) between c.starts_on and c.ends_on)
      order by y limit 1),
    'bands_saved', exists (select 1 from appraisal.grade_band g where g.deleted_at is null),
    'bands', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', b.label, 'from_pct', b.from_pct,
                'to_pct', b.to_pct) order by b.from_pct), '[]'::jsonb) from appraisal.bands() b),
    'points_tables', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', t.id, 'key', t.key, 'name_en', t.name_en, 'name_ar', t.name_ar, 'full_marks', t.full_marks,
        'bands', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('from_pct', b.from_pct, 'points', b.points)
                           order by b.from_pct), '[]'::jsonb)
                  from appraisal.points_band b where b.table_id = t.id and b.deleted_at is null),
        'used', (select pg_catalog.count(*)::int from appraisal.template_node n
                 join appraisal.template tp on tp.id = n.template_id and tp.deleted_at is null
                 where n.points_table_id = t.id and n.deleted_at is null)
                + (select pg_catalog.count(*)::int from appraisal.cycle_node n
                   join appraisal.cycle c on c.id = n.cycle_id and c.deleted_at is null
                   where n.points_table_id = t.id and n.deleted_at is null)) order by t.key), '[]'::jsonb)
      from appraisal.points_table t where t.deleted_at is null),
    'templates', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', t.id, 'name', t.name, 'notes', t.notes,
        'cycles', (select pg_catalog.count(*)::int from appraisal.cycle c where c.template_id = t.id and c.deleted_at is null),
        'nodes', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'id', n.id, 'parent_id', n.parent_id, 'kind', n.kind, 'code', n.code, 'title_en', n.title_en,
                    'title_ar', n.title_ar, 'weight', n.weight, 'sort', n.sort, 'definition', n.definition, 'unit', n.unit,
                    'target', n.target, 'direction', n.direction, 'source', n.source, 'scoring', n.scoring,
                    'points_table', (select p.key from appraisal.points_table p where p.id = n.points_table_id),
                    'rating_max', n.rating_max, 'cap_pct', n.cap_pct, 'hidden', n.hidden) order by n.sort, n.code), '[]'::jsonb)
                  from appraisal.template_node n where n.template_id = t.id and n.deleted_at is null))
        order by t.created_at desc, t.name), '[]'::jsonb)
      from appraisal.template t where t.deleted_at is null),
    'cycles', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', c.id, 'name', c.name, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'status', c.status,
        'pass_mark', c.pass_mark, 'template_id', c.template_id,
        'template_name', (select t.name from appraisal.template t where t.id = c.template_id and t.deleted_at is null),
        'appraisals', (select pg_catalog.count(*)::int from appraisal.appraisal a where a.cycle_id = c.id and a.deleted_at is null),
        'locked', (select pg_catalog.count(*)::int from appraisal.appraisal a
                   where a.cycle_id = c.id and a.deleted_at is null and a.step = 'locked'),
        'nodes', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'id', n.id, 'parent_id', n.parent_id, 'kind', n.kind, 'code', n.code, 'title_en', n.title_en,
                    'title_ar', n.title_ar, 'weight', n.weight, 'sort', n.sort, 'definition', n.definition, 'unit', n.unit,
                    'target', n.target, 'direction', n.direction, 'source', n.source, 'scoring', n.scoring,
                    'points_table', (select p.key from appraisal.points_table p where p.id = n.points_table_id),
                    'rating_max', n.rating_max, 'cap_pct', n.cap_pct, 'hidden', false,
                    'actual', (select ca.actual from appraisal.corporate_actual ca
                               where ca.cycle_node_id = n.id and ca.deleted_at is null)) order by n.sort, n.code), '[]'::jsonb)
                  from appraisal.cycle_node n where n.cycle_id = c.id and n.deleted_at is null))
        order by c.starts_on desc, c.name), '[]'::jsonb)
      from appraisal.cycle c where c.deleted_at is null));
end
$$;

-- ================================================================ the first year
-- One value (overview.first_year), read here without asking who is there: the checks below also hold for the system.
create function core.first_year() returns int
language sql stable security definer set search_path = ''
as $$ select coalesce((core.setting_at('overview.first_year', null, core.riyadh_today()) #>> '{}')::int, 2024) $$;
comment on function core.first_year() is
  'Landing 84 (V744): the first year a plan may be opened for, an achievement or past work dated in, and a year button offers.';
revoke all on function core.first_year() from public;

-- The floor under a date moves with the setting, so it is asked when a date is written and not of rows that stand:
-- raising the first year never makes an old record wrong.
alter table perf.achievement drop constraint achievement_happened_on_check;
create function perf.achievement_first_year() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.happened_on is not null and pg_catalog.date_part('year', new.happened_on)::int < core.first_year()
     and (tg_op = 'INSERT' or new.happened_on is distinct from old.happened_on) then
    raise exception using errcode = 'P0001', message = 'achievement.before_first_year';
  end if;
  return new;
end
$$;
comment on function perf.achievement_first_year() is
  'Landing 84 (V744): an achievement is never dated before the first year (overview.first_year); asked when the date is written.';
revoke all on function perf.achievement_first_year() from public;
create trigger first_year before insert or update of happened_on on perf.achievement
  for each row execute function perf.achievement_first_year();

alter table perf.plan drop constraint plan_year_check;
alter table perf.plan add constraint plan_year_check check (year between 2000 and 2100);
create function perf.plan_first_year() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.year < core.first_year() and (tg_op = 'INSERT' or new.year is distinct from old.year) then
    raise exception using errcode = 'P0001', message = 'plan.year_invalid', detail = new.year::text;
  end if;
  return new;
end
$$;
comment on function perf.plan_first_year() is
  'Landing 84 (V744): a plan is never opened for a year before the first year (overview.first_year); a plan that stands keeps its year.';
revoke all on function perf.plan_first_year() from public;
create trigger first_year before insert or update of year on perf.plan
  for each row execute function perf.plan_first_year();

create or replace function perf.achievement_refused(p_constraint text)
returns text
language sql immutable set search_path = ''
as $$
  select case p_constraint
    when 'achievement_title_check' then 'achievement.title_required'
    when 'achievement_notes_check' then 'achievement.notes_too_long'
    when 'achievement_count_check' then 'achievement.count_invalid'
    when 'achievement_deal_value_check' then 'achievement.value_invalid'
    when 'achievement_not_after_logged' then 'common.date_in_future'
    when 'achievement_ref_value_check' then 'achievement.ref_value_required'
    when 'achievement_ref_url_check' then 'achievement.ref_url_invalid'
    when 'achievement_ref_no_secrets' then 'achievement.ref_looks_secret'
    when 'achievement_participant_role_check' then 'achievement.role_too_long'
    else 'common.invalid' end
$$;

create or replace function perf.achievement_move(p_id uuid, p_to date, p_reason text, p_version integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  a perf.achievement := perf.achievement_editable(p_id);
  req uuid;
begin
  if nullif(pg_catalog.btrim(p_reason), '') is null then
    raise exception using errcode = 'P0001', message = 'common.reason_required';
  end if;
  if a.happened_on is null or p_to is null or core.month_of(p_to) >= core.month_of(a.happened_on) then
    raise exception using errcode = 'P0001', message = 'achievement.move_earlier_only';
  end if;
  perform core.check_version('perf.achievement', p_id, p_version, array['happened_on']);
  req := audit.begin('ui', 'achievement.moved', null, pg_catalog.btrim(p_reason));
  perform perf.quiet_if_past(array[p_id]);
  update perf.achievement set happened_on = p_to,
    period_moved_from = coalesce(period_moved_from, a.happened_on), period_move_reason = pg_catalog.btrim(p_reason),
    period_moved_by = me
  where id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'version', (select x.version from perf.achievement x where x.id = p_id),
                                       'request_id', req);
end
$$;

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

create or replace function perf.plan_open(p_department uuid, p_year integer, p_name text DEFAULT NULL::text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.performance', 'full');
  pid uuid;
  req uuid;
  held uuid;
begin
  if p_department is null or not exists (select 1 from core.department d where d.id = p_department and d.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if p_year is null or p_year < core.first_year() or p_year > pg_catalog.date_part('year', core.riyadh_today())::int + 1 then
    raise exception using errcode = 'P0001', message = 'plan.year_invalid', detail = p_year::text;
  end if;
  held := perf.plan_of(p_department, p_year);
  if held is not null then
    raise exception using errcode = '23505', message = 'plan.year_taken', detail = held::text;
  end if;
  req := audit.begin('ui', 'plan.opened', pg_catalog.jsonb_build_object('year', p_year));
  pid := perf.plan_open_inner(p_department, p_year, p_name);
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', pid, 'version', 1, 'request_id', req);
end
$$;

create or replace function perf.plans_open_missing(p_years integer[])
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  y int;
  d uuid;
  k int := 0;
begin
  perform audit.begin('system', 'plan.opened_missing', pg_catalog.jsonb_build_object('years', pg_catalog.to_jsonb(p_years)));
  for y in select distinct x from pg_catalog.unnest(p_years) x where x between core.first_year() and 2100 order by x loop
    for d in select dep.id from core.department dep where dep.deleted_at is null order by dep.code loop
      if perf.plan_of(d, y) is null then
        perform perf.plan_open_inner(d, y, null);
        k := k + 1;
      end if;
    end loop;
  end loop;
  perform audit.end();
  return k;
end
$$;

create or replace function perf.backfill_achievements(p_request jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'own');
  full_access boolean := authz.level_of(authz.me(), 'kpis') >= 'full';
  src jsonb := p_request -> 'source';
  last_day date := nullif(src ->> 'last_day', '')::date;
  r jsonb;
  i int := -1;
  day date;
  first_day date;
  owner uuid;
  dept uuid;
  pl uuid;
  c perf.achievement_category;
  pid uuid;
  val numeric;
  cur perf.achievement;
  aid uuid;
  req uuid;
  what text;
  ids uuid[] := '{}';
  touched uuid[] := '{}';
  held jsonb := '[]'::jsonb;
  updated jsonb := '[]'::jsonb;
  kept jsonb := '[]'::jsonb;
  repeats jsonb := '[]'::jsonb;
begin
  if p_request is null or pg_catalog.jsonb_typeof(p_request -> 'rows') is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_request -> 'rows') = 0 then
    raise exception using errcode = 'P0001', message = 'common.nothing_selected';
  end if;
  if coalesce(p_request ->> 'mode', 'achievements') <> 'achievements'
     or coalesce(p_request ->> 'origin', 'backfill') <> 'backfill' then
    raise exception using errcode = 'P0001', message = 'backfill.mode_invalid';
  end if;
  if src ->> 'kind' is null or src ->> 'kind' not in ('bd_monthly', 'partnerships', 'commercial_quarterly', 'improvements')
     or perf.period_last_day(src ->> 'period') is null or last_day is distinct from perf.period_last_day(src ->> 'period')
     or ((src ->> 'kind' = 'commercial_quarterly') <> (src ->> 'period' ~ 'Q')) then
    raise exception using errcode = 'P0001', message = 'backfill.source_required';
  end if;
  if last_day > core.riyadh_today() then
    raise exception using errcode = 'P0001', message = 'common.date_in_future';
  end if;
  req := audit.begin('ui', 'achievement.backfilled', pg_catalog.jsonb_build_object(
    'count', pg_catalog.jsonb_array_length(p_request -> 'rows'), 'source', src ->> 'kind', 'period', src ->> 'period'));
  for r in select x from pg_catalog.jsonb_array_elements(p_request -> 'rows') x loop
    i := i + 1;
    val := nullif(r ->> 'value', '')::numeric;
    if val < 0 then
      raise exception using errcode = 'P0001', message = 'achievement.value_invalid', detail = i::text;
    end if;
    -- A key already held: left out — or its deal value taken from a newer report (V502).
    select * into cur from perf.achievement a
    where a.import_key = nullif(r ->> 'import_key', '') and a.deleted_at is null;
    if cur.id is not null then
      if val is not null and val is distinct from cur.deal_value then
        if not perf.can_edit(me, cur) then
          raise exception using errcode = '42501', message = 'access.needs_level',
            detail = pg_catalog.jsonb_build_object('page', 'kpis', 'level', 'own', 'row', i)::text;
        end if;
        if cur.deal_value is null
           or (cur.value_report_kind is not null
               and perf.report_newer(src ->> 'kind', src ->> 'period', cur.value_report_kind, cur.value_report_period)) then
          begin
            update perf.achievement set deal_value = val, value_report_kind = src ->> 'kind',
              value_report_period = src ->> 'period'
            where id = cur.id;
          exception
            when check_violation then
              get stacked diagnostics what = constraint_name;
              raise exception using errcode = 'P0001', message = perf.achievement_refused(what), detail = i::text;
            when raise_exception then
              get stacked diagnostics what = message_text;
              raise exception using errcode = 'P0001', message = what, detail = i::text;
          end;
          updated := updated || pg_catalog.to_jsonb(cur.import_key);
          touched := touched || cur.id;
          first_day := least(coalesce(first_day, cur.happened_on), cur.happened_on);
          continue;
        end if;
        if cur.value_report_kind is null then
          kept := kept || pg_catalog.to_jsonb(cur.import_key);
          continue;
        end if;
      end if;
      held := held || pg_catalog.to_jsonb(cur.import_key);
      continue;
    end if;
    day := coalesce(nullif(r ->> 'happened_on', '')::date, last_day);
    if day < pg_catalog.make_date(core.first_year(), 1, 1) then
      raise exception using errcode = 'P0001', message = 'backfill.before_first_year', detail = i::text;
    end if;
    if day > core.riyadh_today() then
      raise exception using errcode = 'P0001', message = 'common.date_in_future', detail = i::text;
    end if;
    owner := case when coalesce((r ->> 'owner_unknown')::boolean, false) then null
                  else coalesce(nullif(r ->> 'person_id', '')::uuid, me) end;
    if owner is distinct from me and not full_access then
      raise exception using errcode = '42501', message = 'access.needs_level',
        detail = pg_catalog.jsonb_build_object('page', 'kpis', 'level', 'full', 'row', i)::text;
    end if;
    dept := coalesce((select p.department_id from core.person p where p.id = owner),
                     (select p.department_id from core.person p where p.id = me));
    if not perf.sees_department(me, dept) then
      raise exception using errcode = 'P0002', message = 'common.not_found', detail = i::text;
    end if;
    pl := perf.plan_of(dept, pg_catalog.date_part('year', day)::int);
    if pl is null then
      raise exception using errcode = 'P0001', message = 'achievement.no_plan',
        detail = i::text || ':' || pg_catalog.date_part('year', day)::int;
    end if;
    c := perf.category_in(pl, r ->> 'kind');
    if c.id is null then
      raise exception using errcode = 'P0002', message = 'list.unknown_value', detail = i::text;
    end if;
    -- A category's required reference is asked of live work only: the report stands as past work's evidence (V506).
    pid := nullif(r ->> 'organisation_id', '')::uuid;
    if pid is not null and not authz.can_see_as(me, 'partner.partner', pid) then
      raise exception using errcode = 'P0002', message = 'common.not_found', detail = i::text;
    end if;
    begin
      insert into perf.achievement (number, plan_id, department_id, category_id, partner_id, title, notes, deal_value,
                                    value_report_kind, value_report_period, happened_on, owner_id, origin, source_kind,
                                    source_period, date_from_report, import_key)
      values (perf.number_for(pg_catalog.date_part('year', day)::int), pl, dept, c.id, pid, pg_catalog.btrim(r ->> 'title'), nullif(pg_catalog.btrim(r ->> 'notes'), ''), val,
              case when val is not null then src ->> 'kind' end, case when val is not null then src ->> 'period' end,
              day, owner, 'backfill', src ->> 'kind', src ->> 'period', nullif(r ->> 'happened_on', '') is null,
              nullif(r ->> 'import_key', ''))
      returning id into aid;
    exception
      when check_violation or not_null_violation then
        get stacked diagnostics what = constraint_name;
        raise exception using errcode = 'P0001', message = perf.achievement_refused(coalesce(what, 'achievement_title_check')),
          detail = i::text;
      when raise_exception then
        get stacked diagnostics what = message_text;
        raise exception using errcode = 'P0001', message = what, detail = i::text;
    end;
    ids := ids || aid;
    first_day := least(coalesce(first_day, day), day);
    -- V531: a paste never prompts; it names the rows that may repeat an earlier achievement.
    if pid is not null then
      repeats := repeats || (select pg_catalog.jsonb_build_object('row', i, 'id', aid, 'matches', m)
                             from (select perf.repeats_for(me, pid, c.code, r ->> 'title', day, aid) as m) x
                             where m <> '[]'::jsonb);
    end if;
  end loop;
  if first_day is not null then
    perform audit.happened(least(first_day, core.riyadh_today() - 1));    -- past work tells nobody (V491)
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object(
    'request_id', case when pg_catalog.cardinality(ids) + pg_catalog.cardinality(touched) > 0 then req end,
    'saved', pg_catalog.cardinality(ids), 'ids', pg_catalog.to_jsonb(ids),
    'held', held, 'updated', updated, 'kept', kept, 'repeats', repeats);
end
$$;

create or replace function work.backfill_tasks(p_request jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := authz.require('tasks', 'own');
  src jsonb := p_request -> 'source';
  last_day date := nullif(src ->> 'last_day', '')::date;
  r jsonb;
  i int := -1;
  day date;
  first_day date;
  owner uuid;
  team uuid;
  st work.task_status;
  pid uuid;
  tid uuid;
  req uuid;
  what text;
  ids uuid[] := '{}';
  held jsonb := '[]'::jsonb;
begin
  if p_request is null or pg_catalog.jsonb_typeof(p_request -> 'rows') is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_request -> 'rows') = 0 then
    raise exception using errcode = 'P0001', message = 'common.nothing_selected';
  end if;
  if coalesce(p_request ->> 'mode', 'tasks') <> 'tasks' or coalesce(p_request ->> 'origin', 'backfill') <> 'backfill' then
    raise exception using errcode = 'P0001', message = 'backfill.mode_invalid';
  end if;
  if src ->> 'kind' is null or src ->> 'period' is null or last_day is null then
    raise exception using errcode = 'P0001', message = 'backfill.source_required';
  end if;
  if last_day > core.riyadh_today() then
    raise exception using errcode = 'P0001', message = 'common.date_in_future';
  end if;
  req := audit.begin('ui', 'task.backfilled', pg_catalog.jsonb_build_object(
    'count', pg_catalog.jsonb_array_length(p_request -> 'rows'), 'source', src ->> 'kind', 'period', src ->> 'period'));
  for r in select x from pg_catalog.jsonb_array_elements(p_request -> 'rows') x loop
    i := i + 1;
    if nullif(r ->> 'import_key', '') is not null
       and exists (select 1 from work.task t where t.import_key = r ->> 'import_key' and t.deleted_at is null) then
      held := held || pg_catalog.to_jsonb(r ->> 'import_key');
      continue;
    end if;
    day := coalesce(nullif(r ->> 'happened_on', '')::date, last_day);
    if day < pg_catalog.make_date(core.first_year(), 1, 1) then
      raise exception using errcode = 'P0001', message = 'backfill.before_first_year', detail = i::text;
    end if;
    if day > core.riyadh_today() then
      raise exception using errcode = 'P0001', message = 'common.date_in_future', detail = i::text;
    end if;
    owner := case when coalesce((r ->> 'owner_unknown')::boolean, false) then null
                  else coalesce(nullif(r ->> 'person_id', '')::uuid, me) end;
    if owner is distinct from me and not authz.can('tasks.assign') then
      raise exception using errcode = '42501', message = 'access.needs_capability', detail = 'tasks.assign';
    end if;
    pid := nullif(r ->> 'organisation_id', '')::uuid;
    if pid is not null and not authz.can_see_as(me, 'partner.partner', pid) then
      raise exception using errcode = 'P0002', message = 'common.not_found', detail = i::text;
    end if;
    st := coalesce(work.status_of(nullif(r ->> 'kind', '')), work.status_of('done'));
    if st.id is null then
      raise exception using errcode = 'P0002', message = 'list.unknown_value', detail = i::text;
    end if;
    team := coalesce((select p.team_id from core.person p where p.id = owner),
                     (select p.team_id from core.person p where p.id = me));
    if team is null then
      raise exception using errcode = 'P0001', message = 'task.team_required', detail = i::text;
    end if;
    begin
      insert into work.task (number, title, notes, owner_id, team_id, department_id, status_id, work_type, partner_id,
                             origin, happened_on, closed_at, closed_by, source_kind, source_period, date_from_report,
                             import_key)
      values (core.format_number('TSK', pg_catalog.date_part('year', day)::int,                      -- V531
                                 core.next_number('task', pg_catalog.date_part('year', day)::int)),
              pg_catalog.btrim(r ->> 'title'), nullif(pg_catalog.btrim(r ->> 'notes'), ''), owner, team,
              (select t.department_id from core.team t where t.id = team), st.id,
              case when pid is null then 'internal' else 'client' end, pid, 'backfill', day,
              case when st.meaning in ('done', 'cancelled') then core.clock() end,
              case when st.meaning in ('done', 'cancelled') then me end,
              src ->> 'kind', src ->> 'period', nullif(r ->> 'happened_on', '') is null,
              nullif(r ->> 'import_key', ''))
      returning id into tid;
    exception
      when check_violation then
        get stacked diagnostics what = constraint_name;
        raise exception using errcode = 'P0001',
          message = case when what in ('task_source_kind_check', 'task_source_period_check', 'task_source_on_backfill')
                         then 'backfill.source_required' else work.task_refused(what) end,
          detail = i::text;
      when not_null_violation then
        raise exception using errcode = 'P0001', message = 'task.title_required', detail = i::text;
    end;
    if st.meaning <> 'not_started' then
      insert into work.task_status_change (task_id, from_status_id, to_status_id, happened_on)
      values (tid, (select s.id from work.task_status s where s.is_default and s.deleted_at is null), st.id, day);
    end if;
    ids := ids || tid;
    first_day := least(coalesce(first_day, day), day);
  end loop;
  if first_day is not null then
    perform audit.happened(least(first_day, core.riyadh_today() - 1));    -- past work tells nobody (V491)
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', case when pg_catalog.cardinality(ids) > 0 then req end,
                                       'saved', pg_catalog.cardinality(ids), 'ids', pg_catalog.to_jsonb(ids),
                                       'held', held);
end
$$;

-- ================================================================ the possible repeat
-- How alike two titles must be, 0 to 1. What a person marked as a repeat (repeat_of) is theirs and is never re-judged:
-- the rule only decides what is shown when a new achievement is written.
create or replace function perf.repeat_threshold() returns numeric
language sql stable security definer set search_path = ''
as $$ select (core.setting_at('perf.repeat_rule', null, core.riyadh_today()) ->> 'likeness')::numeric / 100 $$;

create or replace function perf.repeats_for(p_person uuid, p_partner uuid, p_category text, p_title text, p_on date, p_exclude uuid DEFAULT NULL::uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', x.id, 'number', x.number, 'title', x.title, 'happened_on', x.happened_on, 'score', pg_catalog.round(x.score::numeric, 2))
      order by x.score desc, x.happened_on desc), '[]'::jsonb)
  from (
    select a.id, a.number, a.title, a.happened_on,
           extensions.similarity(norm.fold(a.title), norm.fold(p_title)) as score
    from perf.achievement a
    join perf.achievement_category c on c.id = a.category_id
    where p_partner is not null and nullif(pg_catalog.btrim(p_title), '') is not null
      and a.partner_id = p_partner and a.deleted_at is null and a.id is distinct from p_exclude
      and c.code = pg_catalog.upper(pg_catalog.btrim(p_category))
      and a.happened_on between (coalesce(p_on, core.riyadh_today()) - pg_catalog.make_interval(months =>
                                 (core.setting_at('perf.repeat_rule', null, core.riyadh_today()) ->> 'months')::int))::date
                            and coalesce(p_on, core.riyadh_today())
      and perf.sees_department(p_person, a.department_id)
  ) x
  where x.score >= perf.repeat_threshold()
$$;

-- ================================================================ the years KPI pace looks back on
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
