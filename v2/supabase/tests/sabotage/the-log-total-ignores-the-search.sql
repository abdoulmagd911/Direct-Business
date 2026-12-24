-- Sabotage: the-log-total-ignores-the-search
-- Breaks: sql:HIST-04
-- Expect: and the total says none
-- The total counts the whole log, not what was searched for.
do $x$
declare
  was text := pg_get_functiondef('audit.activity_total(uuid,text,timestamptz,text[],text)'::regprocedure);
  body text := replace(was, $f$audit.search_needle(p_q)$f$, $f$null$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
