-- Sabotage: the-log-is-read-to-its-end
-- Breaks: sql:HIST-06
-- Expect: the read stops once the page is full
-- The walk goes on to the first action ever made, page full or not (V790).
do $x$
declare
  was text := pg_get_functiondef('audit.newest_seen(uuid,integer,uuid,text[],timestamptz,timestamptz,uuid,text)'::regprocedure);
  body text := replace(was, $f$pg_catalog.cardinality(found_ids) >= p_most or $f$, $f$$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
