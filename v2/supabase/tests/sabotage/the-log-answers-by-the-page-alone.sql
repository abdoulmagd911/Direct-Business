-- Sabotage: the-log-answers-by-the-page-alone
-- Breaks: sql:CRL-02
-- Expect: a manager without Finance finds no credit limit anywhere
-- Asked about many rows at once, the page’s level answers for a record type with a rule of its own (V790).
do $x$
declare
  was text := pg_get_functiondef('authz.can_see_among(uuid,text,uuid[])'::regprocedure);
  body text := replace(was, $f$if e.level is not null then$f$, $f$if false then$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
