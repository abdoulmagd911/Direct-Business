-- Sabotage: a-client-number-keeps-its-decimal
-- Breaks: sql:IMP-20
-- Expect: a decimal nought is not part of a client number
-- A client number written 990572.0 is read as 9905720 (V548).
do $sabotage$
declare
  src text;
  cut text := $r$pg_catalog.regexp_replace(w.said, '[.]0*$', '')$r$;
  repl text := $r$w.said$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
