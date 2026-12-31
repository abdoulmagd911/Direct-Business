-- LED-02 — Received holds every paid sale, also one that waits for its invoice (V854), and the Overview's checks name a
-- number that counts more than once (V856). Every value is made up.
-- Sabotages: supabase/tests/sabotage/received-leaves-out-a-sale-with-no-invoice.sql,
-- a-paid-sale-with-no-invoice-shows-its-number-as-one.sql, the-strip-misses-a-number-counted-twice.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(sig text, rows jsonb) returns jsonb language sql as $$
  select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, sig, 'made-up.csv') ->> 'id')::uuid, rows) $$;
create function pg_temp.inv(n int, ref text, amount numeric) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', '2026-07-05', 'amount', amount,
    'wallet_topup', 0, 'status_text', 'Fully Paid', 'fully_paid', true) $$;
create function pg_temp.says() returns text language sql as $$
  select concat_ws(' ', l -> 'totals' ->> 'revenue', l -> 'totals' ->> 'received', l -> 'totals' ->> 'remaining',
    (select sum((b ->> 'received')::numeric) from jsonb_array_elements(l -> 'by_company') b),
    (select sum((v ->> 'received_sar')::numeric) from jsonb_array_elements(l -> 'invoices') v))
  from api.finance_unified_ledger('2026-07-01', '2026-07-31') l $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(int, text, numeric), pg_temp.says() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST Received Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000001', 750.5), pg_temp.inv(3, '9900000002', 100),
  pg_temp.inv(4, '9900000003', 60)));
select test.eq(pg_temp.says(), '910.50 910.50 0 910.50 910.50', 'three paid sales, all received');
-- the list: one still needs its invoice, two are billed together
select pg_temp.imp('corporate_transaction_list', '[
  {"row_no": 2, "kind": "transaction", "transaction_ref": "9900000001", "invoice_ref": null, "record_date": "2026-07-05", "amount": 750.5, "provisional": true},
  {"row_no": 3, "kind": "transaction", "transaction_ref": "9900000002", "invoice_ref": "9900000009", "record_date": "2026-07-05", "amount": 100},
  {"row_no": 4, "kind": "transaction", "transaction_ref": "9900000003", "invoice_ref": "9900000009", "record_date": "2026-07-05", "amount": 60}]');
select test.eq(pg_temp.says(), '910.50 910.50 0 910.50 910.50', 'a paid sale that waits for its invoice is received all the same');
select test.eq((select jsonb_agg(jsonb_build_array(v ->> 'invoice_number', (v ->> 'received_sar')::numeric::int, v -> 'transactions') order by v ->> 'invoice_number' nulls last)
                from jsonb_array_elements(api.finance_unified_ledger('2026-07-01', '2026-07-31') -> 'invoices') v),
  '[["9900000009", 160, ["9900000002", "9900000003"]], [null, 751, ["9900000001"]]]'::jsonb,
  'the two billed sales stay one invoice, and the third shows no invoice number');

-- the Overview's strip and Checks speak of the same number
select test.eq((select count(*)::int from jsonb_array_elements(api.finance_health('2026-07-01', '2026-07-31')) h where h ->> 'key' = 'counted_twice'), 0,
  'nothing counts twice yet');
select api.finance_row_add('invoice', '{"ref": "9900000002", "kind": "transaction", "status": "Fully Paid", "created_on": "2026-07-08", "total_sar": 100}', 'made up');
select test.eq((select (h ->> 'count')::int from jsonb_array_elements(api.finance_health('2026-07-01', '2026-07-31')) h where h ->> 'key' = 'counted_twice'),
  (select count(*)::int from jsonb_array_elements(api.finance_reconciliation('2026-07-01', '2026-07-31') -> 'gaps') g where g ->> 'kind' = 'counted_twice'),
  'the strip counts the numbers Checks names');
select test.ok((select (h ->> 'count')::int = 1 and (h ->> 'amount_sar')::numeric = 100
                from jsonb_array_elements(api.finance_health('2026-07-01', '2026-07-31')) h where h ->> 'key' = 'counted_twice'), 'one number, a hundred riyals too much');
select test.ok(not exists (select 1 from jsonb_array_elements(api.finance_health('2026-01-01', '2026-01-31')) h where h ->> 'key' = 'counted_twice'),
  'in the days it counts in only');
