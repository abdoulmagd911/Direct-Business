-- Sabotage: the-log-search-finds-what-the-reader-may-not-see
-- Breaks: sql:HIST-04
-- Expect: and never by the words of the note they may not see
-- The search reads every change of a request, the ones the reader may not see among them.
do $x$
declare
  was text := pg_get_functiondef('audit.newest_seen(uuid,integer,uuid,text[],timestamptz,timestamptz,uuid,text)'::regprocedure);
  body text := replace(was, $f$or q.says
$f$, $f$or q.says or exists (select 1 from audit.change o where o.request_id = q.id
                                                             and audit.change_says(o.before, o.after, p_needle))
$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
