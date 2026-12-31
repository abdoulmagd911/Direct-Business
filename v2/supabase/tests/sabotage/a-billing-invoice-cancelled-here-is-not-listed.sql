-- Sabotage: a-billing-invoice-cancelled-here-is-not-listed
-- Breaks: sql:HLD-05
-- Expect: is listed once, by the mark
-- A billing invoice cancelled here is said nowhere (V811).
do $sabotage$
declare
  src text;
  cut text := $r$join sold c on c.own = l.sale and$r$;
  repl text := $r$join sold c on false and$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
