-- Sabotage: a-linked-unpaid-invoice-earns
-- Breaks: sql:ACH-18
-- Expect: an unpaid one nothing
-- A linked invoice earns its amount before it is paid.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.linked_units(uuid[])'::regprocedure);
begin
  if pg_catalog.strpos(src, $f$from doc d join cu u on u.source = 'recorded' and u.id = d.invoice_id$f$) = 0 then
    raise exception 'sabotage out of date: the counting moved';
  end if;
  execute pg_catalog.replace(src, $f$from doc d join cu u on u.source = 'recorded' and u.id = d.invoice_id$f$, $f$from doc d join (select 'recorded'::text as source, m.invoice_id as id, m.invoice_id::text || ':' || m.unit_kind as unit,
                         m.revenue, m.provisional from finance.money_row m) u on u.id = d.invoice_id$f$);
end
$$;
