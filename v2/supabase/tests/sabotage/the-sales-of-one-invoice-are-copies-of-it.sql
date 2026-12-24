-- Sabotage: the-sales-of-one-invoice-are-copies-of-it
-- Breaks: sql:TWC-04
-- Expect: two sales of one invoice are one copy
-- The parts of one invoice are added to the riyals too much (V810).
do $sabotage$
declare
  src text;
  cut text := $r$coalesce(t.copy, 'none') as copy$r$;
  repl text := $r$t.id::text as copy$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.reconciliation(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.reconciliation(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
