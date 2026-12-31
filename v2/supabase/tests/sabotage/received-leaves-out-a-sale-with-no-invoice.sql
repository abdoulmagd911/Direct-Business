-- Sabotage: received-leaves-out-a-sale-with-no-invoice
-- Breaks: sql:LED-02
-- Expect: a paid sale that waits for its invoice is received all the same
-- A paid sale with no invoice of its own yet is not in Received (V854).
do $sabotage$
declare
  src text;
  cut text := $r$where source = 'import' and invoice_number is null$r$;
  repl text := $r$where false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.unified_ledger_core(date, date, uuid, text, text, text, text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.unified_ledger_core(date, date, uuid, text, text, text, text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
