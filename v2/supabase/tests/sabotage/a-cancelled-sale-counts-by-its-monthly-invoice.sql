-- Sabotage: a-cancelled-sale-counts-by-its-monthly-invoice
-- Breaks: sql:HLD-07
-- Expect: a cancelled sale counts nothing
-- A cancelled sale recorded here counts because its monthly invoice is paid (V896).
do $sabotage$
declare
  src text;
  cut text := $r$ AND NOT ((COALESCE(u.pay_state, ''::text) = ANY (ARRAY['cancelled'::text, 'void'::text])) OR (COALESCE(norm.fold(inv.status_raw), ''::text) = ANY (ARRAY['cancelled'::text, 'canceled'::text, 'void'::text, 'voided'::text])))$r$;
  repl text := $r$$r$;
begin
  select 'create or replace view finance.money_row_live with (security_invoker = true) as ' || pg_catalog.pg_get_viewdef('finance.money_row_live'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.money_row_live has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
