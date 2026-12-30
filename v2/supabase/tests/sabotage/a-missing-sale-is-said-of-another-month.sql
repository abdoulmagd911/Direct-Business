-- Sabotage: a-missing-sale-is-said-of-another-month
-- Breaks: sql:HLD-04
-- Expect: only the month whose sale is missing is said
-- A missing sale is said of the wrong month (V549).
do $sabotage$
declare
  src text;
  cut text := $r$else c.before end loop$r$;
  repl text := $r$else pg_catalog.cardinality(c.sales) end loop$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.billing_sales()'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.billing_sales() has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
