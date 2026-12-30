-- Sabotage: whose-a-row-is-needs-no-right-to-import
-- Breaks: sql:IMP-20
-- Expect: a person without the right to import does not ask
-- Whose a row is can be asked without the right to import (V548).
do $sabotage$
declare
  src text;
  cut text := $r$perform work.import_require();$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('api.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: api.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
