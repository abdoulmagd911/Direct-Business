-- Sabotage: a-staff-address-says-whose-a-row-is
-- Breaks: sql:IMP-22
-- Expect: an address of our own people names nobody
-- A staff address names an organisation (V32, V598).
do $sabotage$
declare
  src text;
  cut text := $r$where b.deleted_at is null and b.kind = 'email'$r$;
  repl text := $r$where false and b.kind = 'email'$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
