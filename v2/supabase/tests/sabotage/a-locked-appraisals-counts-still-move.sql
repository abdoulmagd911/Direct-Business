-- Sabotage: a-locked-appraisals-counts-still-move
-- Breaks: sql:APR-05
-- Expect: and still does when one more is logged in its cycle
-- A locked appraisal is counted again each time it is read.
do $sab$
declare d text := pg_get_functiondef('appraisal.evidence_of(appraisal.appraisal)'::regprocedure);
begin
  if position('when a.step = ''locked'' then' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'when a.step = ''locked'' then', 'when false then');
end
$sab$;
