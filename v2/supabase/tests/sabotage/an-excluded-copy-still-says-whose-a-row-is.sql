-- Sabotage: an-excluded-copy-still-says-whose-a-row-is
-- Breaks: sql:IMP-20
-- Expect: an excluded copy points at nobody
-- An excluded copy still says whose a row is (V548).
do $sabotage$
declare
  src text;
  cut text := $r$and u.excluded_by is not null)$r$;
  repl text := $r$and false)$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
