-- Sabotage: the-career-view-shows-a-result-before-calibration
-- Breaks: sql:CRV-01
-- Expect: the person reads no result before calibration
-- The person reads their manager's figures while they are being written.
create or replace function perf.career_result_shown(a appraisal.appraisal) returns boolean
language sql stable security definer set search_path = ''
as $$
  select a.step <> 'draft' or coalesce(appraisal.reader(a) in ('evaluator', 'admin'), false)
      or coalesce(appraisal.reader(a) = 'person', false) and a.step in ('calibration', 'acknowledged')
$$;
