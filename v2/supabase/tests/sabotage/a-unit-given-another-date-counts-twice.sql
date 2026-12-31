-- Sabotage: a-unit-given-another-date-counts-twice
-- Breaks: sql:FCL-07
-- Expect: nothing counts twice over the two months
-- A unit kept by a closed month counts again in the month its new date falls in (V540).
do $sabotage$
declare
  src text;
  cut text := $r$k.invoice_id = r.invoice_id$r$;
  repl text := $r$false AND k.invoice_id = r.invoice_id$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.money_row_calc'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.money_row_calc has changed';
  end if;
  execute 'create or replace view finance.money_row_calc with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
