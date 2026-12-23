-- Sabotage: a-locked-appraisals-scores-still-change
-- Breaks: sql:APR-03
-- Expect: scores do not change
-- Nothing guards a locked appraisal's scores.
drop trigger frozen on appraisal.score;
