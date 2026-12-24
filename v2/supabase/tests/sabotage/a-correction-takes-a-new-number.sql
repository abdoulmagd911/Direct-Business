-- Sabotage: a-correction-takes-a-new-number
-- Breaks: sql:RPT-06
-- Expect: the number it will take
-- The version is not written after the number it corrects (V771).
do $x$
declare
  was text := pg_get_functiondef('report.corrected_number(uuid)'::regprocedure);
  body text := replace(was, $f$where r.id = p_id$f$, $f$where r.id = p_id and false$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
