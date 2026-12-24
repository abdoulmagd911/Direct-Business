-- Sabotage: the-billing-invoice-decides-if-a-sale-is-paid
-- Breaks: sql:IMP-21
-- Expect: when the list says it is still to be issued
-- A paid sale waits for its billing invoice (V549).
do $sabotage$
declare
  src text;
  cut text := $r$ELSE o.fully_paid OR r.fully_paid$r$;
  repl text := $r$ELSE r.fully_paid$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_unit_live'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_unit_live has changed';
  end if;
  execute 'create or replace view finance.import_unit_live with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
