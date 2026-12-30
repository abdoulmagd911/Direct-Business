-- Sabotage: a-replaced-report-is-still-the-last-one
-- Breaks: sql:RPT-06
-- Expect: the Overview shows the version that stands
-- A corrected older month takes the last month's place on the Overview (V770).
do $x$
declare
  was text := pg_get_functiondef('report.latest(integer)'::regprocedure);
  body text := replace(was, $f$r.edition > 1$f$, $f$false$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
