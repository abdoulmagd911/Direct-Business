-- Sabotage: the-hr-file-lists-later-evidence
-- Breaks: sql:APR-06
-- Expect: and so does its row of the HR file
-- The evidence list of the HR file is read again each time.
do $sab$
declare d text := pg_get_functiondef('appraisal.hr_evidence(appraisal.appraisal)'::regprocedure);
begin
  if position('when a.step = ''locked'' and' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'when a.step = ''locked'' and', 'when false and');
end
$sab$;
