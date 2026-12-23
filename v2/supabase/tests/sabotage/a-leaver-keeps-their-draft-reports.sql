-- Sabotage: a-leaver-keeps-their-draft-reports
-- Breaks: sql:LEAVE-05
-- Expect: person.open_work
-- The hand-over forgets the draft reports (V366).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over(uuid,uuid)'::regprocedure),
    $f$update report.report r set person_id = p_to where$f$,
    $f$update report.report r set person_id = p_to where false and$f$);
end
$x$;
