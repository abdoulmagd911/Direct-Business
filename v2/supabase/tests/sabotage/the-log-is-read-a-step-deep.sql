-- Sabotage: the-log-is-read-a-step-deep
-- Breaks: sql:HIST-06
-- Expect: how many wait is counted to one more than a page, no further
-- The walk ends after its first step (V790).
do $x$
declare
  was text := pg_get_functiondef('audit.newest_seen(uuid,integer,uuid,text[],timestamptz,timestamptz,uuid,text)'::regprocedure);
  body text := replace(was, $f$exit when pg_catalog.cardinality(found_ids) >= p_most or pg_catalog.cardinality(step) < step_size;$f$, $f$exit;$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
