-- Sabotage: a-records-history-holds-the-kept-copy
-- Breaks: sql:RPT-08
-- Expect: own history is the same
-- The history of one record gives the logged row whole (V775).
do $x$
declare
  was text := pg_get_functiondef('audit.record_history(text,uuid)'::regprocedure);
  body text := replace(was, $f$audit.shown(c.table_name, c.after)$f$, $f$c.after$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
