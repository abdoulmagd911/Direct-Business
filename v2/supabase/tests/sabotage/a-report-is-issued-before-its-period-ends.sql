-- Sabotage: a-report-is-issued-before-its-period-ends
-- Breaks: sql:RPT-01
-- Expect: a month still running is not issued
-- A report is issued while its month still runs (V715).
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
  req uuid;
begin
  if false then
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
