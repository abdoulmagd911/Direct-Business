-- Sabotage: a-typed-paid-invoice-waits-for-its-receipt
-- Breaks: sql:LED-03
-- Expect: two typed invoices fully paid, no receipt typed
-- A typed invoice marked Fully Paid is received only once its receipt is typed (V857).
do $sabotage$
declare
  src text;
  cut text := $r$= 'paid' as collectable_paid$r$;
  repl text := $r$= 'nothing' as collectable_paid$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.ledger_calc(finance.money_row[],date,date,uuid,text,text,text,text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.ledger_calc(finance.money_row[],date,date,uuid,text,text,text,text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
