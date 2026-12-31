-- Sabotage: a-sale-paid-with-its-monthly-invoice-after-the-close-is-still-owed
-- Breaks: sql:LED-04
-- Expect: paid with its monthly invoice
-- A sale whose monthly invoice was paid after the month was closed still waits in the Ledger, though Owed says 0 (V888).
do $sabotage$
declare
  src text;
  cut text := $r$and s.maps_to = 'paid'$r$;
  repl text := $r$and false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.unified_ledger_core(date,date,uuid,text,text,text,text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.unified_ledger_core(date,date,uuid,text,text,text,text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
