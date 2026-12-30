-- Sabotage: a-cancelled-copy-still-holds-the-invoice
-- Breaks: sql:IMP-17
-- Expect: an invoice cancelled under one organisation counts under the other
-- A cancelled copy still holds the invoice out of the other organisation (V542).
do $sabotage$
declare
  src text;
  cut text := $r$and not s.cancelled and not s.put_out$r$;
  repl text := $r$and not s.put_out$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_elsewhere(uuid, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_elsewhere(uuid, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
