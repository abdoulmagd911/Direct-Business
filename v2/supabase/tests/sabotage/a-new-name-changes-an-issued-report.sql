-- Sabotage: a-new-name-changes-an-issued-report
-- Breaks: sql:RPT-09
-- Expect: the issued report stays word for word
-- An issued report reads its sections from the pages of today (V58, V715).
do $x$
declare
  was text := pg_get_functiondef('report.get(uuid)'::regprocedure);
  body text := replace(was, $f$then report.sections_kept(r.snapshot) else$f$, $f$then report.sections_now(r.id) else$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
