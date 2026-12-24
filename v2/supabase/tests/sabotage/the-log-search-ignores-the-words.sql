-- Sabotage: the-log-search-ignores-the-words
-- Breaks: sql:HIST-04
-- Expect: a search finds a request by its reason, and only that one
-- The log takes the typed words and lists everything anyway.
do $x$
declare
  was text := pg_get_functiondef('audit.newest_seen(uuid,integer,uuid,text[],timestamptz,timestamptz,uuid,text)'::regprocedure);
  body text := replace(was, $f$where p_needle is null$f$, $f$where true$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
