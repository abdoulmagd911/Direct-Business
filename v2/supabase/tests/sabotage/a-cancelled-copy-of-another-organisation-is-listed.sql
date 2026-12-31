-- Sabotage: a-cancelled-copy-of-another-organisation-is-listed
-- Breaks: sql:HLD-05
-- Expect: a cancelled copy of another organisation is not listed
-- A copy cancelled to put the organisation right is doubted (V811, V542).
do $sabotage$
declare
  src text;
  cut text := $r$c.own = m.own and (m.partner_id is null or m.partner_id = c.partner_id)$r$;
  repl text := $r$c.own = m.own$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
