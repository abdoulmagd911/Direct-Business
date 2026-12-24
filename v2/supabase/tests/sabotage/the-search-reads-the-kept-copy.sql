-- Sabotage: the-search-reads-the-kept-copy
-- Breaks: sql:RPT-08
-- Expect: a search does not read the copy
-- The search looks into the kept copy (V775).
do $x$
declare
  was text := pg_get_functiondef('audit.newest_seen(uuid,integer,uuid,text[],timestamptz,timestamptz,uuid,text)'::regprocedure);
  body text := replace(was, $f$audit.shown(c.table_name, c.after)$f$, $f$c.after$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
