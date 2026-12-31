-- Sabotage: a-typed-invoice-paid-after-the-close-is-still-owed
-- Breaks: sql:LED-04
-- Expect: paid after the close: nothing is left
-- A typed invoice paid after its month was closed still shows what its receipts leave open (V888).
do $sabotage$
declare
  src text;
  cut text := $r$case when pd.paid then greatest(i.total_sar, k.typed) else k.typed end$r$;
  repl text := $r$k.typed$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.unified_ledger_core(date,date,uuid,text,text,text,text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.unified_ledger_core(date,date,uuid,text,text,text,text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
