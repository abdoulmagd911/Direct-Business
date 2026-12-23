-- Sabotage: a-report-number-is-given-twice
-- Breaks: sql:RPT-01
-- Expect: report_number_key
-- The next number is always the first of its year (V716).
create or replace function report.next_seq(p_year int) returns int
language sql stable security definer set search_path = ''
as $$
  select greatest(1,
                  case when n.restarts = 'never' or n.next_year = p_year then n.next_number end)
  from report.numbering n
$$;
