-- Sabotage: a-kept-sale-counts-again-as-its-transaction
-- Breaks: sql:FCL-10
-- Expect: July lists the cost that came late
-- A sale a closed month kept by its invoice row counts again as its transaction (V540, V549).
do $sabotage$
declare
  src text;
  cut text := $r$ON g.transaction_ref IS NULL AND r.transaction_ref = g.invoice_ref$r$;
  repl text := $r$ON false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_again'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_again has changed';
  end if;
  execute 'create or replace view finance.import_again with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
