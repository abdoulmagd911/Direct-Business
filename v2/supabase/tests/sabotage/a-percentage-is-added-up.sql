-- Sabotage: a-percentage-is-added-up
-- Breaks: sql:PCE-06
-- Expect: a percentage is averaged, never added
-- The months of an averaged KPI are added up.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.typed_figure(uuid[], date, date)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'else round(avg(m.value), 2) end as actual') = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, 'else round(avg(m.value), 2) end as actual', 'else sum(m.value) end as actual');
end
$$;
