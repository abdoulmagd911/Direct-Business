-- Sabotage: an-expense-of-a-sale-recorded-here-is-not-said
-- Breaks: sql:HLD-06
-- Expect: the imported expense is in no figure, and is listed
-- An imported expense of a sale recorded here is said nowhere (V836).
do $sabotage$
declare
  src text;
  cut text := $r$c.cost <> coalesce(t.cost, 0)$r$;
  repl text := $r$false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
