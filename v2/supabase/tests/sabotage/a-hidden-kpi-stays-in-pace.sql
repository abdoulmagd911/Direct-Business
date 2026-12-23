-- Sabotage: a-hidden-kpi-stays-in-pace
-- Breaks: sql:PCE-05
-- Expect: a hidden KPI is not in KPI pace
-- KPI pace reads a hidden KPI again.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.kpi_pace(date)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'and c.scope <> ''personal'' and not c.kpi_hidden') = 0 then
    raise exception 'sabotage out of date: the hidden filter moved';
  end if;
  execute pg_catalog.replace(src, 'and c.scope <> ''personal'' and not c.kpi_hidden', 'and c.scope <> ''personal''');
end
$$;
