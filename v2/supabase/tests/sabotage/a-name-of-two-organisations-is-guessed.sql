-- Sabotage: a-name-of-two-organisations-is-guessed
-- Breaks: sql:IMP-22
-- Expect: an e-mail of another is a person
-- What fits two organisations is given to one (V598).
do $sabotage$
declare
  src text;
  cut text := $r$and h.sure then h.partner_id end$r$;
  repl text := $r$and (h.sure or h.n > 1) then coalesce(h.partner_id, h.options[1]) end$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
