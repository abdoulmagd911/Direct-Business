-- Sabotage: a-correction-loses-what-was-typed
-- Breaks: sql:RPT-06
-- Expect: what was typed comes along
-- The typed lines stay behind (V770).
do $x$
declare
  was text := pg_get_functiondef('report.correct(uuid,text)'::regprocedure);
  body text := replace(was, $f$where l.report_id = r.id and$f$, $f$where false and$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
