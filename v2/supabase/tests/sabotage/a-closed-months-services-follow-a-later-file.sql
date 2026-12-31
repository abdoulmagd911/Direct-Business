-- Sabotage: a-closed-months-services-follow-a-later-file
-- Breaks: sql:FCL-11
-- Expect: a newer file moves no service of the closed month
-- A closed month reads the services of its units as they are now (V855).
do $sabotage$
declare
  src text;
  cut text := $r$c.service_snapshot IS NOT NULL$r$;
  repl text := $r$false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.money_service_row'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.money_service_row has changed';
  end if;
  execute 'create or replace view finance.money_service_row with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
