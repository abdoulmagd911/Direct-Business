-- Sabotage: a-replaced-report-is-corrected-again
-- Breaks: sql:RPT-06
-- Expect: one correction at a time
-- A second correction of the same version is let through to the index (V770).
do $x$
declare
  was text := pg_get_functiondef('report.correct(uuid,text)'::regprocedure);
  body text := replace(was, $f$x.corrects_id = r.id and$f$, $f$false and$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
