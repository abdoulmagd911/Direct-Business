-- Sabotage: a-list-after-the-close-leaves-the-warning
-- Breaks: sql:FCL-11
-- Expect: the list read after the close takes the warning off
-- The transaction list read after the close leaves the warning on the kept sale (V855).
do $sabotage$
declare
  src text;
  cut text := $r$COALESCE(t.missing_transaction, false) AS$r$;
  repl text := $r$(COALESCE(t.missing_transaction, false) OR r.missing_transaction AND NOT (EXISTS ( SELECT 1
     FROM work.import_record y WHERE y.kind = 'expense'::text AND y.transaction_ref = r.invoice_ref))) AS$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_unit'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_unit has changed';
  end if;
  execute 'create or replace view finance.import_unit with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
