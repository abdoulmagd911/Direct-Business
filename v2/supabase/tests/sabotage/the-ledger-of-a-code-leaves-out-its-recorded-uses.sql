-- Sabotage: the-ledger-of-a-code-leaves-out-its-recorded-uses
-- Breaks: sql:LED-03
-- Expect: the Ledger of the code lists the sale its use was recorded on
-- The Ledger filtered by a code lists only the sales that carry it (V857, V820).
do $sabotage$
declare
  src text;
  cut text := $r$d.value_key = wanted_code))$r$;
  repl text := $r$false))$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.ledger_calc(finance.money_row[],date,date,uuid,text,text,text,text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.ledger_calc(finance.money_row[],date,date,uuid,text,text,text,text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
