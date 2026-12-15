-- Sabotage: a-cycle-starts-in-march
-- Breaks: sql:APR-01
-- Expect: the cycle runs from 1 April
-- The appraisal cycle starts on 1 March, not 1 April.
create or replace function perf.appraisal_cycle_start(p_day date) returns date
language sql immutable security invoker set search_path = ''
as $$
  select case when pg_catalog.date_part('month', p_day) >= 3
              then pg_catalog.make_date(pg_catalog.date_part('year', p_day)::int, 3, 1)
              else pg_catalog.make_date(pg_catalog.date_part('year', p_day)::int - 1, 4, 1) end
$$;
