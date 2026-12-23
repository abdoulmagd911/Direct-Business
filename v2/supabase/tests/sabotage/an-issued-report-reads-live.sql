-- Sabotage: an-issued-report-reads-live
-- Breaks: sql:RPT-01
-- Expect: an achievement logged later does not move an issued report
-- An issued report is read live instead of from what it kept (V715).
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
    'sections', report.sections_now(r.id));
end
$$;
