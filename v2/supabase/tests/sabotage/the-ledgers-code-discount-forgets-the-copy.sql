-- Sabotage: the-ledgers-code-discount-forgets-the-copy
-- Breaks: sql:LED-03
-- Expect: the discount of a use on the typed copy is in the Ledger
-- The discount of a use recorded on an invoice whose imported copy counts is left out (V857).
do $sabotage$
declare
  src text := pg_catalog.pg_get_functiondef('finance.unified_ledger_core(date,date,uuid,text,text,text,text)'::regprocedure);
  cut text := $r$where x.source = 'import' and x.use_id is not null$r$;
begin
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.unified_ledger_core has changed';
  end if;
  execute pg_catalog.replace(src, cut, $r$where false$r$);
end
$sabotage$;
