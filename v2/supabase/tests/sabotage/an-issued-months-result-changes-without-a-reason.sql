-- Sabotage: an-issued-months-result-changes-without-a-reason
-- Breaks: sql:PCE-06
-- Expect: so changing it needs a reason
-- A month already in an issued report changes with no reason.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.kpi_result_save(uuid, uuid, date, jsonb, int, text)'::regprocedure);
begin
  if pg_catalog.strpos(src, ' or perf.kpi_result_needs_reason(pl.id, p_month)') = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, ' or perf.kpi_result_needs_reason(pl.id, p_month)', '');
end
$$;
