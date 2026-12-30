-- Sabotage: a-replaced-report-does-not-say-so
-- Breaks: sql:RPT-06
-- Expect: the first says what replaced it
-- The old version reads as if it still stood (V770).
do $x$
declare
  was text := pg_get_functiondef('report.get(uuid)'::regprocedure);
  body text := replace(was, $f$when next_one.status = 'issued'$f$, $f$when false$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
