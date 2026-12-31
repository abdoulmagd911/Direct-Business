-- Sabotage: an-unpaid-invoice-of-a-closed-month-reads-as-paid
-- Breaks: sql:LED-04
-- Expect: unpaid at the close: each reads its receipts
-- Every typed invoice that waits in a closed month shows nothing left, paid or not (V888).
do $sabotage$
declare
  src text;
  cut text := $r$case when pd.paid then greatest(i.total_sar, k.typed) else k.typed end$r$;
  repl text := $r$greatest(i.total_sar, k.typed)$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.unified_ledger_core(date,date,uuid,text,text,text,text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.unified_ledger_core(date,date,uuid,text,text,text,text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
