-- Sabotage: a-name-of-two-organisations-is-guessed
-- Breaks: sql:IMP-22
-- Expect: a contact two organisations have
-- What fits two organisations is given to one (V598).
do $sabotage$
declare
  src text;
  cut text := $r$h.n = 1 and not h.sure then$r$;
  repl text := $r$not h.sure then$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
