-- Sabotage: a-transaction-after-its-invoice-is-left-unpaid
-- Breaks: sql:IMP-15
-- Expect: a transaction that arrives after its invoice takes its status
-- A transaction that arrives after its invoice stays unpaid, so the order of the files decides the revenue (V541, D21).
do $sabotage$
declare
  src text;
  cut text := $r$coalesce(sibling.fully_paid, false)$r$;
  repl text := $r$false$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_apply_core(uuid, jsonb, jsonb, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_apply_core(uuid, jsonb, jsonb, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
