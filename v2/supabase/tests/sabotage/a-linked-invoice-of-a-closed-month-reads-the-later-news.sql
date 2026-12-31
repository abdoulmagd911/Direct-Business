-- Sabotage: a-linked-invoice-of-a-closed-month-reads-the-later-news
-- Breaks: sql:ACH-18
-- Expect: earns what the month was closed with
-- The invoice recorded here after the month was closed no longer reads the imported one that month still counts.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.linked_units(uuid[])'::regprocedure);
begin
  if pg_catalog.strpos(src, $f$u.source = 'import' and u.partner_id = m.partner_id and$f$) = 0 then
    raise exception 'sabotage out of date: the counting moved';
  end if;
  execute pg_catalog.replace(src, $f$u.source = 'import' and u.partner_id = m.partner_id and$f$, $f$false and$f$);
end
$$;
