-- Sabotage: a-billing-invoice-cancelled-before-the-list-is-not-said
-- Breaks: sql:HLD-03
-- Expect: is listed when the list names the cancelled invoice later
-- A billing invoice cancelled before the list is said nowhere (V549).
do $sabotage$
declare
  src text;
  cut text := $r$and f ->> 'number' = pg_catalog.upper(r.invoice_ref)$r$;
  repl text := $r$and false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
