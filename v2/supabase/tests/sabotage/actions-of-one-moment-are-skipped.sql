-- Sabotage: actions-of-one-moment-are-skipped
-- Breaks: sql:HIST-06
-- Expect: older pages follow without a gap or a repeat
-- An older page starts at the next moment, and what else was done at the last one is lost (V790).
do $x$
declare
  was text := pg_get_functiondef('audit.newest_seen(uuid,integer,uuid,text[],timestamptz,timestamptz,uuid,text)'::regprocedure);
  body text := replace(was, $f$or (p_before_id is not null and q.at = p_before and q.id > p_before_id)$f$, $f$$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
