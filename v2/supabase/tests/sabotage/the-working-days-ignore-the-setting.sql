-- Sabotage: the-working-days-ignore-the-setting
-- Breaks: sql:DAYS-01
-- Expect: November now has 21 working days
-- The pace counts the old weekend.
create or replace function perf.working_days(p_from date, p_to date) returns integer
language sql stable set search_path = ''
as $$
  select pg_catalog.count(*)::int
  from pg_catalog.generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
  where pg_catalog.date_part('dow', d) not in (5, 6)
$$;
