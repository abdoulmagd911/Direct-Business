-- Sabotage: a-name-places-a-row-unasked
-- Breaks: sql:IMP-22
-- Expect: a recorded e-mail only suggests whose it is
-- A name or an e-mail places a row with nobody asked (V421, V598).
do $sabotage$
declare
  src text;
  cut text := $r$and h.sure then h.partner_id end$r$;
  repl text := $r$and h.n = 1 then h.options[1] end$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
