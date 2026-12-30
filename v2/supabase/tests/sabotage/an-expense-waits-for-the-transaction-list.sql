-- Sabotage: an-expense-waits-for-the-transaction-list
-- Breaks: sql:IMP-21
-- Expect: a sale not billed yet has its cost
-- An expense is no cost until the transaction list is in (V549).
do $sabotage$
declare
  src text;
  cut text := $r$x.kind = 'expense'::text AND$r$;
  repl text := $r$x.kind = 'expense'::text AND false AND$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_unit_live'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_unit_live has changed';
  end if;
  execute 'create or replace view finance.import_unit_live with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
