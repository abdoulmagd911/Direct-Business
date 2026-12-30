-- Sabotage: a-copied-plan-counts-a-typed-kpi
-- Breaks: sql:PCE-06
-- Expect: next year's plan keeps the unit, the rule and the targets, with no result
-- A plan copied from another counts every KPI again.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.plan_add(uuid, int, text, uuid, jsonb)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'c.kpi_source, c.kpi_unit, c.kpi_direction, c.kpi_combine') = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, 'c.kpi_source, c.kpi_unit, c.kpi_direction, c.kpi_combine', '''counted'', c.kpi_unit, c.kpi_direction, c.kpi_combine');
end
$$;
