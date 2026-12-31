-- LED-04 — an invoice typed here and paid after its month was closed is listed under that month with all of it received and
-- nothing left, whatever receipts are typed (V888), as an imported one is, and so are the sales of a monthly invoice paid
-- then; one still unpaid reads its receipts; and the closed month's own figures do not move. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-typed-invoice-paid-after-the-close-is-still-owed.sql,
-- a-sale-paid-with-its-monthly-invoice-after-the-close-is-still-owed.sql, an-unpaid-invoice-of-a-closed-month-reads-as-paid.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.waits() returns jsonb language sql as $$
  select jsonb_object_agg(r ->> 'number', concat_ws(' ', coalesce(((r ->> 'received')::numeric::int)::text, '-'), (r ->> 'remaining')::numeric::int, r ->> 'late_paid'))
  from jsonb_array_elements(api.finance_unified_ledger('2026-09-01', '2026-09-30') -> 'not_yet_counted') r $$;
create function pg_temp.month() returns text language sql as $$
  select concat_ws(' ', l ->> 'units', (l ->> 'revenue')::numeric::int, (l ->> 'received')::numeric::int, (l ->> 'remaining')::numeric::int)
  from (select api.finance_unified_ledger('2026-09-01', '2026-09-30') -> 'totals' as l) x $$;
create function pg_temp.pay(k text) returns void language sql as $$
  select api.finance_row_edit('invoice', current_setting('t.' || k)::uuid, '{"status": "Fully Paid"}',
    (api.finance_invoice_card(current_setting('t.' || k)::uuid) ->> 'version')::int, 'made up: paid') $$;
-- a monthly invoice with its two sales, from a file that says what is paid
create function pg_temp.file(st text, h int) returns void language sql as $$
  select api.finance_import('invoices', (select jsonb_agg(jsonb_build_object('ref', ref, 'created_on', '2026-09-06', 'total_sar', total,
      'client_id', '990595', 'is_consolidated', ref = 'TEST-BL') || case when ref = 'TEST-BL' then jsonb_build_object('status', st)
      else '{"status": "Published", "consolidated_ref": "TEST-BL"}' end)
    from (values ('TEST-BL', 200), ('TEST-S1', 120), ('TEST-S2', 80)) x(ref, total)), now() - make_interval(hours => h)) $$;
grant execute on function pg_temp.waits(), pg_temp.month(), pg_temp.pay(text), pg_temp.file(text, int) to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create('{"trade_name_en": "TEST Late Payer Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.p')::uuid, 'payments_client_id', '990595', 'made up', 'postpaid');
select set_config('t.' || k, api.finance_row_add('invoice', jsonb_build_object('ref', ref, 'kind', 'standalone', 'status', st,
  'created_on', '2026-09-05', 'total_sar', total, 'client_id', '990595'), 'made up') ->> 'id', true)
from (values ('c', 'TEST-C', 700, 'Fully Paid'), ('i1', 'TEST-1', 500, 'Published'), ('i2', 'TEST-2', 90, 'Published'),
             ('i3', 'TEST-3', 60, 'Published')) x(k, ref, total, st);
select api.finance_row_add('receipt', jsonb_build_object('invoice_id', current_setting('t.' || k), 'method', 'Bank', 'amount_sar', a,
  'paid_on', '2026-09-20', 'ref_at_method', 'MADE-UP-' || k), 'made up')
from (values ('i2', 40), ('i3', 25)) x(k, a);
select pg_temp.file('Published', 3);
select api.finance_month_close('2026-09-01', 'made up');
select test.eq(pg_temp.waits(), '{"TEST-1": "0 500 false", "TEST-2": "40 50 false", "TEST-3": "25 35 false", "TEST-S1": "0 120 false", "TEST-S2": "0 80 false"}'::jsonb, 'unpaid at the close: each reads its receipts');
select set_config('t.month', pg_temp.month(), true);
select test.eq(pg_temp.month(), '1 700 700 0', 'the month holds the paid one');

select pg_temp.pay('i1'), pg_temp.pay('i2');
select test.eq(pg_temp.waits() - '{TEST-3,TEST-S1,TEST-S2}'::text[], '{"TEST-1": "500 0 true", "TEST-2": "90 0 true"}'::jsonb, 'paid after the close: nothing is left, with or without a receipt');
select test.eq(pg_temp.waits() ->> 'TEST-S1', '0 120 false', 'a sale whose monthly invoice is not paid yet still waits');
select pg_temp.file('Fully Paid', 1);
select test.eq(pg_temp.waits() - '{TEST-1,TEST-2,TEST-3}'::text[], '{"TEST-S1": "120 0 true", "TEST-S2": "80 0 true"}'::jsonb, 'paid with its monthly invoice after the close: nothing is left');
select test.eq(pg_temp.waits() ->> 'TEST-3', '25 35 false', 'a part paid one reads its receipts');
select test.eq(pg_temp.month(), current_setting('t.month'), 'the closed month does not move');
select test.eq((select jsonb_object_agg(l ->> 'ref', (l ->> 'revenue_change')::numeric::int)
                from jsonb_array_elements(api.finance_closed_months()) m, jsonb_array_elements(m -> 'late_changes') l where l ->> 'change' = 'late_paid'),
  '{"TEST-1": 500, "TEST-2": 90, "TEST-S1": 120, "TEST-S2": 80}'::jsonb, 'and says what was paid late');
select test.eq((api.finance_ageing(current_setting('t.p')::uuid, true) ->> 'outstanding')::numeric::int, 35, 'Owed says the same: only the unpaid one is left');
