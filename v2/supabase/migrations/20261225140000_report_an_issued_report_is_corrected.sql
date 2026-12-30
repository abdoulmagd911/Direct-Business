-- V770 to V774: an issued report can be corrected, and shows what changed since. Landing 79 closed an issued report for
-- good and left no way out of a first mistake, which V36 asks for. The issued report itself stays frozen. A correction
-- is a new version of it: a draft with a reason, read live like any draft, issued under the same number with -V2 after
-- it; the one before stays readable and says what replaced it. Forward only (V103): three columns, no row changes.

alter table report.report
  add column edition int not null default 1 check (edition between 1 and 99),
  add column corrects_id uuid references report.report (id),
  add column reason text check (pg_catalog.btrim(reason) <> '' and pg_catalog.length(reason) <= 500),
  add constraint report_correction_whole check ((edition > 1) = (corrects_id is not null) and (edition > 1) = (reason is not null));
comment on column report.report.edition is 'Which version of the report this is: 1 as first issued, 2 its first correction (V770).';
comment on column report.report.corrects_id is 'The issued version this one corrects; once this one is issued it replaces it (V770).';
select core.index_foreign_keys('report');

-- one version of each number for a period, so two corrections of one report cannot stand side by side
drop index report.report_one_per_period;
create unique index report_one_per_period on report.report (department_id, kind_id, period_start, edition) where deleted_at is null;

-- The issued version that took this one's place; null while it stands.
create function report.replaced_by(p_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select x.id from report.report x where x.corrects_id = p_id and x.status = 'issued' and x.deleted_at is null
$$;

-- `RPT-2026-014-V2`: the first version's number, and which version this is. Null for a report that corrects none.
create function report.corrected_number(p_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select case when o.edition = 1 then o.number
              else pg_catalog.left(o.number, -pg_catalog.length('-V' || o.edition)) end || '-V' || r.edition
  from report.report r join report.report o on o.id = r.corrects_id where r.id = p_id
$$;

-- ================================================================ what changed (V773)
-- A report's sections as single facts, each with a name that is the same in every version. `p_sections` is already what
-- this reader may open; without Finance no amount of money is a fact, a KPI in riyals included. The pipeline is left
-- out: it is a picture of one day (V772).
create function report.facts(p_sections jsonb, p_money boolean)
returns table (section text, section_o bigint, key text, kind text, o bigint, item jsonb, value jsonb)
language sql stable security definer set search_path = ''
as $$
  with s as (
    select x.v ->> 'id' as id, x.o as so, x.v ->> 'type' as type, x.v -> 'data' as d
    from pg_catalog.jsonb_array_elements(p_sections) with ordinality x (v, o)
    where not coalesce((x.v ->> 'closed')::boolean, false) and x.v ->> 'type' <> 'pipeline'
  ), f as (select * from (values ('revenue', 1), ('cost', 2), ('profit', 3), ('units', 4)) z (figure, fo))
  select s.id, s.so, '', 'section', 0::bigint, '{}'::jsonb, 'true'::jsonb from s
  union all
  select s.id, s.so, w.at || ':' || f.figure, 'figure', w.wo * 10 + f.fo,
         pg_catalog.jsonb_build_object('figure', f.figure, 'at', w.at), s.d -> w.at -> f.figure
  from s cross join (values ('now', 0), ('before', 1)) w (at, wo) cross join f where s.type = 'results'
  union all
  select s.id, s.so, (m.v ->> 'month_on') || ':' || f.figure, 'figure', m.o * 10 + f.fo,
         pg_catalog.jsonb_build_object('figure', f.figure, 'month', m.v -> 'month_on'), m.v -> f.figure
  from s cross join lateral pg_catalog.jsonb_array_elements(s.d -> 'months') with ordinality m (v, o) cross join f
  where s.type = 'finance_summary'
  union all
  select s.id, s.so, coalesce(r.v ->> 'id', (r.v ->> 'code') || ':' || (r.v ->> 'measure')), 'measure', r.o,
         pg_catalog.jsonb_build_object('name_en', r.v -> 'name_en', 'name_ar', r.v -> 'name_ar', 'source', r.v -> 'source',
           'measure', r.v -> 'measure', 'unit', r.v -> 'unit', 'percent', r.v -> 'percent'),
         pg_catalog.jsonb_build_object('target', r.v -> 'target', 'actual', r.v -> 'actual')
  from s cross join lateral pg_catalog.jsonb_array_elements(s.d -> 'rows') with ordinality r (v, o)
  where s.type in ('kpi_pace', 'plan_indicators') and not coalesce((r.v ->> 'hidden')::boolean, false)
    and (p_money or not (coalesce(r.v ->> 'measure', '') = 'value' or coalesce(r.v ->> 'source', '') = 'kpi_value'
                         or coalesce(r.v ->> 'unit', '') = 'sar'))
  union all
  select s.id, s.so, 'total', 'total', 0, '{}'::jsonb, s.d -> 'total' from s where s.type = 'achievements'
  union all
  select s.id, s.so, r.v ->> 'id', 'achievement', r.o, '{}'::jsonb,
         pg_catalog.jsonb_build_object('en', r.v -> 'en', 'ar', r.v -> 'ar', 'on', r.v -> 'on')
  from s cross join lateral pg_catalog.jsonb_array_elements(s.d -> 'rows') with ordinality r (v, o) where s.type = 'achievements'
  union all
  -- a typed line is known by its words: a correction copies the lines, so their ids are new
  select s.id, s.so, (r.v ->> 'body') || '#' || pg_catalog.row_number() over (partition by s.id, r.v ->> 'body' order by r.o), 'line', r.o,
         pg_catalog.jsonb_build_object('body', r.v -> 'body'), pg_catalog.jsonb_build_object('person_id', r.v -> 'person_id', 'on', r.v -> 'on', 'open', r.v -> 'open')
  from s cross join lateral pg_catalog.jsonb_array_elements(s.d -> 'lines') with ordinality r (v, o)
$$;

-- What the second of two readings of a report says differently from the first, a line for each, in the report's order.
create function report.compare(p_old jsonb, p_new jsonb) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with m as (select authz.level('finance') >= 'view'::core.level as money),
  a as (select f.* from m, report.facts(p_old, m.money) f), b as (select f.* from m, report.facts(p_new, m.money) f),
  -- a report lists 200 achievements at most: past that they are compared by their count
  long as (select x.section from (select * from a union all select * from b) x where x.kind = 'total' and (x.value #>> '{}')::int > 200),
  d as (
    select coalesce(b.section, a.section) as section, coalesce(b.kind, a.kind) as kind, coalesce(b.item, a.item) as item,
           case when a.key is null then 'added' when b.key is null then 'removed' else 'changed' end as how,
           a.value as before, b.value as after, coalesce(b.section_o, a.section_o) as so, coalesce(b.o, a.o) as o, coalesce(b.key, a.key) as key
    from a full join b on b.section = a.section and b.key = a.key and b.kind = a.kind
    where a.value is distinct from b.value
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('type', s.v -> 'type', 'name_en', s.v -> 'name_en',
      'name_ar', s.v -> 'name_ar', 'section', d.section, 'kind', d.kind, 'how', d.how, 'item', d.item, 'before', d.before, 'after', d.after)
      order by d.so, d.section, d.o, d.how, d.key), '[]'::jsonb)
  from d
  cross join lateral (select x.v from pg_catalog.jsonb_array_elements(p_new || p_old) with ordinality x (v, o)
                      where x.v ->> 'id' = d.section order by x.o limit 1) s
  where case d.kind when 'section' then true
                    when 'total' then d.section in (select long.section from long)
                    when 'achievement' then d.section not in (select long.section from long) else true end
    -- a whole section that came or went is said once
    and (d.kind = 'section' or (exists (select 1 from a where a.section = d.section) and exists (select 1 from b where b.section = d.section)))
$$;

-- ================================================================ correcting
create function report.correct(p_id uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := report.require_write();
  r report.report;
  why text := pg_catalog.btrim(coalesce(p_reason, ''));
  req uuid;
  new_id uuid;
begin
  -- one correction at a time: whoever comes second waits here, then is told
  select * into r from report.report x where x.id = p_id and x.deleted_at is null for update;
  if r.id is null or not report.sees(r.id, me) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if r.status <> 'issued' then
    raise exception using errcode = 'P0001', message = 'report.not_issued';
  end if;
  if exists (select 1 from report.report x where x.corrects_id = r.id and x.deleted_at is null) then
    raise exception using errcode = 'P0001', message = case when report.replaced_by(r.id) is null then 'report.correcting' else 'report.replaced' end;
  end if;
  if why = '' or pg_catalog.length(why) > 500 then
    raise exception using errcode = 'P0001', message = 'report.reason_needed';
  end if;
  req := audit.begin('ui', 'report.corrected', pg_catalog.jsonb_build_object('number', r.number));
  insert into report.report (kind_id, department_id, period_start, period_end, year, person_id, due_on, edition, corrects_id, reason)
  values (r.kind_id, r.department_id, r.period_start, r.period_end, r.year, me, core.riyadh_today(), r.edition + 1, r.id, why)
  returning id into new_id;
  -- what was typed comes along as it stood; what the app counts is read again
  insert into report.line (report_id, section_id, body, person_id, on_day, open, sort)
  select new_id, l.section_id, l.body, l.person_id, l.on_day, l.open, l.sort
  from report.line l where l.report_id = r.id and l.deleted_at is null;
  insert into report.figure (report_id, indicator_id, target, actual)
  select new_id, f.indicator_id, f.target, f.actual from report.figure f where f.report_id = r.id and f.deleted_at is null;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', new_id, 'request_id', req);
end
$$;

-- What is still open comes along from the version that stands (V717): only the order of `last_id` is new.
create or replace function report.add(p_kind uuid, p_start date, p_person uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := report.require_write();
  k report.kind;
  dept uuid := report.department_of(me);
  y int;
  ends date;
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
  ends := report.period_end(k.follows, k.months, p_start);
  if exists (select 1 from report.report r where r.department_id = dept and r.kind_id = k.id and r.deleted_at is null
             and r.period_start <= ends and r.period_end >= p_start) then
    raise exception using errcode = 'P0001', message = 'report.period_overlaps';
  end if;
  req := audit.begin('ui', 'report.added');
  insert into report.report (kind_id, department_id, period_start, period_end, year, person_id, due_on)
  values (k.id, dept, p_start, ends, y,
          coalesce(p_person, me), ends + k.due_day)
  returning id into new_id;
  select r.id into last_id from report.report r
  where r.department_id = dept and r.kind_id = k.id and r.period_start < p_start and r.deleted_at is null
  order by r.period_start desc, r.edition desc limit 1;
  insert into report.line (report_id, section_id, body, person_id, on_day, open, sort)
  select new_id, l.section_id, l.body, l.person_id, l.on_day, true, l.sort
  from report.line l join report.section s on s.id = l.section_id and s.type = 'challenges' and s.deleted_at is null
  where l.report_id = last_id and l.open and l.deleted_at is null;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', new_id, 'request_id', req);
end
$$;

-- ================================================================ the functions that learn of versions
create or replace function report.issue(p_id uuid, p_version int) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r report.report := report.draft_for(p_id, p_version);
  k report.kind;
  n report.numbering;
  secs jsonb;
  shut text;
  s int;
  num text;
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
  -- a correction keeps the number it corrects, with its version after it; any other takes the next one (V771)
  s := coalesce((select o.seq from report.report o where o.id = r.corrects_id), report.next_seq(r.year));
  num := coalesce(report.corrected_number(r.id), report.number_of(r.year, s, n));
  req := audit.begin('ui', 'report.issued', pg_catalog.jsonb_build_object('number', num));
  update report.report x set status = 'issued', seq = s, number = num, issued_at = core.clock(),
    issued_by = authz.me(), snapshot = pg_catalog.jsonb_build_object('sections', secs,
      'kind', pg_catalog.jsonb_build_object('name_en', k.name_en, 'name_ar', k.name_ar, 'months', k.months, 'follows', k.follows))
  where x.id = r.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', r.id, 'number', num, 'request_id', req);
end
$$;

create or replace function report.sections_now(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r report.report;
  s record;
  outp jsonb := '[]'::jsonb;
  d jsonb;
  closed boolean;
  kept jsonb;
begin
  select * into r from report.report x where x.id = p_id;
  kept := coalesce(r.snapshot, (select o.snapshot from report.report o where o.id = r.corrects_id));
  for s in
    select x.id, x.type, x.name_en, x.name_ar, t.page
    from report.section x join report.section_types() t on t.type = x.type
    where x.kind_id = r.kind_id and x.shown and x.deleted_at is null order by x.sort, x.id
  loop
    closed := s.page is not null and authz.level(s.page) < 'view'::core.level;
    d := case when closed then null
      when s.type = 'results' then pg_catalog.jsonb_build_object(
        'now', finance.period_figures(r.period_start, r.period_end) - 'months',
        -- to the day before the next period's own start a year before: a leap day counts in the year that has it (V361)
        'before', finance.period_figures((r.period_start - interval '1 year')::date,
                                         (r.period_end + 1 - interval '1 year')::date - 1) - 'months')
      when s.type = 'kpi_pace' then pg_catalog.jsonb_build_object('rows', report.kpi_rows(r.department_id, r.period_start, r.period_end))
      -- the pipeline is a picture of the day of the issue: a correction keeps it, it does not take today's (V772)
      when s.type = 'pipeline' then coalesce(
        (select k.v -> 'data' from pg_catalog.jsonb_array_elements(kept -> 'sections') k (v)
         where k.v ->> 'id' = s.id::text and pg_catalog.jsonb_typeof(k.v -> 'data') = 'object'),
        pg_catalog.jsonb_build_object('boards', (
          select coalesce(pg_catalog.jsonb_agg(overview.funnel_rows(b.key, r.department_id) order by b.sort, b.key), '[]'::jsonb)
          from pipeline.board b where b.deleted_at is null)))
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

-- V774: a figure that is hidden says nothing of itself, not even that it is provisional.
create or replace function report.sections_kept(p_snapshot jsonb) returns jsonb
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
                 then (i.v - 'provisional') || '{"hidden": true, "target": null, "actual": null, "pace": null, "status": "not_measured"}'::jsonb
                 else i.v end order by i.o)
               from pg_catalog.jsonb_array_elements(s.v #> '{data,rows}') with ordinality i (v, o)), '[]'::jsonb))
           else s.v end order by s.o)
    from pg_catalog.jsonb_array_elements(p_snapshot -> 'sections') with ordinality s (v, o)), '[]'::jsonb);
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
  secs jsonb;
  next_one report.report;
  old report.report;
begin
  select * into r from report.report x where x.id = p_id and x.deleted_at is null;
  if r.id is null or not report.sees(r.id, me) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  select * into k from report.kind x where x.id = r.kind_id;
  select * into n from report.numbering;
  secs := case when r.status = 'issued' then report.sections_kept(r.snapshot) else report.sections_now(r.id) end;
  select * into old from report.report x where x.id = r.corrects_id;
  select * into next_one from report.report x where x.corrects_id = r.id and x.deleted_at is null;
  return pg_catalog.jsonb_build_object(
    'id', r.id, 'version', r.version, 'status', r.status, 'from', r.period_start, 'to', r.period_end, 'year', r.year,
    'year_start', report.year_start(k.follows, r.year),
    'due_on', r.due_on, 'number', r.number, 'issued_on', core.riyadh_day(r.issued_at), 'issued_by', r.issued_by,
    'person_id', r.person_id,
    'kind', report.kind_json(k) || case when r.status = 'issued' then coalesce(r.snapshot -> 'kind', '{}'::jsonb) else '{}'::jsonb end,
    'can_write', w and r.status = 'draft', 'ended', r.period_end < core.riyadh_today(),
    'next_number', case when w and r.status = 'draft' then coalesce(report.corrected_number(r.id), report.number_of(r.year, report.next_seq(r.year), n)) end,
    'sections', secs, 'edition', r.edition, 'reason', r.reason,
    'corrects', case when old.id is not null then pg_catalog.jsonb_build_object('id', old.id, 'number', old.number,
      -- both sides are read for this reader, so the list never says what the report would not (V773)
      'changes', report.compare(report.sections_kept(old.snapshot), secs)) end,
    'replaced_by', case when next_one.status = 'issued' then pg_catalog.jsonb_build_object('id', next_one.id, 'number', next_one.number,
      'issued_on', core.riyadh_day(next_one.issued_at)) end,
    -- a correction somebody has begun: for those who write reports, who alone see drafts
    'correction', case when w and next_one.status = 'draft' then next_one.id end,
    'can_correct', w and r.status = 'issued' and next_one.id is null,
    -- what the same pages say today, on the version that stands
    'since', case when r.status = 'issued' and next_one.status is distinct from 'issued'
                  then report.compare(secs, report.sections_now(r.id)) end);
end
$$;

create or replace function report.head(p_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('kind_en', k.name_en, 'kind_ar', k.name_ar, 'months', k.months, 'follows', k.follows,
    'from', r.period_start, 'to', r.period_end, 'year', r.year, 'year_start', report.year_start(k.follows, r.year), 'number', r.number, 'status', r.status, 'due_on', r.due_on,
    'edition', r.edition)
  from report.report r join report.kind k on k.id = r.kind_id where r.id = p_id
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
                 'person_id', coalesce(r.issued_by, r.person_id), 'edition', r.edition,
                 'replaced', report.replaced_by(r.id) is not null,
                 'sections', case when r.status = 'issued' then pg_catalog.jsonb_array_length(r.snapshot -> 'sections')
                                  else (select pg_catalog.count(*)::int from report.section s
                                        where s.kind_id = r.kind_id and s.shown and s.deleted_at is null) end)
                 order by r.status, r.seq desc nulls first, r.edition desc, r.period_end desc, r.due_on desc, r.id), '[]'::jsonb)
             from report.report r where r.deleted_at is null and r.year = y and report.sees(r.id, me)));
end
$$;

create or replace function report.latest(p_rows int default 4) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('reports', 'view');
begin
  return pg_catalog.jsonb_build_object('rows', coalesce((
    select pg_catalog.jsonb_agg(z.v order by z.o) from (
      select report.head(x.id) || pg_catalog.jsonb_build_object('id', x.id, 'issued_on', core.riyadh_day(x.issued_at)) as v,
             pg_catalog.row_number() over (order by x.status = 'draft', x.first_issued desc, x.due_on, x.id) as o
      from (select r.*, f.first_issued,
                   pg_catalog.row_number() over (partition by r.kind_id, r.status order by f.first_issued desc) as nth
            from report.report r
            -- a correction stands where the report it corrects stood: it does not make an old month the last one
            cross join lateral (select coalesce((
              select o.issued_at from report.report o where o.edition = 1 and o.deleted_at is null and r.edition > 1
                and o.department_id = r.department_id and o.kind_id = r.kind_id and o.period_start = r.period_start), r.issued_at) as first_issued) f
            where r.deleted_at is null and report.sees(r.id, me) and report.replaced_by(r.id) is null) x
      where x.status = 'draft' or x.nth = 1) z
    where z.o <= least(greatest(coalesce(p_rows, 4), 1), 20)), '[]'::jsonb));
end
$$;

-- A draft follows a change of the month its year starts in (V596); a correction keeps the months of the report it corrects.
create or replace function report.drafts_follow_the_year() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update report.report r set period_end = x.ends, due_on = r.due_on + (x.ends - r.period_end)
  from (select d.id, report.period_end(k.follows, k.months, d.period_start) as ends
        from report.report d join report.kind k on k.id = d.kind_id
        where d.status = 'draft' and d.edition = 1 and d.deleted_at is null and k.follows = 'appraisal') x
  where x.id = r.id and x.ends > r.period_start and x.ends <> r.period_end;
  return null;
end
$$;

create function api.report_correct(p_id uuid, p_reason text) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select report.correct(p_id, p_reason) $$;
comment on function api.report_correct(uuid, text) is 'Begins a correction of an issued report: a draft of its next version, with the reason.';

revoke all on function report.replaced_by(uuid), report.corrected_number(uuid), report.facts(jsonb, boolean), report.compare(jsonb, jsonb),
  report.correct(uuid, text), api.report_correct(uuid, text) from public;
grant execute on function report.correct(uuid, text), api.report_correct(uuid, text) to authenticated;
