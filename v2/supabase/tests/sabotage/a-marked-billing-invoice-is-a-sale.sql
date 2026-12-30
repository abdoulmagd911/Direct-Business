-- Sabotage: a-marked-billing-invoice-is-a-sale
-- Breaks: sql:HLD-03
-- Expect: the three sales count and the billing invoice does not
-- A billing invoice the file marks counts as a sale (V549).
do $sabotage$
declare
  src text;
  cut text := $r$AND NOT (r.transaction_ref IS NULL AND r.billing)$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_unit_live'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_unit_live has changed';
  end if;
  execute 'create or replace view finance.import_unit_live with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
