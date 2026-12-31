-- Sabotage: the-check-for-a-second-copy-compares-all-with-all
-- Breaks: sql:TWC-05
-- Expect: canceling statement due to statement timeout
-- One join with an OR instead of two joins: every sale is compared with every other one again (V830).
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
  src := pg_catalog.replace(pg_catalog.replace(src, other, 'false'), half, half || ' OR ' || other);
  execute 'create or replace view finance.counts_twice with (security_invoker = true) as ' || src;
end
$sabotage$;
