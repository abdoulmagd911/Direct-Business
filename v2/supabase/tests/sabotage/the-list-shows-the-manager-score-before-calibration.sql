-- Sabotage: the-list-shows-the-manager-score-before-calibration
-- Breaks: sql:APR-03
-- Expect: and not the manager's before calibration
-- The Scoring tab's read hands the manager's score to everyone who may open the appraisal.
do $$
declare
  d text := pg_catalog.pg_get_functiondef('appraisal.home()'::regprocedure);
begin
  execute pg_catalog.replace(d, 'case when x.shown then x.lead -> ''final_pct'' end', 'x.lead -> ''final_pct''');
end $$;
