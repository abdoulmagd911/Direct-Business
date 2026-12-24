-- Sabotage: the-next-report-takes-lines-of-a-replaced-one
-- Breaks: sql:RPT-06
-- Expect: the next month takes what is open
-- The next report reads any version of the last one (V717, V770).
do $x$
declare
  was text := pg_get_functiondef('report.add(uuid,date,uuid)'::regprocedure);
  body text := replace(was, $f$r.edition desc$f$, $f$r.edition$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
