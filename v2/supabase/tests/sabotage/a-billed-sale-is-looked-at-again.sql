-- Sabotage: a-billed-sale-is-looked-at-again
-- Breaks: sql:HLD-04
-- Expect: and no more once a marked billing invoice bills that sale
-- A sale already billed is still doubted (V549).
do $sabotage$
declare
  src text;
  cut text := $r$where billed.sale = s.id$r$;
  repl text := $r$where false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.reconciliation(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.reconciliation(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
