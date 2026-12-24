-- Sabotage: an-expense-does-not-find-its-sales-own-row
-- Breaks: sql:IMP-22
-- Expect: an expense goes to the organisation that has its sale
-- An expense is left out though its sale is stored (V549, V598).
do $sabotage$
declare
  src text;
  cut text := $r$on r.invoice_ref = f.txn and r.transaction_ref is null$r$;
  repl text := $r$on false$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
