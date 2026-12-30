-- Sabotage: one-sale-answers-for-two-billing-invoices
-- Breaks: sql:HLD-04
-- Expect: only the month whose sale is missing is said
-- One sale answers for two billing invoices (V549).
do $sabotage$
declare
  src text;
  cut text := $r$used := used || took;$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.billing_sales()'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.billing_sales() has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
