-- Sabotage: the-self-check-does-not-see-a-sale-and-its-invoice-row
-- Breaks: sql:TWC-03
-- Expect: the same sale through two doors is named
-- A sale beside its own invoice row reads as agreement (V549).
do $sabotage$
declare
  src text;
  half text := $r$a_1.txn IS NULL AND b_1.txn = a_1.inv$r$;
  other text := $r$b_1.txn IS NULL AND b_1.inv = a_1.txn$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.counts_twice'::regclass, true) into src;
  if pg_catalog.strpos(src, half) = 0 or pg_catalog.strpos(src, other) = 0 then
    raise exception 'the sabotage does not apply: finance.counts_twice has changed';
  end if;
  execute 'create or replace view finance.counts_twice with (security_invoker = true) as '
    || pg_catalog.replace(pg_catalog.replace(src, half, 'false'), other, 'false');
end
$sabotage$;
