-- Sabotage: the-part-of-a-cancelled-sale-is-not-said
-- Breaks: sql:HLD-07
-- Expect: a cancelled sale counts nothing, and what its invoice adds is said
-- What a paid monthly invoice adds to its sales that are left is in no figure and in no list (V896).
do $sabotage$
declare
  src text;
  cut text := $r$join finance.status_map s on s.id = b.status_id and s.maps_to = 'paid'$r$;
  repl text := $r$join finance.status_map s on false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
