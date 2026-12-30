-- Sabotage: an-email-places-a-row-of-another-name
-- Breaks: sql:IMP-22
-- Expect: a recorded e-mail only suggests whose it is
-- An e-mail alone places a row (V421, V598).
do $sabotage$
declare
  src text;
  cut text := $r$(pg_catalog.bool_or(k.mail) and pg_catalog.bool_or(k.key like 'name:%'))$r$;
  repl text := $r$pg_catalog.bool_or(k.mail)$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
