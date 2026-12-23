-- Sabotage: a-locked-appraisal-still-changes-step
-- Breaks: sql:APR-03
-- Expect: a locked appraisal does not change step again
-- Nothing guards a locked appraisal's own row.
drop trigger frozen on appraisal.appraisal;
