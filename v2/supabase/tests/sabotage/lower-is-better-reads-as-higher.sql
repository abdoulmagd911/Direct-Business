-- Sabotage: lower-is-better-reads-as-higher
-- Breaks: sql:PCE-06
-- Expect: lower is better: 10 against 5 is half as good
-- A KPI where lower is better is judged as if more were better.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.typed_figure(uuid[], date, date)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'c.kpi_direction = ''lower'' as lower') = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, 'c.kpi_direction = ''lower'' as lower', 'false as lower');
end
$$;
