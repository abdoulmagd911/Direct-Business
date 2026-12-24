-- Sabotage: the-log-forgets-whose-record-it-is
-- Breaks: sql:FILE-03
-- Expect: FILE-03's own records and people
-- Asked about many rows at once, an owner is not known as one (V790).
do $x$
declare
  was text := pg_get_functiondef('authz.can_see_among(uuid,text,uuid[])'::regprocedure);
  body text := replace(was, $f$elsif e.owners is not null then$f$, $f$elsif false then$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
