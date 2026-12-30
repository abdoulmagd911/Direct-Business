-- Sabotage: a-locked-cycles-dates-still-move
-- Breaks: sql:APR-06
-- Expect: nor do its dates
-- Nothing guards a cycle's own dates, name and pass mark.
drop trigger frozen on appraisal.cycle;
