-- Sabotage: the-log-forgets-who-works-on-a-record
-- Breaks: sql:HIST-06
-- Expect: whoever works on a record sees its actions
-- Asked about many rows at once, the people of a record are not known as such (V790).
do $x$
declare
  was text := pg_get_functiondef('authz.can_see_among(uuid,text,uuid[])'::regprocedure);
  body text := replace(was, $f$'$1 in (select $f$, $f$'false and $1 in (select $f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
