-- Sabotage: a-whole-company-row-ignores-its-client-number
-- Breaks: sql:IMP-20
-- Expect: the client number says whose it is
-- A row of a whole-company file is not placed by its client number (V548).
do $sabotage$
declare
  src text;
  cut text := $r$when n.partner_id is not null then n.partner_id$r$;
  repl text := $r$when false then n.partner_id$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
