-- Sabotage: a-sale-a-closed-month-kept-is-listed-as-lost
-- Breaks: sql:HLD-07
-- Expect: the closed month keeps the sale cancelled later, and nothing of it is missing
-- A sale cancelled after its month was closed still counts there, and Checks says all the same that it is missing (V896).
do $sabotage$
declare
  src text;
  cut text := $r$not coalesce(m.counted, false) and m.excluded_by is null$r$;
  repl text := $r$m.excluded_by is null$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
