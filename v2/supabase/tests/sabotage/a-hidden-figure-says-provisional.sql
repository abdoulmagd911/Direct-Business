-- Sabotage: a-hidden-figure-says-provisional
-- Breaks: sql:RPT-07
-- Expect: who has not reads neither
-- The hidden money keeps the word beside it (V774).
do $x$
declare
  was text := pg_get_functiondef('report.sections_kept(jsonb)'::regprocedure);
  body text := replace(was, $f$(i.v - 'provisional')$f$, $f$i.v$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
