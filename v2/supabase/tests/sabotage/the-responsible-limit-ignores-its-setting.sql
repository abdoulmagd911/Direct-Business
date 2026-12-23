-- Sabotage: the-responsible-limit-ignores-its-setting
-- Breaks: sql:PCE-05
-- Expect: with the limit set to two, a third KPI is refused
-- The Responsible limit is a fixed three again.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.kpi_responsible_max()'::regprocedure);
begin
  if pg_catalog.strpos(src, 'coalesce((core.setting_at(''perf.kpi_responsible_max'', null, core.riyadh_today()) #>> ''{}'')::int, 3)') = 0 then
    raise exception 'sabotage out of date: the limit read moved';
  end if;
  execute pg_catalog.replace(src, 'coalesce((core.setting_at(''perf.kpi_responsible_max'', null, core.riyadh_today()) #>> ''{}'')::int, 3)', '3');
end
$$;
