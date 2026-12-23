-- Sabotage: an-unpaid-invoice-cancelled-later-is-still-owed
-- Breaks: sql:OWE-01
-- Expect: and a cancelled one is owed no more
-- A cancelled invoice is still owed (V597).
do $sabotage$
declare
  src text;
  cut text := $r$AND NOT r_1.dead$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_owed'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_owed has changed';
  end if;
  execute 'create or replace view finance.import_owed with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
