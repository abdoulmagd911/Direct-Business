-- Sabotage: a-row-with-a-sale-branch-is-a-suspect
-- Breaks: sql:HLD-04
-- Expect: a line answers for one sale
-- A sale is taken for the billing invoice of an earlier one (V549).
do $sabotage$
declare
  src text;
  cut text := $r$and not b.branched$r$;
  repl text := $r$and true$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.reconciliation(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.reconciliation(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
