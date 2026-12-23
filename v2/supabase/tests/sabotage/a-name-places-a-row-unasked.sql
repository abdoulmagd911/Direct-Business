-- Sabotage: a-name-places-a-row-unasked
-- Breaks: sql:IMP-22
-- Expect: name only suggests it
-- A name places a row with nobody asked (V421, V598).
do $sabotage$
declare
  src text;
  cut text := $r$when n.row_no is null and s.n is null and h.n = 1 and h.sure then$r$;
  repl text := $r$when n.row_no is null and s.n is null and h.n = 1 then$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
