-- Sabotage: the-self-check-does-not-see-a-sale-and-its-invoice-row
-- Breaks: sql:TWC-03
-- Expect: the same sale through two doors is named
-- A sale beside its own invoice row reads as agreement (V549).
do $sabotage$
declare
  src text;
  cut text := $r$a_1.txn IS NULL AND b_1.txn = a_1.inv OR b_1.txn IS NULL AND b_1.inv = a_1.txn$r$;
  repl text := $r$false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.counts_twice'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.counts_twice has changed';
  end if;
  execute 'create or replace view finance.counts_twice with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
