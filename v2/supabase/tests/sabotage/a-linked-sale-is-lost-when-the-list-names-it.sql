-- Sabotage: a-linked-sale-is-lost-when-the-list-names-it
-- Breaks: sql:ACH-19
-- Expect: the sale still earns, once
-- An invoice row linked before the transaction list came no longer finds the sale it repeats.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.linked_units(uuid[])'::regprocedure);
begin
  if pg_catalog.strpos(src, $f$or u.transaction_ref = w.invoice_ref$f$) = 0 then
    raise exception 'sabotage out of date: the counting moved';
  end if;
  execute pg_catalog.replace(src, $f$or u.transaction_ref = w.invoice_ref$f$, $f$or false$f$);
end
$$;
