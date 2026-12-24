-- Sabotage: a-contacts-line-has-no-home
-- Breaks: sql:HIST-04
-- Expect: line says the organisation it lives on
-- A request no longer says the record whose page shows its first change.
do $x$
declare
  was text := pg_get_functiondef('audit.activity(uuid,text,timestamptz,timestamptz,integer,text[],uuid,text)'::regprocedure);
  body text := replace(was, $f$'home', home.home$f$, $f$'home', null$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
