-- Sabotage: an-expense-recorded-here-too-is-listed
-- Breaks: sql:HLD-06
-- Expect: the same cost recorded here is not listed
-- A cost that is recorded here too is doubted (V836).
do $sabotage$
declare
  src text;
  cut text := $r$c.cost <> coalesce(t.cost, 0)$r$;
  repl text := $r$true$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
