-- Sabotage: a-report-hides-that-a-result-is-provisional
-- Breaks: sql:PCE-06
-- Expect: a report says how many months are typed and that they may still change
-- A numbered report shows a typed figure that may still change with no mark.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('report.kpi_rows(uuid, date, date)'::regprocedure);
begin
  if pg_catalog.strpos(src, '''provisional'', w.provisional') = 0 then
    raise exception 'sabotage out of date: the mark moved';
  end if;
  execute pg_catalog.replace(src, '''provisional'', w.provisional', '''provisional'', false');
end
$$;
