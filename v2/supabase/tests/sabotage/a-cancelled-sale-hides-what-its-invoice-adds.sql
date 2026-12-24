-- Sabotage: a-cancelled-sale-hides-what-its-invoice-adds
-- Breaks: sql:HLD-06
-- Expect: so its part is said too
-- A cancelled sale is taken as one that counts (V835).
do $sabotage$
declare
  src text;
  cut text := $r$filter (where w.id is null)$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
