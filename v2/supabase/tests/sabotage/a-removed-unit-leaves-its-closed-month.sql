-- Sabotage: a-removed-unit-leaves-its-closed-month
-- Breaks: sql:FCL-07
-- Expect: the closed month did not move
-- An invoice removed or given another date after the close has no day, so the figures asked for by dates lose it (V540).
do $sabotage$
declare
  src text;
  cut text := $r$    s.created_on,
$r$;
  repl text := $r$    NULL::date AS created_on,
$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.money_row_calc'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.money_row_calc has changed';
  end if;
  execute 'create or replace view finance.money_row_calc with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
