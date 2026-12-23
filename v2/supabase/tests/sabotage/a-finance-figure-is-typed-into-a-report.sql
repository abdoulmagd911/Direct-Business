-- Sabotage: a-finance-figure-is-typed-into-a-report
-- Breaks: sql:RPT-03
-- Expect: Finance's own figure is never typed
-- An actual is typed over the one Finance counts (V717).
create or replace function report.figures_save(p_id uuid, p_version int, p_rows jsonb) returns jsonb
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
          or (i.source <> 'typed' and (authz.level('finance') < 'view'::core.level))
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
