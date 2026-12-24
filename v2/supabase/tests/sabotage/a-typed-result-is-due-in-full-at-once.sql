-- Sabotage: a-typed-result-is-due-in-full-at-once
-- Breaks: sql:PCE-06
-- Expect: a result is judged by what was due on its as-of day
-- A result typed on the 10th is judged by the whole month.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.typed_figure(uuid[], date, date)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'else perf.working_days(t.month, r.as_of)::numeric / nullif(perf.working_days(t.month, e.last), 0) end as share') = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, 'else perf.working_days(t.month, r.as_of)::numeric / nullif(perf.working_days(t.month, e.last), 0) end as share', 'else 1 end as share');
end
$$;
