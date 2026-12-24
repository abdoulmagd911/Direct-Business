-- Sabotage: an-expense-on-a-billing-invoice-is-not-said
-- Breaks: sql:HLD-04
-- Expect: is in no figure, and is listed
-- An expense on a billing invoice is said nowhere (V549).
do $sabotage$
declare
  src text;
  cut text := $r$(k.bills or not k.here)$r$;
  repl text := $r$not k.here$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
