-- Sabotage: a-correction-takes-todays-pipeline
-- Breaks: sql:RPT-06
-- Expect: a correction does not take today
-- The pipeline of a correction is read live, a month after the period (V772).
do $x$
declare
  was text := pg_get_functiondef('report.sections_now(uuid)'::regprocedure);
  body text := replace(was, $f$k.v ->> 'id' = s.id::text$f$, $f$false$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
