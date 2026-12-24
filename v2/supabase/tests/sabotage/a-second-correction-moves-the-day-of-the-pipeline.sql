-- Sabotage: a-second-correction-moves-the-day-of-the-pipeline
-- Breaks: sql:RPT-06
-- Expect: the pipeline is still the first day
-- A third version dates the pipeline by the second (V777).
do $x$
declare
  was text := pg_get_functiondef('report.sections_now(uuid)'::regprocedure);
  body text := replace(was, $f$coalesce(k.v #>> '{data,as_of}', kept_on::text)$f$, $f$kept_on::text$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
