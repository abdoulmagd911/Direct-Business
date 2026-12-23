-- Sabotage: a-latest-quarter-target-is-spread
-- Breaks: sql:PCE-06
-- Expect: a percentage is the same target in every month
-- A percentage target is shared out over the months.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.target_period_set(uuid, uuid, text, jsonb)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'when cat.kpi_source = ''typed'' and cat.kpi_combine <> ''sum'' then val') = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, 'when cat.kpi_source = ''typed'' and cat.kpi_combine <> ''sum'' then val', 'when false then val');
end
$$;
