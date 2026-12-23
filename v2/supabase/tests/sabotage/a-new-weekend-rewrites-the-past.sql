-- Sabotage: a-new-weekend-rewrites-the-past
-- Breaks: sql:DAYS-01
-- Expect: October keeps the weekend it had
-- Today's weekend is used for every month, so a past month's pace moves.
create or replace function perf.working_days(p_from date, p_to date) returns integer
language sql stable set search_path = ''
as $$
  select pg_catalog.count(*)::int
  from pg_catalog.generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
  where not core.is_weekend(core.riyadh_today() + ((pg_catalog.date_part('dow', d) - pg_catalog.date_part('dow', core.riyadh_today()))::int + 7) % 7)
$$;
