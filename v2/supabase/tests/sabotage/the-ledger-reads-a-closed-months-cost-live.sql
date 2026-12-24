-- Sabotage: the-ledger-reads-a-closed-months-cost-live
-- Breaks: sql:FCL-07
-- Expect: the closed month did not move
-- The Ledger shows a cost approved after the close inside the closed month, so it parts from the overview (V540).
do $sabotage$
declare
  src text;
  cut text := $r$case when b.closed then$r$;
  repl text := $r$case when false then$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.ledger_calc(finance.money_row[], date, date, uuid, text, text, text, text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.ledger_calc(finance.money_row[], date, date, uuid, text, text, text, text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
