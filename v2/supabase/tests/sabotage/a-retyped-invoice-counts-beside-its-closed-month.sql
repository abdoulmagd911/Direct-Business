-- Sabotage: a-retyped-invoice-counts-beside-its-closed-month
-- Breaks: sql:FCL-08
-- Expect: nor does one typed here, removed and typed again
-- An invoice a closed month kept, removed and typed again, counts a second time (V540).
do $sabotage$
declare
  src text;
  cut text := $r$k.invoice_id <> r.invoice_id$r$;
  repl text := $r$k.invoice_id <> r.invoice_id AND false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.money_row_calc'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.money_row_calc has changed';
  end if;
  execute 'create or replace view finance.money_row_calc with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
