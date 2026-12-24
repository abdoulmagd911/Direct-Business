-- Sabotage: the-self-check-points-at-any-invoice
-- Breaks: sql:TWC-03
-- Expect: an equal amount with a tax number is one to look at
-- Two sales of one amount are called one (V549).
do $sabotage$
declare
  src text;
  cut text := $r$else s.amount = b.amount and b.taxed and not s.taxed end$r$;
  repl text := $r$else s.amount = b.amount end$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.reconciliation(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.reconciliation(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
