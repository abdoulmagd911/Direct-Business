-- Sabotage: a-typed-figure-is-told-to-nobody
-- Breaks: sql:RPT-10
-- Expect: and Activity tells the typed target and result
-- A figure typed into a report is told to nobody (V845).
do $x$
declare
  was text := pg_get_functiondef('report.sees_figure(uuid,uuid)'::regprocedure);
  body text := replace(was, $f$t.type = 'plan_indicators'$f$, $f$t.type = 'notes'$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
