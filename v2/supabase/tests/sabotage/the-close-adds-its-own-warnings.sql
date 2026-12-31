-- Sabotage: the-close-adds-its-own-warnings
-- Breaks: sql:FCL-11
-- Expect: the close adds no warning to an imported row
-- A kept row says Waiting for issuing because its cost is not in yet (V855).
do $sabotage$
declare
  src text;
  cut text := $r$COALESCE(t.provisional, false) AS provisional,
    true AS fully_paid$r$;
  repl text := $r$k.cost_sar IS NULL AS provisional,
    true AS fully_paid$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_unit'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_unit has changed';
  end if;
  execute 'create or replace view finance.import_unit with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
