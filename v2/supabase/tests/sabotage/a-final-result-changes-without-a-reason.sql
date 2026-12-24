-- Sabotage: a-final-result-changes-without-a-reason
-- Breaks: sql:PCE-06
-- Expect: Final needs a reason
-- A Final result is made and changed with no reason.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.kpi_result_save(uuid, uuid, date, jsonb, int, text)'::regprocedure);
begin
  if pg_catalog.strpos(src, '''final'' in (n.figure_state, cur.figure_state) or ') = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, '''final'' in (n.figure_state, cur.figure_state) or ', '');
end
$$;
