-- Sabotage: a-sale-cancelled-here-only-is-not-listed
-- Breaks: sql:HLD-05
-- Expect: it counts as before, and is listed
-- A sale cancelled here and paid in the file is said nowhere (V811).
do $sabotage$
declare
  src text;
  cut text := $r$on c.own = m.own and (m.partner_id is null$r$;
  repl text := $r$on false and (m.partner_id is null$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
