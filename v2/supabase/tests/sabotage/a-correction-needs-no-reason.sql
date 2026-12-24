-- Sabotage: a-correction-needs-no-reason
-- Breaks: sql:RPT-06
-- Expect: a correction has a reason
-- The reason is not asked for (V770): the refusal is the table's own.
do $x$
declare
  was text := pg_get_functiondef('report.correct(uuid,text)'::regprocedure);
  body text := replace(was, $f$if why = '' or$f$, $f$if$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
