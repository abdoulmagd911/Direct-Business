-- Sabotage: a-close-says-missing-over-an-expense
-- Breaks: sql:FCL-11
-- Expect: the close adds no warning to an imported row
-- A kept sale with an expense but no transaction list says Missing transaction again (V855).
do $sabotage$
declare
  src text;
  cut text := $r$COALESCE(t.missing_transaction, false) AS$r$;
  repl text := $r$(r.missing_transaction OR COALESCE(t.missing_transaction, false)) AS$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_unit'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_unit has changed';
  end if;
  execute 'create or replace view finance.import_unit with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
