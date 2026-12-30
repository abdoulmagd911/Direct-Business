-- Sabotage: a-collected-invoice-leaves-its-sales-owed
-- Breaks: sql:OWE-01
-- Expect: the billing invoice is owed once
-- A billed sale is owed by its own row too (V597).
do $sabotage$
declare
  src text;
  cut text := $r$AND t.invoice_ref <> r_1.invoice_ref AND$r$;
  repl text := $r$AND false AND$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_owed'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_owed has changed';
  end if;
  execute 'create or replace view finance.import_owed with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
