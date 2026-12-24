-- Sabotage: what-an-invoice-adds-is-not-said
-- Breaks: sql:HLD-06
-- Expect: the 200 the invoice adds is listed
-- An invoice of more than its listed sales is said nowhere (V835).
do $sabotage$
declare
  src text;
  cut text := $r$o.amount - o.listed >= 1$r$;
  repl text := $r$false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
