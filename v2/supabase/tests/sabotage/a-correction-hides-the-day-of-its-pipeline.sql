-- Sabotage: a-correction-hides-the-day-of-its-pipeline
-- Breaks: sql:RPT-06
-- Expect: and says which day it is from
-- The kept pipeline comes without its day (V777).
do $x$
declare
  was text := pg_get_functiondef('report.sections_now(uuid)'::regprocedure);
  body text := replace(was, $f$when kept_on is null$f$, $f$when true$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
