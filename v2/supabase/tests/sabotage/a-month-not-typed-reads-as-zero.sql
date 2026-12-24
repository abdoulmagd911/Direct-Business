-- Sabotage: a-month-not-typed-reads-as-zero
-- Breaks: sql:PCE-06
-- Expect: a month with no result has no figure
-- A month nobody typed is read as a result of 0.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.typed_figure(uuid[], date, date)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'select t.month, t.target_value as target, r.value,') = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, 'select t.month, t.target_value as target, r.value,', 'select t.month, t.target_value as target, coalesce(r.value, 0) as value,');
end
$$;
