-- Sabotage: what-changed-reads-the-report-unfiltered
-- Breaks: sql:RPT-06
-- Expect: without Finance the list says no money
-- The list compares the figures as they were kept, whoever reads (V773).
do $x$
declare
  was text := pg_get_functiondef('report.get(uuid)'::regprocedure);
  body text := replace(was, $f$report.compare(secs, report.sections_now(r.id))$f$, $f$report.compare(r.snapshot -> 'sections', report.sections_now(r.id))$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
