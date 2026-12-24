-- Sabotage: a-billed-sale-is-owed-beside-its-invoice
-- Breaks: sql:OWE-01
-- Expect: a sale is owed once with the invoice that bills it
-- A billed sale is owed as well as its billing invoice (V597).
do $sabotage$
declare
  src text;
  cut text := $r$WHERE b.partner_id = r_1.partner_id AND b.transaction_ref IS NULL AND b.invoice_ref = r_1.invoice_ref$r$;
  repl text := $r$WHERE false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_owed'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_owed has changed';
  end if;
  execute 'create or replace view finance.import_owed with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
