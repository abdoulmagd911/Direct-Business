-- Sabotage: a-private-record-is-in-the-admins-log
-- Breaks: sql:NOTE-02
-- Expect: nor see it on the Activity page
-- Asked about many rows at once, a rule that holds for admins too is passed over for them (V790, V454).
do $x$
declare
  was text := pg_get_functiondef('authz.can_see_among(uuid,text,uuid[])'::regprocedure);
  body text := replace(was, $f$if not e.rule_only then$f$, $f$if true then$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
