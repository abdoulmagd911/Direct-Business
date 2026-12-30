-- Sabotage: a-period-runs-into-the-next-year
-- Breaks: sql:RPT-05
-- Expect: the draft ends where its year ends now
-- A period counts whole months past the end of its year.
create or replace function report.period_end(p_follows text, p_months int, p_start date) returns date
language sql stable security definer set search_path = ''
as $$
  select ((p_start + pg_catalog.make_interval(months => p_months) - interval '1 day')::date)
$$;
