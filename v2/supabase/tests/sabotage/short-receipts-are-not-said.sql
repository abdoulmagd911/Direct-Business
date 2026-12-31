-- Sabotage: short-receipts-are-not-said
-- Breaks: sql:LED-03
-- Expect: Checks names it with the difference
-- Receipts that add up to less than a fully paid invoice are not said (V857).
do $sabotage$
declare
  src text;
  cut text := $r$f.pay_state = 'paid' and k.received < f.total_sar$r$;
  repl text := $r$false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.reconciliation(date, date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.reconciliation(date, date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
