-- Sabotage: a-billing-invoice-with-no-sales-is-not-said
-- Breaks: sql:HLD-03
-- Expect: the one whose sale is not here is listed
-- A billing invoice whose sales are missing is not listed (V549).
do $sabotage$
declare
  src text;
  cut text := $r$and not b.found$r$;
  repl text := $r$and false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
