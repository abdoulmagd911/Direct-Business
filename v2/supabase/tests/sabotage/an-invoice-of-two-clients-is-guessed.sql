-- Sabotage: an-invoice-of-two-clients-is-guessed
-- Breaks: sql:IMP-20
-- Expect: an invoice given to two organisations is a person’s to settle
-- An invoice the file gives to two organisations goes to one of them (V548).
do $sabotage$
declare
  src text;
  cut text := $r$case when pg_catalog.count(distinct d.partner_id) = 1 and$r$;
  repl text := $r$case when pg_catalog.count(distinct d.partner_id) >= 1 and$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
