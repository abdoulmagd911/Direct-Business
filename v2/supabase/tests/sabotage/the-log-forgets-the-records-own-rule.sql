-- Sabotage: the-log-forgets-the-records-own-rule
-- Breaks: sql:APR-07
-- Expect: the person reads their own side in Activity
-- Asked about many rows at once, the record type’s own rule is not asked (V790, V754).
do $x$
declare
  was text := pg_get_functiondef('authz.can_see_among(uuid,text,uuid[])'::regprocedure);
  body text := replace(was, $f$if e.visible is not null then$f$, $f$if false then$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
