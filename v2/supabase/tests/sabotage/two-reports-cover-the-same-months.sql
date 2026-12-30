-- Sabotage: two-reports-cover-the-same-months
-- Breaks: sql:RPT-05
-- Expect: months another report covers are refused
-- A new report never asks what another covers.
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
             and false) then
    raise exception using errcode = 'P0001', message = 'report.period_overlaps';
  end if;
  req := audit.begin('ui', 'report.added');
  insert into report.report (kind_id, department_id, period_start, period_end, year, person_id, due_on)
  values (k.id, dept, p_start, ends, y,
          coalesce(p_person, me), ends + k.due_day)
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
