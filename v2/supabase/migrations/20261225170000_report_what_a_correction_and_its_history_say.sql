-- V775 to V777: three follow-ups to corrected reports. The history of a report tells of its changes and not of the copy
-- of the whole report kept at its issue, which is read on the report's own page. The list of what changed shows a KPI
-- counted in riyals as the report does. And a correction says which day its pipeline is from. Forward only (V103).

-- ================================================================ the history (V775)
-- A logged row as the history gives it: without the copy a report keeps of itself.
create function audit.shown(p_table text, p_row jsonb) returns jsonb
language sql immutable security invoker set search_path = ''
as $$
  select case when p_table = 'report.report' then p_row - 'snapshot' else p_row end
$$;
create function audit.shown_fields(p_table text, p_fields text[]) returns text[]
language sql immutable security invoker set search_path = ''
as $$
  select case when p_table = 'report.report' then pg_catalog.array_remove(p_fields, 'snapshot') else p_fields end
$$;
revoke all on function audit.shown(text, jsonb), audit.shown_fields(text, text[]) from public;

create or replace function audit.activity(p_actor uuid default null, p_entity text default null,
                               p_since timestamptz default null, p_before timestamptz default null,
                               p_limit int default 50, p_entities text[] default null,
                               p_before_id uuid default null,
                               -- Landing 69 (F-18)
                               p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('activity', 'view');
  tbls text[];
  -- Landing 69 (F-18)
  needle text := audit.search_needle(p_q);
begin
  if p_entities is not null and coalesce(array_length(p_entities, 1), 0) > 0 then
    select array_agg(e.table_name order by e.key) into tbls from core.entity e where e.key = any(p_entities);
    if coalesce(array_length(tbls, 1), 0) <> (select count(*)::int from (select distinct k from pg_catalog.unnest(p_entities) k) d) then
      raise exception using errcode = 'P0002', message = 'history.unknown_entity',
        detail = (select k from pg_catalog.unnest(p_entities) k
                  where k not in (select e2.key from core.entity e2) limit 1);
    end if;
  elsif p_entity is not null then
    select array[e.table_name] into tbls from core.entity e where e.key = p_entity;
    if tbls is null then
      raise exception using errcode = 'P0002', message = 'history.unknown_entity', detail = p_entity;
    end if;
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(r order by (r ->> 'at')::timestamptz desc, r ->> 'request_id')
    from (
      select pg_catalog.jsonb_build_object(
               'request_id', q.id, 'at', q.at, 'happened_on', q.happened_on, 'actor_id', q.actor_id, 'kind', q.kind,
               'label_key', q.label_key, 'label_args', q.label_args, 'reason', q.reason, 'undone_by', q.undone_by,
               'undo_of', q.undo_of,
               'changes', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                    'entity', coalesce(e.key, c.table_name), 'id', c.row_id, 'action', c.action,
                                    'fields', audit.shown_fields(c.table_name, c.fields),
                                    'before', audit.shown(c.table_name, c.before), 'after', audit.shown(c.table_name, c.after)) order by c.id)
                           from audit.change c left join core.entity e on e.table_name = c.table_name
                           where c.request_id = q.id and authz.can_see_as(me, c.table_name, c.row_id)),
               -- Landing 69 (F-21): the record whose page shows the request's first change
               'home', (select audit.home_of(me, c.table_name, c.row_id)
                        from audit.change c
                        where c.request_id = q.id and authz.can_see_as(me, c.table_name, c.row_id)
                        order by c.id limit 1),
               -- Landing 69 (F-22): the names of the records its changed fields point at, by id
               'names', (select pg_catalog.jsonb_object_agg(x.val, x.word)
                         from (select distinct on (v.val) v.val,
                                      audit.reference_word(me, c.table_name, f.field, v.val::uuid) as word
                               from audit.change c
                               cross join lateral pg_catalog.unnest(c.fields) f (field)
                               cross join lateral (values (c.before ->> f.field), (c.after ->> f.field)) v (val)
                               where c.request_id = q.id and c.action <> 'insert'
                                 and v.val ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                 and authz.can_see_as(me, c.table_name, c.row_id)
                               order by v.val, c.id) x
                         where x.word is not null)) as r
      from audit.request q
      where (p_actor is null or q.actor_id = p_actor)
        and (p_since is null or q.at >= p_since)
        and (p_before is null or q.at < p_before
             or (p_before_id is not null and q.at = p_before and q.id > p_before_id))
        and (tbls is null or exists (select 1 from audit.change c where c.request_id = q.id
                                     and c.table_name = any(tbls)))
        and exists (select 1 from audit.change c where c.request_id = q.id
                    and authz.can_see_as(me, c.table_name, c.row_id))
        -- Landing 69 (F-18)
        and (needle is null or audit.request_says(me, q.id, needle))
      order by q.at desc, q.id
      limit greatest(1, least(coalesce(p_limit, 50), 500))
    ) page), '[]'::jsonb);
end
$$;

create or replace function audit.record_history(p_entity text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  e core.entity := core.can_see_record(p_entity, p_id);
  me uuid := authz.me();
begin
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'change_id', c.id, 'request_id', q.id, 'at', c.at, 'actor_id', q.actor_id, 'kind', q.kind,
             'label_key', q.label_key, 'label_args', q.label_args, 'reason', q.reason, 'action', c.action,
             'fields', audit.shown_fields(c.table_name, c.fields), 'before', audit.shown(c.table_name, c.before),
             'after', audit.shown(c.table_name, c.after), 'undone', q.undone_by is not null,
             'undo_of', q.undo_of, 'happened_on', q.happened_on,
             'entity', coalesce(x.key, c.table_name),
             -- Landing 82 (V733): what the whole log says since Landing 69 — the changed row, the record whose page
             -- shows it, and the names of the records its changed fields point at, for this reader
             'id', c.row_id, 'home', audit.home_of(me, c.table_name, c.row_id),
             'names', case when c.action <> 'insert' then (
               select pg_catalog.jsonb_object_agg(w.val, w.word)
               from (select distinct on (v.val) v.val,
                            audit.reference_word(me, c.table_name, f.field, v.val::uuid) as word
                     from pg_catalog.unnest(c.fields) f (field)
                     cross join lateral (values (c.before ->> f.field), (c.after ->> f.field)) v (val)
                     where v.val ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                     order by v.val) w
               where w.word is not null) end) order by c.id desc)
    from audit.change c
    join audit.request q on q.id = c.request_id
    left join core.entity x on x.table_name = c.table_name
    where c.id in (
      -- the record's own changes
      select a.id from audit.change a where a.table_name = e.table_name and a.row_id = p_id
      union all
      -- a task's helpers, added and taken off
      select a.id from audit.change a join work.task_helper h on h.id = a.row_id
      where e.table_name = 'work.task' and a.table_name = 'work.task_helper' and h.task_id = p_id
      union all
      -- the record's timeline notes, added and changed — the flag note among them, with its text
      select a.id from audit.change a join core.note n on n.id = a.row_id
      where a.table_name = 'core.note' and n.entity_table = e.table_name and n.entity_id = p_id
      union all
      -- the reader's own follow-ups on the record: their reminders, never anyone else's
      select a.id from audit.change a
      join core.reminder r on r.id = a.row_id
      join my.note n on n.id = r.note_id
      where a.table_name = 'core.reminder' and r.person_id = me
        and n.about_table = e.table_name and n.about_id = p_id)), '[]'::jsonb);
end
$$;

create or replace function audit.request_says(p_me uuid, p_request uuid, p_needle text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from audit.request q
    where q.id = p_request
      and (pg_catalog.strpos(pg_catalog.lower(coalesce(q.reason, '')), p_needle) > 0
           or exists (select 1 from pg_catalog.jsonb_each_text(
                        case when pg_catalog.jsonb_typeof(q.label_args) = 'object' then q.label_args else '{}'::jsonb end) kv
                      where pg_catalog.strpos(pg_catalog.lower(coalesce(kv.value, '')), p_needle) > 0)
           or exists (select 1 from core.person p where p.id = q.actor_id
                      and (pg_catalog.strpos(pg_catalog.lower(p.full_name_en), p_needle) > 0
                           or pg_catalog.strpos(pg_catalog.lower(coalesce(p.full_name_ar, '')), p_needle) > 0))
           or exists (select 1 from audit.change c
                      where c.request_id = q.id and audit.change_says(audit.shown(c.table_name, c.before), audit.shown(c.table_name, c.after), p_needle)
                        and authz.can_see_as(p_me, c.table_name, c.row_id))))
$$;

-- A target typed for a Finance figure is read by who may read the figure, as on the report.
create or replace function report.sees_figure(p_id uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select report.sees(f.report_id, p_person)
           and (i.source not in ('revenue', 'cost', 'profit', 'bookings') or authz.level_of(p_person, 'finance') >= 'view'::core.level)
    from report.figure f join report.indicator i on i.id = f.indicator_id where f.id = p_id), false)
$$;

-- ================================================================ what changed (V776)
drop function report.facts(jsonb, boolean);
-- A report's sections as single facts, each with a name that is the same in every version. `p_sections` is already what
-- this reader may open, so Finance's figures are not in it without Finance; a KPI in riyals is no Finance figure (V505).
-- The pipeline is left out: it is a picture of one day (V772).
create function report.facts(p_sections jsonb)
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

create or replace function report.compare(p_old jsonb, p_new jsonb) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with a as (select f.* from report.facts(p_old) f), b as (select f.* from report.facts(p_new) f),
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
revoke all on function report.facts(jsonb) from public;

-- ================================================================ the day of the pipeline (V777)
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
  kept_on date;
begin
  select * into r from report.report x where x.id = p_id;
  kept := r.snapshot;
  if kept is null then
    select o.snapshot, core.riyadh_day(o.issued_at) into kept, kept_on from report.report o where o.id = r.corrects_id;
  end if;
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
        (select (k.v -> 'data') || case when kept_on is null then '{}'::jsonb
                                       else pg_catalog.jsonb_build_object('as_of', coalesce(k.v #>> '{data,as_of}', kept_on::text)) end
         from pg_catalog.jsonb_array_elements(kept -> 'sections') k (v)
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
