-- Sabotage: a-typed-target-is-told-without-finance
-- Breaks: sql:RPT-08
-- Expect: nor is a target of a Finance figure told
-- Every reader of the report is told the typed target (V775).
do $x$
declare
  was text := pg_get_functiondef('report.sees_figure(uuid,uuid)'::regprocedure);
  body text := replace(was, $f$i.source not in$f$, $f$true or i.source not in$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
