-- Sabotage: a-copied-target-lands-on-the-wrong-month
-- Breaks: sql:PCE-05
-- Expect: each moved to the same month of the new year
-- A copied target lands on the wrong month of the new year (December's figure on January, and so on).
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.plan_add(uuid, integer, text, uuid, jsonb)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'pg_catalog.make_date(p_year, pg_catalog.date_part(''month'', t.month)::int, 1)') = 0 then
    raise exception 'sabotage out of date: the month move changed';
  end if;
  execute pg_catalog.replace(src, 'pg_catalog.make_date(p_year, pg_catalog.date_part(''month'', t.month)::int, 1)',
                             'pg_catalog.make_date(p_year, 13 - pg_catalog.date_part(''month'', t.month)::int, 1)');
end
$$;
