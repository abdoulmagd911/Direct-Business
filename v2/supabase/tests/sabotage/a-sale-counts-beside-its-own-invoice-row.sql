-- Sabotage: a-sale-counts-beside-its-own-invoice-row
-- Breaks: sql:IMP-21
-- Expect: one sale with its cost
-- A transaction and its own row of the invoice export both count (V549).
do $sabotage$
declare
  src text;
  cut text := $r$AND t.kind <> 'expense'::text AND t.transaction_ref = r.invoice_ref$r$;
  repl text := $r$AND false AND t.transaction_ref = r.invoice_ref$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_unit_live'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_unit_live has changed';
  end if;
  execute 'create or replace view finance.import_unit_live with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
