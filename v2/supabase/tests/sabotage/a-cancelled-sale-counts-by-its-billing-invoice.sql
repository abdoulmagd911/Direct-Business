-- Sabotage: a-cancelled-sale-counts-by-its-billing-invoice
-- Breaks: sql:IMP-21
-- Expect: a cancelled sale counts nothing
-- A cancelled sale counts because its billing invoice is paid (V543, V549).
do $sabotage$
declare
  src text;
  cut text := $r$'voided'::text]) THEN false$r$;
  repl text := $r$'voided'::text]) THEN r.fully_paid$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_unit_live'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_unit_live has changed';
  end if;
  execute 'create or replace view finance.import_unit_live with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
