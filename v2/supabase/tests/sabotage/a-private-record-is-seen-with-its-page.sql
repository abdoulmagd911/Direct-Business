-- Sabotage: a-private-record-is-seen-with-its-page
-- Breaks: sql:VIS-01
-- Expect: Activity does not show the head a change to a record they cannot see
-- Asked about many rows at once, a private record is seen by everyone its page is open to (V790).
do $x$
declare
  was text := pg_get_functiondef('authz.can_see_among(uuid,text,uuid[])'::regprocedure);
  body text := replace(was, $f$if not e.private and $f$, $f$if $f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
