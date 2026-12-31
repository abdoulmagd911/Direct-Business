-- Sabotage: a-paid-sale-with-no-invoice-shows-its-number-as-one
-- Breaks: sql:LED-02
-- Expect: the third shows no invoice number
-- A paid sale with no invoice is listed as an invoice of that number (V854).
do $sabotage$
declare
  src text;
  cut text := $r$coalesce(transaction_number, invoice_id), null, unit_kind$r$;
  repl text := $r$coalesce(transaction_number, invoice_id), transaction_number, unit_kind$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.unified_ledger_core(date, date, uuid, text, text, text, text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.unified_ledger_core(date, date, uuid, text, text, text, text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
