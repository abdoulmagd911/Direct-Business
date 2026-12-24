-- Sabotage: an-issued-report-does-not-say-what-moved
-- Breaks: sql:RPT-06
-- Expect: without Finance the list says no money
-- The report is compared with itself (V773).
do $x$
declare
  was text := pg_get_functiondef('report.get(uuid)'::regprocedure);
  body text := replace(was, $f$report.compare(secs, report.sections_now(r.id))$f$, $f$report.compare(secs, secs)$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
