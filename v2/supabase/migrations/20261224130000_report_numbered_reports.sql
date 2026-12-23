-- Landing 79 — numbered reports (boards 46 to 52; V715 to V719).
--
-- A report covers a period (a month, a quarter, a half or a year) and is made of sections. A draft reads its figures
-- live; issuing it gives it the next number, keeps every figure as it stood and closes it for good. What is set by
-- clicks, by an admin: the kinds of report, their sections, the plan indicators, the numbering and the exports.
--
--   * report.kind — a kind of report: its name, how many months it covers, which year it follows (the department's,
--     January to December, or the appraisal's, April to March), the day it is due, its exports;
--   * report.section — one section of a kind: a type the app can fill (report.section_types), a name of one's own,
--     shown or hidden, in order;
--   * report.indicator — one line of the Plan indicators section: a KPI, a Finance figure, or a figure typed by hand;
--   * report.numbering — one row: prefix, format, digits, the next number, when it starts again;
--   * report.report — one report of one department; report.line — a challenge, a target or a note typed into it;
--     report.figure — a target or an actual typed for an indicator;
--   * the starting rows: Monthly and Quarterly with the sections of the boards, and the number RPT-year-001;
--   * the Overview's Reports block and its "Report to issue" (V717).
-- Forward-only (V103). No existing row changes; no money touched: every figure is read, none is written.

create schema report;
comment on schema report is 'Numbered reports: their kinds, sections and numbering, and each report (Landing 79).';
grant usage on schema report to authenticated;

-- ================================================================ what an admin arranges
-- Every section the app can fill, and the page whose level it needs. A type may be used more than once only when it is
-- typed by hand. Adding one is a line here and a component.
create function report.section_types() returns table (type text, page text, typed boolean, sort int)
language sql immutable security invoker set search_path = ''
as $$
  values ('results', 'finance', false, 1), ('kpi_pace', 'kpis', false, 2), ('pipeline', 'pipeline', false, 3),
         ('achievements', 'kpis', false, 4), ('challenges', null, true, 5), ('next_targets', null, true, 6),
         ('plan_indicators', 'kpis', false, 7), ('finance_summary', 'finance', false, 8), ('notes', null, true, 9)
$$;

create table report.kind (
  id uuid primary key default gen_random_uuid(),
  name_en text not null check (pg_catalog.btrim(name_en) <> '' and pg_catalog.length(name_en) <= 60),
  name_ar text check (pg_catalog.btrim(name_ar) <> '' and pg_catalog.length(name_ar) <= 60),
  months int not null check (months in (1, 3, 6, 12)),
  follows text not null default 'department' check (follows in ('department', 'appraisal')),
  due_day int not null default 5 check (due_day between 1 and 28),
  pdf boolean not null default true,
  pptx boolean not null default true,
  csv boolean not null default true,
  english boolean not null default true,
  arabic boolean not null default true,
  shown boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  constraint kind_one_language check (english or arabic)
);
comment on table report.kind is 'A kind of report: how many months it covers, the year it follows, its due day, its exports.';

create table report.section (
  id uuid primary key default gen_random_uuid(),
  kind_id uuid not null references report.kind (id),
  type text not null,
  name_en text check (pg_catalog.btrim(name_en) <> '' and pg_catalog.length(name_en) <= 60),
  name_ar text check (pg_catalog.btrim(name_ar) <> '' and pg_catalog.length(name_ar) <= 60),
  shown boolean not null default true,
  sort int not null,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
comment on table report.section is 'A section of a kind of report: its type, its name, its place, shown or hidden.';

create table report.indicator (
  id uuid primary key default gen_random_uuid(),
  kind_id uuid not null references report.kind (id),
  source text not null check (source in ('revenue', 'cost', 'profit', 'bookings', 'kpi_count', 'kpi_value', 'typed')),
  category_code text,                                                   -- a KPI's category, by code: the same every year
  name_en text check (pg_catalog.btrim(name_en) <> '' and pg_catalog.length(name_en) <= 80),
  name_ar text check (pg_catalog.btrim(name_ar) <> '' and pg_catalog.length(name_ar) <= 80),
  percent boolean not null default false,                               -- a typed figure that is a rate
  shown boolean not null default true,
  sort int not null,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  constraint indicator_kpi_has_category check ((source in ('kpi_count', 'kpi_value')) = (category_code is not null)),
  constraint indicator_typed_has_name check (source <> 'typed' or name_en is not null or name_ar is not null)
);
comment on table report.indicator is 'A line of the Plan indicators section: a KPI, a Finance figure, or one typed by hand.';

create table report.numbering (
  id uuid primary key default gen_random_uuid(),
  prefix text not null default 'RPT' check (prefix ~ '^[A-Z0-9]{1,8}$'),
  format text not null default 'prefix_year_number' check (format in ('prefix_year_number', 'year_number', 'prefix_number')),
  digits int not null default 3 check (digits between 1 and 6),
  restarts text not null default 'year' check (restarts in ('year', 'never')),
  next_number int check (next_number between 1 and 999999),             -- set by hand, for the year below
  next_year int,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  constraint numbering_year_in_it check (restarts = 'never' or format <> 'prefix_number'),
  constraint numbering_next_together check ((next_number is null) = (next_year is null))
);
comment on table report.numbering is 'How issued reports are numbered: one row for the app (V716).';

-- ================================================================ the reports
create table report.report (
  id uuid primary key default gen_random_uuid(),
  kind_id uuid not null references report.kind (id),
  department_id uuid not null references core.department (id),
  period_start date not null,
  period_end date not null check (period_end > period_start),
  year int not null,                                                    -- the year it follows starts in this one
  person_id uuid not null references core.person (id),                  -- Responsible: prepares it and issues it
  due_on date not null,
  status text not null default 'draft' check (status in ('draft', 'issued')),
  revision int not null default 0,                                      -- moves with every typed line or figure
  number text unique,
  seq int,
  issued_at timestamptz,
  issued_by uuid references core.person (id),
  snapshot jsonb,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  constraint report_issued_whole check ((status = 'issued') = (number is not null) and (number is null) = (snapshot is null)
    and (number is null) = (issued_at is null) and (number is null) = (issued_by is null) and (number is null) = (seq is null))
);
comment on table report.report is
  'One report of one department for one period: a draft reads live; an issued one keeps its figures and never changes (V715).';
create unique index report_one_per_period on report.report (department_id, kind_id, period_start) where deleted_at is null;

create table report.line (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references report.report (id),
  section_id uuid not null references report.section (id),
  body text not null check (pg_catalog.btrim(body) <> '' and pg_catalog.length(body) <= 2000),
  person_id uuid references core.person (id),
  on_day date,
  open boolean not null default true,
  sort int not null,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
comment on table report.line is 'A line typed into a report: a challenge (open or solved), a target with its day, or a note.';

create table report.figure (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references report.report (id),
  indicator_id uuid not null references report.indicator (id),
  target numeric(16,2) check (target >= 0),
  actual numeric(16,2),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
comment on table report.figure is 'A target or an actual typed into a report for one plan indicator.';
create unique index figure_one_per_indicator on report.figure (report_id, indicator_id) where deleted_at is null;

create unique index numbering_one_row on report.numbering ((true));

alter table report.kind enable row level security;
alter table report.section enable row level security;
alter table report.indicator enable row level security;
alter table report.numbering enable row level security;
alter table report.report enable row level security;
alter table report.line enable row level security;
alter table report.figure enable row level security;
select audit.track(t::regclass) from pg_catalog.unnest(array['report.kind', 'report.section', 'report.indicator',
  'report.numbering', 'report.report', 'report.line', 'report.figure']) t;
select core.index_foreign_keys('report');

-- An issued report never changes, by any road — an Undo included (V715).
create function report.frozen() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'report' then
    if old.status = 'issued' then
      raise exception using errcode = 'P0001', message = 'report.issued', detail = old.number;
    end if;
    return new;
  end if;
  if exists (select 1 from report.report r where r.id = new.report_id and r.status = 'issued') then
    raise exception using errcode = 'P0001', message = 'report.issued';
  end if;
  return new;
end
$$;
create trigger frozen before update on report.report for each row execute function report.frozen();
create trigger frozen before insert or update on report.line for each row execute function report.frozen();
create trigger frozen before insert or update on report.figure for each row execute function report.frozen();

-- ================================================================ the starting rows
select audit.begin('system', 'report.started');
insert into report.numbering default values;
with k as (
  insert into report.kind (name_en, name_ar, months, due_day)
  values ('Monthly', 'شهري', 1, 5), ('Quarterly', 'ربع سنوي', 3, 8) returning id, months
), s as (
  insert into report.section (kind_id, type, shown, sort)
  select k.id, t.type, t.type not in ('finance_summary', 'notes') and (t.type <> 'plan_indicators' or k.months = 3), t.sort
  from k cross join report.section_types() t
)
insert into report.indicator (kind_id, source, sort)
select k.id, i.source, i.sort::int from k
cross join pg_catalog.unnest(array['revenue', 'profit', 'bookings']) with ordinality i (source, sort) where k.months = 3;
select audit.end();

-- ================================================================ who may do what (V718)
create function report.can_write() returns boolean
language sql stable security definer set search_path = ''
as $$ select authz.level('reports') >= 'view'::core.level and authz.can('reports.write') $$;

create function report.require_write() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('reports', 'view');
begin
  if not report.can_write() then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', 'reports', 'capability', 'reports.write')::text;
  end if;
  return me;
end
$$;

create function report.require_setup() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('reports', 'view');
begin
  if not authz.is_admin() then
    raise exception using errcode = '42501', message = 'access.settings_admins_only';
  end if;
  return me;
end
$$;

-- An issued report is read by everyone with Reports in its department; a draft by those who write reports.
create function report.sees(p_id uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select authz.level_of(p_person, 'reports') >= 'view'::core.level and perf.sees_department(p_person, r.department_id)
           and (r.status = 'issued' or authz.can_of(p_person, 'reports.write'))
    from report.report r where r.id = p_id), false)
$$;
create function report.sees_line(p_id uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select report.sees(l.report_id, p_person) from report.line l where l.id = p_id), false) $$;
create function report.sees_figure(p_id uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select report.sees(f.report_id, p_person) from report.figure f where f.id = p_id), false) $$;

create function report.department_of(p_person uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce((select p.department_id from core.person p where p.id = p_person),
    (select d.id from core.department d where d.active and d.deleted_at is null
     order by (exists (select 1 from perf.plan p where p.department_id = d.id and p.deleted_at is null)) desc, d.code limit 1))
$$;

-- ================================================================ periods and numbers
-- The first month of the year a kind follows: January, or April for the appraisal's.
create function report.year_of(p_follows text, p_day date) returns int
language sql immutable security invoker set search_path = ''
as $$
  select pg_catalog.date_part('year', case when p_follows = 'appraisal' then p_day - interval '3 months' else p_day end)::int
$$;

create function report.period_ok(p_follows text, p_months int, p_start date) returns boolean
language sql immutable security invoker set search_path = ''
as $$
  select p_start is not null and pg_catalog.date_part('day', p_start) = 1
         and (pg_catalog.date_part('month', p_start)::int - case when p_follows = 'appraisal' then 4 else 1 end + 12) % p_months = 0
$$;

create function report.number_of(p_year int, p_seq int, n report.numbering) returns text
language sql immutable security invoker set search_path = ''
as $$
  select case n.format when 'prefix_number' then n.prefix || '-' when 'year_number' then p_year::text || '-'
              else n.prefix || '-' || p_year::text || '-' end
         || pg_catalog.lpad(p_seq::text, greatest(n.digits, pg_catalog.length(p_seq::text)), '0')
$$;

create function report.used_number(p_year int) returns int
language sql stable security definer set search_path = ''
as $$
  select coalesce(pg_catalog.max(r.seq), 0) from report.report r, report.numbering n
  where r.status = 'issued' and (n.restarts = 'never' or r.year = p_year)
$$;

-- The next number of a year: one after the last used, or the one an admin set when that is higher.
create function report.next_seq(p_year int) returns int
language sql stable security definer set search_path = ''
as $$
  select greatest(report.used_number(p_year) + 1,
                  case when n.restarts = 'never' or n.next_year = p_year then n.next_number end)
  from report.numbering n
$$;

create function report.head(p_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('kind_en', k.name_en, 'kind_ar', k.name_ar, 'months', k.months, 'follows', k.follows,
    'from', r.period_start, 'to', r.period_end, 'year', r.year, 'number', r.number, 'status', r.status, 'due_on', r.due_on)
  from report.report r join report.kind k on k.id = r.kind_id where r.id = p_id
$$;

-- ================================================================ what each section reads
-- The department's KPIs over a period: each target the sum of its months, its pace against the part of the period that
-- has passed — the rules of KPI pace (V449, V670, V713).
create function report.kpi_rows(p_department uuid, p_from date, p_to date) returns jsonb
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
           pg_catalog.min(c.sort) as sort, pg_catalog.sum(x.target) as target, pg_catalog.sum(x.target * month.share) as due,
           (pg_catalog.array_agg(q.person_id order by p.year desc) filter (where q.person_id is not null))[1] as person_id,
           pg_catalog.array_agg(distinct g.category_id) as categories
    from perf.target g
    join month on month.m = g.month
    join perf.plan p on p.id = g.plan_id and p.deleted_at is null and p.status <> 'draft' and p.department_id = p_department
    join perf.achievement_category c on c.id = g.category_id and c.scope <> 'personal' and not c.kpi_hidden
    left join perf.kpi_responsible q on q.plan_id = p.id and q.category_id = c.id and q.deleted_at is null
    cross join lateral (
      select 'count'::text as measure, g.target_count::numeric as target
      where g.target_count > 0 or g.target_value is null
      union all
      select 'value', g.target_value where g.target_value is not null) x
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
      'target', v.target, 'actual', v.actual, 'pace', perf.pace_pct(v.actual, v.target, v.share),
      'status', perf.pace_status(perf.pace_pct(v.actual, v.target, v.share), v.target, v.share))
      order by v.sort, v.code, v.measure), '[]'::jsonb) from v
$$;

create function report.achievements(p_department uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with a as (
    select x.id, x.number, x.happened_on, c.code, c.name_en, c.name_ar, c.sort
    from perf.achievement x join perf.achievement_category c on c.id = x.category_id and c.scope <> 'personal'
    where x.deleted_at is null and not x.draft and x.department_id = p_department and x.happened_on between p_from and p_to
  )
  select pg_catalog.jsonb_build_object(
    'total', (select pg_catalog.count(*)::int from a),
    'categories', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code', g.code, 'name_en', g.name_en,
                                     'name_ar', g.name_ar, 'count', g.n) order by g.n desc, g.sort, g.code)
                            from (select a.code, pg_catalog.max(a.name_en) as name_en, pg_catalog.max(a.name_ar) as name_ar,
                                         pg_catalog.min(a.sort) as sort, pg_catalog.count(*)::int as n from a group by a.code) g), '[]'::jsonb),
    'rows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', l.id, 'number', l.number,
                              'on', l.happened_on, 'en', perf.line_of(l.id, 'en'), 'ar', perf.line_of(l.id, 'ar'))
                              order by l.happened_on desc, l.number desc)
                      from (select * from a order by a.happened_on desc, a.number desc limit 200) l), '[]'::jsonb))
$$;

-- The plan indicators: a KPI's own target and actual; a Finance figure with its typed target; or both typed.
create function report.indicators(p_id uuid) returns jsonb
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
        'id', v.id, 'source', v.source, 'name_en', v.name_en, 'name_ar', v.name_ar, 'percent', v.percent,
        'finance', v.finance, 'hidden', v.finance and not money,
        'target', case when v.finance and not money then null else v.target end, 'actual', v.actual,
        'pace', case when v.finance and not money then null else v.pace end,
        'status', case when v.finance and not money then 'not_measured' else v.status end) order by v.sort, v.id)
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
                             and e.v ->> 'measure' = case i.source when 'kpi_value' then 'value' else 'count' end limit 1) k on true
        left join lateral (select x.name_en, x.name_ar from perf.achievement_category x join perf.plan p on p.id = x.plan_id
                           where x.code = i.category_code and x.deleted_at is null and p.department_id = r.department_id
                           order by p.year desc limit 1) c on true
        where i.kind_id = r.kind_id and i.shown and i.deleted_at is null) x) v), '[]'::jsonb);
end
$$;

create function report.lines(p_report uuid, p_section uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('lines', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', l.id,
    'body', l.body, 'person_id', l.person_id, 'on', l.on_day, 'open', l.open) order by l.sort, l.id), '[]'::jsonb))
  from report.line l where l.report_id = p_report and l.section_id = p_section and l.deleted_at is null
$$;

-- A draft's sections as they read now, for this person: a section whose page they may not open says so and holds nothing.
create function report.sections_now(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r report.report;
  s record;
  outp jsonb := '[]'::jsonb;
  d jsonb;
  closed boolean;
begin
  select * into r from report.report x where x.id = p_id;
  for s in
    select x.id, x.type, x.name_en, x.name_ar, t.page
    from report.section x join report.section_types() t on t.type = x.type
    where x.kind_id = r.kind_id and x.shown and x.deleted_at is null order by x.sort, x.id
  loop
    closed := s.page is not null and authz.level(s.page) < 'view'::core.level;
    d := case when closed then null
      when s.type = 'results' then pg_catalog.jsonb_build_object(
        'now', finance.period_figures(r.period_start, r.period_end) - 'months',
        'before', finance.period_figures((r.period_start - interval '1 year')::date,
                                         (r.period_start - interval '1 year' + (r.period_end - r.period_start + 1) * interval '1 day'
                                          - interval '1 day')::date) - 'months')
      when s.type = 'kpi_pace' then pg_catalog.jsonb_build_object('rows', report.kpi_rows(r.department_id, r.period_start, r.period_end))
      when s.type = 'pipeline' then pg_catalog.jsonb_build_object('tenders', overview.funnel_rows('tenders'),
                                                                  'partnerships', overview.funnel_rows('partnerships'))
      when s.type = 'achievements' then report.achievements(r.department_id, r.period_start, r.period_end)
      when s.type = 'plan_indicators' then pg_catalog.jsonb_build_object('rows', report.indicators(r.id))
      when s.type = 'finance_summary' then finance.period_figures(r.period_start, r.period_end)
      else report.lines(r.id, s.id) end;
    outp := outp || pg_catalog.jsonb_build_object('id', s.id, 'type', s.type, 'name_en', s.name_en, 'name_ar', s.name_ar,
                                                  'page', s.page, 'closed', closed, 'data', d);
  end loop;
  return outp;
end
$$;

-- An issued report as this person may read it: the kept figures, without the ones a page closed to them holds.
create function report.sections_kept(p_snapshot jsonb) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  money boolean := authz.level('finance') >= 'view'::core.level;
begin
  return coalesce((
    select pg_catalog.jsonb_agg(
      case when s.v ->> 'page' is not null and authz.level(s.v ->> 'page') < 'view'::core.level
             then s.v || '{"closed": true, "data": null}'::jsonb
           when s.v ->> 'type' = 'plan_indicators' and not money
             then pg_catalog.jsonb_set(s.v, '{data,rows}', coalesce((
               select pg_catalog.jsonb_agg(case when (i.v ->> 'finance')::boolean
                 then i.v || '{"hidden": true, "target": null, "actual": null, "pace": null, "status": "not_measured"}'::jsonb
                 else i.v end order by i.o)
               from pg_catalog.jsonb_array_elements(s.v #> '{data,rows}') with ordinality i (v, o)), '[]'::jsonb))
           else s.v end order by s.o)
    from pg_catalog.jsonb_array_elements(p_snapshot -> 'sections') with ordinality s (v, o)), '[]'::jsonb);
end
$$;

-- ================================================================ reading
create function report.kind_json(k report.kind) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('id', k.id, 'name_en', k.name_en, 'name_ar', k.name_ar, 'months', k.months,
    'follows', k.follows, 'due_day', k.due_day, 'pdf', k.pdf, 'pptx', k.pptx, 'csv', k.csv, 'english', k.english,
    'arabic', k.arabic, 'shown', k.shown, 'version', k.version)
$$;

create function report.list(p_year int default null) returns jsonb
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
                 'status', r.status, 'number', r.number, 'due_on', r.due_on, 'issued_on', core.riyadh_day(r.issued_at),
                 'person_id', coalesce(r.issued_by, r.person_id),
                 'sections', case when r.status = 'issued' then pg_catalog.jsonb_array_length(r.snapshot -> 'sections')
                                  else (select pg_catalog.count(*)::int from report.section s
                                        where s.kind_id = r.kind_id and s.shown and s.deleted_at is null) end)
                 order by r.status, r.seq desc nulls first, r.period_end desc, r.due_on desc, r.id), '[]'::jsonb)
             from report.report r where r.deleted_at is null and r.year = y and report.sees(r.id, me)));
end
$$;

create function report.get(p_id uuid) returns jsonb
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
    'due_on', r.due_on, 'number', r.number, 'issued_on', core.riyadh_day(r.issued_at), 'issued_by', r.issued_by,
    'person_id', r.person_id,
    'kind', report.kind_json(k) || case when r.status = 'issued' then coalesce(r.snapshot -> 'kind', '{}'::jsonb) else '{}'::jsonb end,
    'can_write', w and r.status = 'draft', 'ended', r.period_end < core.riyadh_today(),
    'next_number', case when w and r.status = 'draft' then report.number_of(r.year, report.next_seq(r.year), n) end,
    'sections', case when r.status = 'issued' then report.sections_kept(r.snapshot) else report.sections_now(r.id) end);
end
$$;

-- ================================================================ writing a draft
-- A draft open for writing at the version the screen read; refused when it is issued, gone, or changed since.
create function report.draft_for(p_id uuid, p_version int) returns report.report
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := report.require_write();
  r report.report;
begin
  select * into r from report.report x where x.id = p_id and x.deleted_at is null for update;
  if r.id is null or not report.sees(r.id, me) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if r.status = 'issued' then
    raise exception using errcode = 'P0001', message = 'report.issued', detail = r.number;
  end if;
  if r.version is distinct from p_version then
    raise exception using errcode = 'P0001', message = 'common.conflict',
      detail = pg_catalog.jsonb_build_object('field', 'report', 'version', r.version, 'by', r.updated_by)::text;
  end if;
  return r;
end
$$;

create function report.check_person(p_person uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_person is null or not exists (select 1 from core.person p where p.id = p_person and p.active and p.deleted_at is null
       and authz.level_of(p.id, 'reports') >= 'view'::core.level and authz.can_of(p.id, 'reports.write')) then
    raise exception using errcode = 'P0001', message = 'report.person_invalid';
  end if;
end
$$;

-- A new draft. The challenges still open in the last report of the same kind come along; the rest is read live.
create function report.add(p_kind uuid, p_start date, p_person uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := report.require_write();
  k report.kind;
  dept uuid := report.department_of(me);
  y int;
  last_id uuid;
  req uuid;
  new_id uuid;
begin
  select * into k from report.kind x where x.id = p_kind and x.deleted_at is null and x.shown;
  if k.id is null then
    raise exception using errcode = 'P0001', message = 'report.kind_invalid';
  end if;
  y := report.year_of(k.follows, p_start);
  if not report.period_ok(k.follows, k.months, p_start) or y < overview.first_year()
     or y > pg_catalog.date_part('year', core.riyadh_today())::int + 1 then
    raise exception using errcode = 'P0001', message = 'report.period_invalid';
  end if;
  perform report.check_person(coalesce(p_person, me));
  if exists (select 1 from report.report r where r.department_id = dept and r.kind_id = k.id and r.period_start = p_start
             and r.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'report.exists';
  end if;
  req := audit.begin('ui', 'report.added');
  insert into report.report (kind_id, department_id, period_start, period_end, year, person_id, due_on)
  values (k.id, dept, p_start, (p_start + pg_catalog.make_interval(months => k.months) - interval '1 day')::date, y,
          coalesce(p_person, me), (p_start + pg_catalog.make_interval(months => k.months))::date + k.due_day - 1)
  returning id into new_id;
  select r.id into last_id from report.report r
  where r.department_id = dept and r.kind_id = k.id and r.period_start < p_start and r.deleted_at is null
  order by r.period_start desc limit 1;
  insert into report.line (report_id, section_id, body, person_id, on_day, open, sort)
  select new_id, l.section_id, l.body, l.person_id, l.on_day, true, l.sort
  from report.line l join report.section s on s.id = l.section_id and s.type = 'challenges' and s.deleted_at is null
  where l.report_id = last_id and l.open and l.deleted_at is null;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', new_id, 'request_id', req);
end
$$;

create function report.change(p_id uuid, p_version int, p_person uuid, p_due_on date) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r report.report := report.draft_for(p_id, p_version);
  req uuid;
begin
  perform report.check_person(p_person);
  if p_due_on is null then
    raise exception using errcode = 'P0001', message = 'report.period_invalid';
  end if;
  if (r.person_id, r.due_on) = (p_person, p_due_on) then
    return pg_catalog.jsonb_build_object('id', r.id, 'request_id', null);
  end if;
  req := audit.begin('ui', 'report.changed');
  update report.report x set person_id = p_person, due_on = p_due_on where x.id = r.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', r.id, 'request_id', req);
end
$$;

create function report.remove(p_id uuid, p_version int) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r report.report := report.draft_for(p_id, p_version);
  req uuid := audit.begin('ui', 'report.removed');
begin
  update report.report x set deleted_at = pg_catalog.now(), deleted_by = authz.me(), delete_reason = 'removed' where x.id = r.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', r.id, 'request_id', req);
end
$$;

-- A typed section's lines, whole: the ones given, in order; a line not given is taken off.
create function report.lines_save(p_id uuid, p_version int, p_section uuid, p_lines jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r report.report := report.draft_for(p_id, p_version);
  req uuid;
begin
  if not exists (select 1 from report.section s join report.section_types() t on t.type = s.type and t.typed
                 where s.id = p_section and s.kind_id = r.kind_id and s.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'report.section_invalid';
  end if;
  if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array' or pg_catalog.jsonb_array_length(p_lines) > 100
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_lines) l
                where coalesce(pg_catalog.btrim(l ->> 'body'), '') = '' or pg_catalog.length(l ->> 'body') > 2000
                   or (l ->> 'id' is not null and not exists (
                         select 1 from report.line x where x.id::text = l ->> 'id' and x.report_id = r.id
                           and x.section_id = p_section and x.deleted_at is null))) then
    raise exception using errcode = 'P0001', message = 'report.lines_invalid';
  end if;
  req := audit.begin('ui', 'report.lines_saved');
  update report.line x set deleted_at = pg_catalog.now(), deleted_by = authz.me(), delete_reason = 'removed'
  where x.report_id = r.id and x.section_id = p_section and x.deleted_at is null
    and not exists (select 1 from pg_catalog.jsonb_array_elements(p_lines) l where l ->> 'id' = x.id::text);
  update report.line x set body = pg_catalog.btrim(l.v ->> 'body'), person_id = (l.v ->> 'person_id')::uuid,
                           on_day = (l.v ->> 'on')::date, open = coalesce((l.v ->> 'open')::boolean, true), sort = l.o::int
  from pg_catalog.jsonb_array_elements(p_lines) with ordinality l (v, o)
  where l.v ->> 'id' = x.id::text
    and (x.body, x.person_id, x.on_day, x.open, x.sort) is distinct from
        (pg_catalog.btrim(l.v ->> 'body'), (l.v ->> 'person_id')::uuid, (l.v ->> 'on')::date,
         coalesce((l.v ->> 'open')::boolean, true), l.o::int);
  insert into report.line (report_id, section_id, body, person_id, on_day, open, sort)
  select r.id, p_section, pg_catalog.btrim(l.v ->> 'body'), (l.v ->> 'person_id')::uuid, (l.v ->> 'on')::date,
         coalesce((l.v ->> 'open')::boolean, true), l.o::int
  from pg_catalog.jsonb_array_elements(p_lines) with ordinality l (v, o) where l.v ->> 'id' is null;
  update report.report x set revision = x.revision + 1 where x.id = r.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', r.id, 'request_id', req);
end
$$;

-- The typed targets and actuals of the plan indicators. A KPI's own figures and Finance's actuals are never typed.
create function report.figures_save(p_id uuid, p_version int, p_rows jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r report.report := report.draft_for(p_id, p_version);
  req uuid;
  x record;
begin
  if p_rows is null or pg_catalog.jsonb_typeof(p_rows) <> 'array' or exists (
       select 1 from pg_catalog.jsonb_array_elements(p_rows) f
       left join report.indicator i on i.id::text = f ->> 'id' and i.kind_id = r.kind_id and i.deleted_at is null
       where i.id is null or i.source in ('kpi_count', 'kpi_value')
          or (i.source <> 'typed' and (f ->> 'actual' is not null or authz.level('finance') < 'view'::core.level))
          or (f ->> 'target')::numeric < 0) then
    raise exception using errcode = 'P0001', message = 'report.figures_invalid';
  end if;
  req := audit.begin('ui', 'report.figures_saved');
  for x in select (f ->> 'id')::uuid as id, (f ->> 'target')::numeric as target, (f ->> 'actual')::numeric as actual
           from pg_catalog.jsonb_array_elements(p_rows) f
  loop
    update report.figure g set target = x.target, actual = x.actual
    where g.report_id = r.id and g.indicator_id = x.id and g.deleted_at is null;
    if not found then
      insert into report.figure (report_id, indicator_id, target, actual) values (r.id, x.id, x.target, x.actual);
    end if;
  end loop;
  update report.report y set revision = y.revision + 1 where y.id = r.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', r.id, 'request_id', req);
end
$$;

-- ================================================================ issuing (V715, V716)
-- The next number, every section as it reads now, and the report is closed. The person who issues it must be able to
-- open every section it holds, or a part of it would be kept empty.
create function report.issue(p_id uuid, p_version int) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r report.report := report.draft_for(p_id, p_version);
  k report.kind;
  n report.numbering;
  secs jsonb;
  shut text;
  s int;
  req uuid;
begin
  if r.period_end >= core.riyadh_today() then
    raise exception using errcode = 'P0001', message = 'report.period_open';
  end if;
  -- one number at a time: the row every issue takes first
  select * into n from report.numbering for update;
  select * into k from report.kind x where x.id = r.kind_id;
  secs := report.sections_now(r.id);
  if pg_catalog.jsonb_array_length(secs) = 0 then
    raise exception using errcode = 'P0001', message = 'report.no_sections';
  end if;
  select x.v ->> 'page' into shut from pg_catalog.jsonb_array_elements(secs) x (v) where (x.v ->> 'closed')::boolean limit 1;
  if shut is null and exists (select 1 from pg_catalog.jsonb_array_elements(secs) x (v),
                                pg_catalog.jsonb_array_elements(x.v #> '{data,rows}') i (v)
                              where x.v ->> 'type' = 'plan_indicators' and (i.v ->> 'hidden')::boolean) then
    shut := 'finance';
  end if;
  if shut is not null then
    raise exception using errcode = '42501', message = 'report.needs_page', detail = shut;
  end if;
  s := report.next_seq(r.year);
  req := audit.begin('ui', 'report.issued', pg_catalog.jsonb_build_object('number', report.number_of(r.year, s, n)));
  update report.report x set status = 'issued', seq = s, number = report.number_of(r.year, s, n), issued_at = core.clock(),
    issued_by = authz.me(), snapshot = pg_catalog.jsonb_build_object('sections', secs,
      'kind', pg_catalog.jsonb_build_object('name_en', k.name_en, 'name_ar', k.name_ar, 'months', k.months, 'follows', k.follows))
  where x.id = r.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', r.id, 'number', report.number_of(r.year, s, n), 'request_id', req);
end
$$;

-- ================================================================ the set-up, by an admin (V719)
create function report.setup() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := report.require_setup();
  y int := pg_catalog.date_part('year', core.riyadh_today())::int;
begin
  return pg_catalog.jsonb_build_object(
    'kinds', (select coalesce(pg_catalog.jsonb_agg(report.kind_json(k) || pg_catalog.jsonb_build_object(
        'used', exists (select 1 from report.report r where r.kind_id = k.id and r.deleted_at is null),
        'sections', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'type', s.type,
                       'name_en', s.name_en, 'name_ar', s.name_ar, 'shown', s.shown) order by s.sort, s.id), '[]'::jsonb)
                     from report.section s where s.kind_id = k.id and s.deleted_at is null),
        'indicators', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', i.id, 'source', i.source,
                         'category_code', i.category_code, 'name_en', i.name_en, 'name_ar', i.name_ar, 'percent', i.percent,
                         'shown', i.shown) order by i.sort, i.id), '[]'::jsonb)
                       from report.indicator i where i.kind_id = k.id and i.deleted_at is null))
        order by k.months, k.created_at, k.id), '[]'::jsonb) from report.kind k where k.deleted_at is null),
    'types', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('type', t.type, 'typed', t.typed) order by t.sort)
              from report.section_types() t),
    -- the KPIs an indicator may read: the department's categories, by code, in their newest plan's words
    'kpis', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code', c.code, 'name_en', c.name_en,
                      'name_ar', c.name_ar, 'value', c.has_deal_value) order by c.sort, c.code), '[]'::jsonb)
             from (select distinct on (x.code) x.* from perf.achievement_category x join perf.plan p on p.id = x.plan_id
                   where x.deleted_at is null and x.active and x.scope <> 'personal' and p.deleted_at is null
                     and p.department_id = report.department_of(me) order by x.code, p.year desc) c),
    'numbering', (select pg_catalog.jsonb_build_object('prefix', n.prefix, 'format', n.format, 'digits', n.digits,
                    'restarts', n.restarts, 'next', report.next_seq(y), 'used', report.used_number(y), 'year', y,
                    'version', n.version) from report.numbering n));
end
$$;

-- One kind with its sections and indicators as the screen holds them, and the numbering, in one save. A section or an
-- indicator not given is taken off; an issued report keeps its own copy, so none of it changes.
create function report.setup_save(p_kind uuid, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := report.require_setup();
  k report.kind;
  n report.numbering;
  v jsonb := p -> 'kind';
  m jsonb := p -> 'numbering';
  y int := pg_catalog.date_part('year', core.riyadh_today())::int;
  req uuid;
begin
  if pg_catalog.jsonb_typeof(v) is distinct from 'object' or pg_catalog.jsonb_typeof(p -> 'sections') is distinct from 'array'
     or pg_catalog.jsonb_typeof(p -> 'indicators') is distinct from 'array'
     or pg_catalog.jsonb_array_length(p -> 'sections') > 30 or pg_catalog.jsonb_array_length(p -> 'indicators') > 60 then
    raise exception using errcode = 'P0001', message = 'report.setup_invalid';
  end if;
  if exists (select 1 from pg_catalog.jsonb_array_elements(p -> 'sections') s
             where not exists (select 1 from report.section_types() t where t.type = s ->> 'type'))
     or exists (select 1 from pg_catalog.jsonb_array_elements(p -> 'sections') s join report.section_types() t on t.type = s ->> 'type'
                where not t.typed group by t.type having pg_catalog.count(*) > 1) then
    raise exception using errcode = 'P0001', message = 'report.section_invalid';
  end if;
  req := audit.begin('ui', 'report.setup_saved');
  begin
    if p_kind is null then
      insert into report.kind (name_en, name_ar, months, follows, due_day, pdf, pptx, csv, english, arabic, shown)
      values (pg_catalog.btrim(v ->> 'name_en'), nullif(pg_catalog.btrim(v ->> 'name_ar'), ''), (v ->> 'months')::int, v ->> 'follows',
              (v ->> 'due_day')::int, (v ->> 'pdf')::boolean, (v ->> 'pptx')::boolean, (v ->> 'csv')::boolean,
              (v ->> 'english')::boolean, (v ->> 'arabic')::boolean, (v ->> 'shown')::boolean)
      returning * into k;
    else
      select * into k from report.kind x where x.id = p_kind and x.deleted_at is null for update;
      if k.id is null then
        raise exception using errcode = 'P0002', message = 'common.not_found';
      end if;
      if k.version is distinct from (v ->> 'version')::int then
        raise exception using errcode = 'P0001', message = 'common.conflict',
          detail = pg_catalog.jsonb_build_object('field', 'kind', 'version', k.version, 'by', k.updated_by)::text;
      end if;
      -- the months and the year of a kind that has reports stay: they are what its periods are made of
      if (k.months, k.follows) is distinct from ((v ->> 'months')::int, v ->> 'follows')
         and exists (select 1 from report.report r where r.kind_id = k.id and r.deleted_at is null) then
        raise exception using errcode = 'P0001', message = 'report.kind_used';
      end if;
      update report.kind x set name_en = pg_catalog.btrim(v ->> 'name_en'), name_ar = nullif(pg_catalog.btrim(v ->> 'name_ar'), ''),
        months = (v ->> 'months')::int, follows = v ->> 'follows', due_day = (v ->> 'due_day')::int, pdf = (v ->> 'pdf')::boolean,
        pptx = (v ->> 'pptx')::boolean, csv = (v ->> 'csv')::boolean, english = (v ->> 'english')::boolean,
        arabic = (v ->> 'arabic')::boolean, shown = (v ->> 'shown')::boolean
      where x.id = k.id;
    end if;
    update report.section x set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'removed'
    where x.kind_id = k.id and x.deleted_at is null
      and not exists (select 1 from pg_catalog.jsonb_array_elements(p -> 'sections') s where s ->> 'id' = x.id::text);
    update report.section x set name_en = s.name_en, name_ar = s.name_ar, shown = s.shown, sort = s.o
    from (select e.v ->> 'id' as id, nullif(pg_catalog.btrim(e.v ->> 'name_en'), '') as name_en,
                 nullif(pg_catalog.btrim(e.v ->> 'name_ar'), '') as name_ar, (e.v ->> 'shown')::boolean as shown, e.o::int as o
          from pg_catalog.jsonb_array_elements(p -> 'sections') with ordinality e (v, o)) s
    where s.id = x.id::text and x.kind_id = k.id and x.deleted_at is null
      and (x.name_en, x.name_ar, x.shown, x.sort) is distinct from (s.name_en, s.name_ar, s.shown, s.o);
    insert into report.section (kind_id, type, name_en, name_ar, shown, sort)
    select k.id, e.v ->> 'type', nullif(pg_catalog.btrim(e.v ->> 'name_en'), ''), nullif(pg_catalog.btrim(e.v ->> 'name_ar'), ''),
           (e.v ->> 'shown')::boolean, e.o::int
    from pg_catalog.jsonb_array_elements(p -> 'sections') with ordinality e (v, o) where e.v ->> 'id' is null;
    update report.indicator x set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'removed'
    where x.kind_id = k.id and x.deleted_at is null
      and not exists (select 1 from pg_catalog.jsonb_array_elements(p -> 'indicators') s where s ->> 'id' = x.id::text);
    update report.indicator x set name_en = s.name_en, name_ar = s.name_ar, percent = s.percent, shown = s.shown, sort = s.o
    from (select e.v ->> 'id' as id, nullif(pg_catalog.btrim(e.v ->> 'name_en'), '') as name_en,
                 nullif(pg_catalog.btrim(e.v ->> 'name_ar'), '') as name_ar, coalesce((e.v ->> 'percent')::boolean, false) as percent,
                 (e.v ->> 'shown')::boolean as shown, e.o::int as o
          from pg_catalog.jsonb_array_elements(p -> 'indicators') with ordinality e (v, o)) s
    where s.id = x.id::text and x.kind_id = k.id and x.deleted_at is null
      and (x.name_en, x.name_ar, x.percent, x.shown, x.sort) is distinct from (s.name_en, s.name_ar, s.percent, s.shown, s.o);
    insert into report.indicator (kind_id, source, category_code, name_en, name_ar, percent, shown, sort)
    select k.id, e.v ->> 'source', e.v ->> 'category_code', nullif(pg_catalog.btrim(e.v ->> 'name_en'), ''),
           nullif(pg_catalog.btrim(e.v ->> 'name_ar'), ''), coalesce((e.v ->> 'percent')::boolean, false), (e.v ->> 'shown')::boolean, e.o::int
    from pg_catalog.jsonb_array_elements(p -> 'indicators') with ordinality e (v, o) where e.v ->> 'id' is null;

    select * into n from report.numbering for update;
    if (n.prefix, n.format, n.digits, n.restarts, report.next_seq(y)) is distinct from
       (m ->> 'prefix', m ->> 'format', (m ->> 'digits')::int, m ->> 'restarts', (m ->> 'next')::int) then
      if n.version is distinct from (m ->> 'version')::int then
        raise exception using errcode = 'P0001', message = 'common.conflict',
          detail = pg_catalog.jsonb_build_object('field', 'numbering', 'version', n.version, 'by', n.updated_by)::text;
      end if;
      update report.numbering x set prefix = m ->> 'prefix', format = m ->> 'format', digits = (m ->> 'digits')::int,
        restarts = m ->> 'restarts', next_number = (m ->> 'next')::int, next_year = y
    -- one row; said out loud, because the API's connection refuses an update that names no rows
    where true;
      -- a number already given is never given again
      if (m ->> 'next')::int <= report.used_number(y) then
        raise exception using errcode = 'P0001', message = 'report.number_used';
      end if;
    end if;
  exception when check_violation or not_null_violation or invalid_text_representation then
    raise exception using errcode = 'P0001', message = 'report.setup_invalid';
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', k.id, 'request_id', req);
end
$$;

-- A kind no report was made of is taken off; one with reports is hidden instead (its switch), so they keep their name.
create function report.kind_remove(p_kind uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := report.require_setup();
  req uuid;
begin
  if exists (select 1 from report.report r where r.kind_id = p_kind and r.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'report.kind_used';
  end if;
  req := audit.begin('ui', 'report.kind_removed');
  update report.kind k set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'removed'
  where k.id = p_kind and k.deleted_at is null;
  if not found then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_kind, 'request_id', req);
end
$$;

-- ================================================================ the Overview's Reports block (V717)
-- The last issued report of each kind, and the drafts a writer has open: the next ones due first.
create function report.latest(p_rows int default 4) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('reports', 'view');
begin
  return pg_catalog.jsonb_build_object('rows', coalesce((
    select pg_catalog.jsonb_agg(z.v order by z.o) from (
      select report.head(x.id) || pg_catalog.jsonb_build_object('id', x.id, 'issued_on', core.riyadh_day(x.issued_at)) as v,
             pg_catalog.row_number() over (order by x.status = 'draft', x.issued_at desc, x.due_on, x.id) as o
      from (select r.*, pg_catalog.row_number() over (partition by r.kind_id, r.status order by r.issued_at desc) as nth
            from report.report r where r.deleted_at is null and report.sees(r.id, me)) x
      where x.status = 'draft' or x.nth = 1) z
    where z.o <= least(greatest(coalesce(p_rows, 4), 1), 20)), '[]'::jsonb));
end
$$;

create function overview.funnel_rows(p_board text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('pipeline', 'view');
  tbl text := case p_board when 'tenders' then 'pipeline.tender' when 'partnerships' then 'pipeline.opportunity' end;
  v_kind text := case p_board when 'tenders' then 'tender' else 'partnership' end;
  cards uuid[];
begin
  if tbl is null then
    raise exception using errcode = 'P0001', message = 'pipeline.unknown_board', detail = coalesce(p_board, '');
  end if;
  execute pg_catalog.format($q$
    select coalesce(pg_catalog.array_agg(c.id), '{}') from %s c
    where c.deleted_at is null and work.sees_department($1, c.department_id)$q$, tbl::regclass)
    into cards using me;
  return (
    with st as (
      select s.id, s.key, s.name_en, s.name_ar, s.meaning,
             pg_catalog.row_number() over (order by s.sort, s.key) as o
      from pipeline.stage s
      where s.kind = v_kind and s.active and s.deleted_at is null and s.meaning not in ('lost', 'cancelled')
    ), now_at as (
      select b.v ->> 'stage' as key, (b.v ->> 'count')::int as n, (b.v ->> 'value_sar')::numeric as value
      from pg_catalog.jsonb_array_elements(pipeline.board(
        case p_board when 'tenders' then 'tender' else 'opportunity' end)) b (v)
    ), far as (
      select h.entity_id, st.o
      from pipeline.stage_change h join st on st.id = h.to_stage_id
      where h.entity_table = tbl and h.entity_id = any (cards) and h.deleted_at is null
    ), top as (
      select far.entity_id, pg_catalog.max(far.o) as o from far group by far.entity_id
    ), r as (
      select st.*, coalesce(n.n, 0) as n, coalesce(n.value, 0) as value,
             (select pg_catalog.count(*)::int from top where top.o >= st.o) as reached
      from st left join now_at n on n.key = st.key
    )
    select pg_catalog.jsonb_build_object(
      'count', coalesce((select pg_catalog.sum(r.n)::int from r where r.meaning not in ('signed', 'handed_over', 'onboarded')), 0),
      'value_sar', coalesce((select pg_catalog.sum(r.value) from r where r.meaning not in ('signed', 'handed_over', 'onboarded')), 0),
      'stages', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'stage', r.key, 'name_en', r.name_en, 'name_ar', r.name_ar, 'count', r.n, 'value_sar', r.value,
            'reached', r.reached,
            'conversion', case when p.reached > 0 then pg_catalog.round(100.0 * r.reached / p.reached)::int end)
          order by r.o)
        from r left join r p on p.o = r.o - 1), '[]'::jsonb)));
end
$$;

create or replace function overview.funnel(p_board text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform overview.check_view('team');
  return overview.funnel_rows(p_board);
end
$$;

create or replace function overview.start_blocks()
returns table (view text, kind text, page text, width text, rows int, shown boolean, sort int)
language sql immutable security invoker set search_path = ''
as $$
  select b.view, b.kind, b.page, b.width, b.rows, b.shown,
         (pg_catalog.row_number() over (partition by b.view order by b.o))::int
  from (values
    ('team', 'today',        'tasks',    'half', 3, true,  1),
    ('team', 'waits',        null,       'half', 5, true,  2),
    ('team', 'kpi_pace',     'kpis',     'half', 6, true,  3),
    ('team', 'tenders',      'pipeline', 'half', 8, true,  4),
    ('team', 'team_load',    'tasks',    'half', 6, true,  5),
    ('team', 'reports',      'reports',  'half', 4, true,  6),
    ('team', 'partnerships', 'pipeline', 'half', 8, false, 7),
    ('team', 'projects',     'projects', 'half', 5, false, 8),
    ('team', 'achievements', 'kpis',     'half', 5, false, 9),
    ('team', 'finance',      'finance',  'half', 3, false, 10),
    ('team', 'figures',      'overview', 'full', 7, false, 11),
    ('me',   'today',        'tasks',    'half', 4, true,  1),
    ('me',   'my_kpis',      'appraisal','half', 5, true,  2),
    ('me',   'waits',        null,       'half', 5, true,  3),
    ('me',   'my_pipeline',  'pipeline', 'half', 5, true,  4),
    ('me',   'projects',     'projects', 'half', 5, true,  5),
    ('me',   'achievements', 'kpis',     'half', 5, false, 6),
    ('me',   'kpi_pace',     'kpis',     'half', 6, false, 7),
    ('me',   'reports',      'reports',  'half', 4, false, 8)
  ) b (view, kind, page, width, rows, shown, o)
$$;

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
      where r.person_id = me and r.status = 'draft' and r.deleted_at is null and r.period_end < today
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

-- ================================================================ the doors
create function api.reports(p_year int default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select report.list(p_year) $$;
comment on function api.reports(int) is 'The reports of a year: issued ones, and the drafts for those who write them.';
create function api.report(p_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select report.get(p_id) $$;
comment on function api.report(uuid) is 'One report with its sections: a draft live, an issued one as it was kept.';
create function api.report_add(p_kind uuid, p_start date, p_person uuid default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select report.add(p_kind, p_start, p_person) $$;
comment on function api.report_add(uuid, date, uuid) is 'Starts a draft for a period; open challenges come along.';
create function api.report_change(p_id uuid, p_version int, p_person uuid, p_due_on date) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select report.change(p_id, p_version, p_person, p_due_on) $$;
comment on function api.report_change(uuid, int, uuid, date) is 'A draft''s Responsible and due day.';
create function api.report_remove(p_id uuid, p_version int) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select report.remove(p_id, p_version) $$;
comment on function api.report_remove(uuid, int) is 'Takes a draft off; an issued report stays.';
create function api.report_lines_save(p_id uuid, p_version int, p_section uuid, p_lines jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select report.lines_save(p_id, p_version, p_section, p_lines) $$;
comment on function api.report_lines_save(uuid, int, uuid, jsonb) is 'A typed section''s lines, whole and in order.';
create function api.report_figures_save(p_id uuid, p_version int, p_rows jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select report.figures_save(p_id, p_version, p_rows) $$;
comment on function api.report_figures_save(uuid, int, jsonb) is 'The typed targets and actuals of the plan indicators.';
create function api.report_issue(p_id uuid, p_version int) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select report.issue(p_id, p_version) $$;
comment on function api.report_issue(uuid, int) is 'Gives a draft the next number and closes it with its figures.';
create function api.report_setup() returns jsonb
language sql stable security invoker set search_path = '' as $$ select report.setup() $$;
comment on function api.report_setup() is 'Kinds, sections, indicators and numbering, for an admin.';
create function api.report_setup_save(p_kind uuid, p_setup jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select report.setup_save(p_kind, p_setup) $$;
comment on function api.report_setup_save(uuid, jsonb) is 'One kind of report whole, and the numbering; a null kind is a new one.';
create function api.report_kind_remove(p_kind uuid) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select report.kind_remove(p_kind) $$;
comment on function api.report_kind_remove(uuid) is 'Takes off a kind no report was made of.';
create function api.overview_reports(p_rows int default 4) returns jsonb
language sql stable security invoker set search_path = '' as $$ select report.latest(p_rows) $$;
comment on function api.overview_reports(int) is 'The last issued report of each kind and the open drafts.';

revoke all on all functions in schema report from public;
revoke all on function overview.funnel_rows(text) from public;
revoke all on function api.reports(int) from public;
revoke all on function api.report(uuid) from public;
revoke all on function api.report_add(uuid, date, uuid) from public;
revoke all on function api.report_change(uuid, int, uuid, date) from public;
revoke all on function api.report_remove(uuid, int) from public;
revoke all on function api.report_lines_save(uuid, int, uuid, jsonb) from public;
revoke all on function api.report_figures_save(uuid, int, jsonb) from public;
revoke all on function api.report_issue(uuid, int) from public;
revoke all on function api.report_setup() from public;
revoke all on function api.report_setup_save(uuid, jsonb) from public;
revoke all on function api.report_kind_remove(uuid) from public;
revoke all on function api.overview_reports(int) from public;
grant execute on function report.list(int) to authenticated;
grant execute on function api.reports(int) to authenticated;
grant execute on function report.get(uuid) to authenticated;
grant execute on function api.report(uuid) to authenticated;
grant execute on function report.add(uuid, date, uuid) to authenticated;
grant execute on function api.report_add(uuid, date, uuid) to authenticated;
grant execute on function report.change(uuid, int, uuid, date) to authenticated;
grant execute on function api.report_change(uuid, int, uuid, date) to authenticated;
grant execute on function report.remove(uuid, int) to authenticated;
grant execute on function api.report_remove(uuid, int) to authenticated;
grant execute on function report.lines_save(uuid, int, uuid, jsonb) to authenticated;
grant execute on function api.report_lines_save(uuid, int, uuid, jsonb) to authenticated;
grant execute on function report.figures_save(uuid, int, jsonb) to authenticated;
grant execute on function api.report_figures_save(uuid, int, jsonb) to authenticated;
grant execute on function report.issue(uuid, int) to authenticated;
grant execute on function api.report_issue(uuid, int) to authenticated;
grant execute on function report.setup() to authenticated;
grant execute on function api.report_setup() to authenticated;
grant execute on function report.setup_save(uuid, jsonb) to authenticated;
grant execute on function api.report_setup_save(uuid, jsonb) to authenticated;
grant execute on function report.kind_remove(uuid) to authenticated;
grant execute on function api.report_kind_remove(uuid) to authenticated;
grant execute on function report.latest(int) to authenticated;
grant execute on function api.overview_reports(int) to authenticated;
