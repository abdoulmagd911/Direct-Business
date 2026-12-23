-- Sabotage: a-year-value-loses-its-halalas
-- Breaks: sql:PCE-05
-- Expect: the months of a deal value add up to the year to the halala
-- Every month gets the even share; the remainder is lost.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.target_period_set(uuid, uuid, text, jsonb)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'when i = n then val - each_val * (n - 1)') = 0 then
    raise exception 'sabotage out of date: the value remainder moved';
  end if;
  execute pg_catalog.replace(src, 'when i = n then val - each_val * (n - 1)', 'when i = n then each_val');
end
$$;
