-- Sabotage: a-kept-invoices-transactions-count-beside-it
-- Breaks: sql:FCL-08
-- Expect: the transactions of an invoice kept whole do not count beside it
-- The second transaction of an invoice kept whole counts in the next month (V540).
do $sabotage$
declare
  src text;
  cut text := $r$r_1.partner_id = k_1.partner_id$r$;
  repl text := $r$r_1.partner_id = k_1.partner_id AND false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_again'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_again has changed';
  end if;
  execute 'create or replace view finance.import_again with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
