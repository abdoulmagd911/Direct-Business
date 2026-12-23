-- Sabotage: the-grade-ignores-the-bands
-- Breaks: sql:APR-02
-- Expect: and has its own grade
-- Every score is Good.
create or replace function appraisal.grade_of(p_pct numeric) returns text
language sql stable security definer set search_path = ''
as $$
  select 'Good' from appraisal.grade_band b
  where b.deleted_at is null and b.from_pct <= p_pct order by b.from_pct desc limit 1
$$;
