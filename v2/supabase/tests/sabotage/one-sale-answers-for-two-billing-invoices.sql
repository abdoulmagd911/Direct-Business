-- Sabotage: one-sale-answers-for-two-billing-invoices
-- Breaks: sql:HLD-03
-- Expect: the one whose sale is not here is listed
-- One sale answers for two billing invoices (V549).
do $sabotage$
declare
  src text;
  cut text := $r$p.same >= b.nth$r$;
  repl text := $r$p.same >= 1$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_billing'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_billing has changed';
  end if;
  execute 'create or replace view finance.import_billing with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
