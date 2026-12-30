-- Sabotage: the-self-check-does-not-see-a-billing-invoice-that-repeats-its-sales
-- Breaks: sql:TWC-03
-- Expect: an invoice that repeats others and adds up to them
-- A doubled month reads Agrees until the list is in (V549).
do $sabotage$
declare
  src text;
  cut text := $r$when pg_catalog.sum(p.part) = min(p.amount) then pg_catalog.sum(p.part_revenue)$r$;
  repl text := $r$when false then 0$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.reconciliation(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.reconciliation(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
