-- Sabotage: a-quarter-target-loses-its-remainder
-- Breaks: sql:PCE-05
-- Expect: ten over a quarter is 4, 3 and 3
-- The extra ones of a count are dropped instead of going to the earlier months.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.target_period_set(uuid, uuid, text, jsonb)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'cnt / n + case when i <= cnt % n then 1 else 0 end') = 0 then
    raise exception 'sabotage out of date: the count spread moved';
  end if;
  execute pg_catalog.replace(src, 'cnt / n + case when i <= cnt % n then 1 else 0 end', 'cnt / n');
end
$$;
