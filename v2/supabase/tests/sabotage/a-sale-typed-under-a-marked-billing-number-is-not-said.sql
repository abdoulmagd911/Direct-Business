-- Sabotage: a-sale-typed-under-a-marked-billing-number-is-not-said
-- Breaks: sql:TWC-04
-- Expect: typed under the marked number it is one to look at
-- A sale recorded under a marked billing number is not named (V810).
do $sabotage$
declare
  src text;
  cut text := $r$where c.source = 'recorded' or (c.frozen and c.transaction_ref is null)$r$;
  repl text := $r$where false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.reconciliation(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.reconciliation(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
