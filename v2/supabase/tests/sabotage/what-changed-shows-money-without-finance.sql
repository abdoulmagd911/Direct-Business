-- Sabotage: what-changed-shows-money-without-finance
-- Breaks: sql:RPT-07
-- Expect: nor a KPI counted in riyals
-- A KPI in riyals is in the list for everybody (V773).
do $x$
declare
  was text := pg_get_functiondef('report.facts(jsonb,boolean)'::regprocedure);
  body text := replace(was, $f$(p_money or not$f$, $f$(true or not$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
