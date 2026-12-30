-- Sabotage: a-cancellation-goes-to-the-client-named
-- Breaks: sql:IMP-20
-- Expect: a cancelled invoice goes to whoever has it
-- A cancellation goes to the client the file names, not to whoever has the invoice (V548).
do $sabotage$
declare
  src text;
  cut text := $r$when f.only_stored and s.n = 1 then$r$;
  repl text := $r$when false then$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
