-- Sabotage: a-typed-figure-is-told-without-its-section
-- Breaks: sql:RPT-10
-- Expect: and Activity does not tell the figures typed into it
-- A figure typed into a report is told to a reader whose KPIs are closed (V845).
do $x$
declare
  was text := pg_get_functiondef('report.sees_figure(uuid,uuid)'::regprocedure);
  body text := replace(was, $f$t.type = 'plan_indicators'$f$, $f$t.type = 'plan_indicators' and false union all select true limit 1$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
