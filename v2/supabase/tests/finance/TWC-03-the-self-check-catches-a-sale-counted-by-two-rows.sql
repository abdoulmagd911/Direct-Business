-- TWC-03 — a month where a sale counts by two rows never reads "Agrees" (V549). A transaction typed by hand beside its own
-- row of the invoice export is named, with the riyals too much. Before the transaction list is in, an invoice that repeats
-- others line by line and adds up to exactly them is named as one to look at; one that does not add up, or whose lines are
-- its own, is not. Once the list links them, nothing is left to say. Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-self-check-does-not-see-a-sale-and-its-invoice-row.sql,
-- the-self-check-does-not-see-a-billing-invoice-that-repeats-its-sales.sql,
-- the-self-check-points-at-any-invoice.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(sig text, rows jsonb) returns jsonb language sql as $$
  select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, sig, 'made-up.csv') ->> 'id')::uuid, rows) $$;
create function pg_temp.inv(n int, ref text, tax text, d text, items jsonb) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'tax_no', tax, 'record_date', d, 'wallet_topup', 0,
    'amount', (select sum((i ->> 'total')::numeric) from jsonb_array_elements(items) i), 'status_text', 'Fully Paid', 'fully_paid', true,
    'items', items) $$;
create function pg_temp.line(name text, total numeric) returns jsonb language sql as $$
  select jsonb_build_object('product', 'Direct Flights', 'name', name, 'total', total) $$;
create function pg_temp.gaps(f date, t date) returns jsonb language sql as $$
  select jsonb_build_object('agrees', a -> 'agrees', 'gaps', (select coalesce(jsonb_agg(jsonb_build_array(g ->> 'kind', g ->> 'number',
    (g ->> 'difference')::numeric::int, g -> 'failing') order by g ->> 'number'), '[]') from jsonb_array_elements(a -> 'gaps') g))
  from (select api.finance_reconciliation(f, t) as a) x $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(int, text, text, text, jsonb), pg_temp.line(text, numeric),
  pg_temp.gaps(date, date) to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.a')::uuid, 'payments_client_id', '990571', 'made up', 'postpaid');

-- typed by hand as a transaction, and imported as its own row of the invoice export
select api.finance_import('invoices', '[{"ref": "9900000001", "client_id": "990571", "status": "Fully Paid", "created_on": "2026-06-05",
  "total_sar": 500, "consolidation_status": "Consolidation complete"}]'::jsonb, now());
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000001', null, '2026-06-05', jsonb_build_array(pg_temp.line('Made up flight', 500)))));
select test.eq(pg_temp.gaps('2026-06-01', '2026-06-30'), '{"agrees": false, "gaps": [["counted_twice", "9900000001", 500, true]]}'::jsonb,
  'the same sale through two doors is named, with the riyals too much');

-- three sales and the billing invoice of two of them, with no transaction list
select pg_temp.imp('invoice_export', jsonb_build_array(
  pg_temp.inv(2, '9900000011', null, '2026-07-05', jsonb_build_array(pg_temp.line('Made up flight one', 600))),
  pg_temp.inv(3, '9900000012', null, '2026-07-08', jsonb_build_array(pg_temp.line('Made up flight two', 300), pg_temp.line('Made up fee', 100))),
  pg_temp.inv(4, '9900000013', null, '2026-07-09', jsonb_build_array(pg_temp.line('Made up flight three', 1000))),
  pg_temp.inv(5, '9900000014', 'DPIN-T-0014', '2026-07-31', jsonb_build_array(pg_temp.line('Made up flight one', 600),
    pg_temp.line('Made up flight two', 300), pg_temp.line('Made up fee', 100)))));
select test.eq(pg_temp.gaps('2026-07-01', '2026-07-31'), '{"agrees": false, "gaps": [["maybe_twice", "9900000014", 1000, false]]}'::jsonb,
  'an invoice that repeats others and adds up to them is one to look at; one of the same amount alone is not');
select pg_temp.imp('corporate_transaction_list', '[
  {"row_no": 2, "kind": "transaction", "transaction_ref": "9900000011", "invoice_ref": "9900000014", "record_date": "2026-07-05", "amount": 600},
  {"row_no": 3, "kind": "transaction", "transaction_ref": "9900000012", "invoice_ref": "9900000014", "record_date": "2026-07-08", "amount": 400}]');
select test.eq(pg_temp.gaps('2026-07-01', '2026-07-31'), '{"agrees": true, "gaps": []}'::jsonb, 'once the list links them, nothing is left to say');
select test.eq(trunc((api.finance_period('2026-07-01', '2026-07-31') ->> 'revenue')::numeric), 2000::numeric, 'and the three sales count once');

-- the same amount and no lines at all: only the one with a tax number can be the billing invoice
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000021', null, '2026-02-05', '[{"total": 70}]') - 'items',
  pg_temp.inv(3, '9900000022', 'DPIN-T-0022', '2026-02-20', '[{"total": 70}]') - 'items',
  pg_temp.inv(4, '9900000023', null, '2025-09-05', '[{"total": 80}]') - 'items', pg_temp.inv(5, '9900000024', null, '2025-09-06', '[{"total": 80}]') - 'items'));
select test.eq(pg_temp.gaps('2026-02-01', '2026-02-28') -> 'gaps', '[["maybe_twice", "9900000022", 70, false]]'::jsonb, 'an equal amount with a tax number is one to look at');
select test.eq(pg_temp.gaps('2025-09-01', '2025-09-30') -> 'agrees', 'true'::jsonb, 'two sales of one amount, neither with a tax number, are two sales');
