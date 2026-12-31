-- TWC-04 — a sale typed here under the number of a billing invoice counts beside the imported sales it bills, and the
-- self-check says so (V810): for certain once the list links them, as one to look at while only the file's mark does. The
-- riyals too much are one copy's, however many sales the invoice bills. Checks only says it: no figure moves, no copy is
-- dropped. One typed as another kind than the imported sale stays named too (V544). Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-sale-typed-under-a-listed-billing-number-is-not-said.sql,
-- a-sale-typed-under-a-marked-billing-number-is-not-said.sql, the-sales-of-one-invoice-are-copies-of-it.sql,
-- the-list-takes-the-warning-off-a-closed-month.sql, a-billing-invoice-held-back-is-forgotten.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(sig text, rows jsonb) returns jsonb language sql as $$
  select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, sig, 'made-up.csv') ->> 'id')::uuid, rows) $$;
create function pg_temp.inv(n int, ref text, d text, amount numeric, more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', d, 'amount', amount, 'wallet_topup', 0,
    'status_text', 'Fully Paid', 'fully_paid', true, 'status_at', d || 'T10:00:00+03:00', 'billing', false) || more $$;
create function pg_temp.typed(ref text, kind text, d text, amount numeric) returns uuid language sql as $$
  select (api.finance_row_add('invoice', jsonb_build_object('ref', ref, 'kind', kind, 'status', 'Fully Paid', 'created_on', d,
    'total_sar', amount), 'made up') ->> 'id')::uuid $$;
create function pg_temp.sees(m text) returns text language sql as $$
  select concat_ws(' ', api.finance_period(d, e) ->> 'units', trunc((api.finance_period(d, e) ->> 'revenue')::numeric),
    (select string_agg(concat_ws(' ', g ->> 'kind', g ->> 'number', trunc((g ->> 'difference')::numeric)), ', ' order by g ->> 'number')
     from jsonb_array_elements(api.finance_reconciliation(d, e) -> 'gaps') g))
  from (select (m || '-01')::date as d, ((m || '-01')::date + interval '1 month - 1 day')::date as e) x $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(int, text, text, numeric, jsonb), pg_temp.typed(text, text, text, numeric),
  pg_temp.sees(text) to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);

-- two sales and the billing invoice the file marks
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000011', '2026-07-05', 600, '{"items": [{"product": "Made up", "name": "a", "total": 600}]}'),
  pg_temp.inv(3, '9900000012', '2026-07-06', 400, '{"items": [{"product": "Made up", "name": "b", "total": 400}]}'),
  pg_temp.inv(4, '9900000013', '2026-07-20', 1000, '{"billing": true, "tax_no": "DPIN-T-0013", "items": [{"product": "Made up", "name": "a", "total": 600}, {"product": "Made up", "name": "b", "total": 400}]}')));
select test.eq(pg_temp.sees('2026-07'), '2 1000', 'two sales and nothing to check');
select set_config('t.x', pg_temp.typed('9900000013', 'standalone', '2026-07-21', 1000)::text, true);
select test.eq(pg_temp.sees('2026-07'), '3 2000 maybe_twice 9900000013 1000', 'typed under the marked number it is one to look at, and still counts');
select pg_temp.imp('corporate_transaction_list', '[{"row_no": 2, "kind": "transaction", "transaction_ref": "9900000011", "invoice_ref": "9900000013", "record_date": "2026-07-05", "amount": 600},
  {"row_no": 3, "kind": "transaction", "transaction_ref": "9900000012", "invoice_ref": "9900000013", "record_date": "2026-07-06", "amount": 400}]');
select test.eq(pg_temp.sees('2026-07'), '3 2000 counted_twice 9900000013 1000', 'the list makes it certain, and two sales of one invoice are one copy');

-- the same typed as a transaction
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000021', '2026-06-05', 70), pg_temp.inv(3, '9900000022', '2026-06-20', 70)));
select pg_temp.imp('corporate_transaction_list', '[{"row_no": 2, "kind": "transaction", "transaction_ref": "9900000021", "invoice_ref": "9900000022", "record_date": "2026-06-05", "amount": 70}]');
select test.eq(pg_temp.sees('2026-06'), '1 70', 'a sale the list links to its invoice');
select pg_temp.typed('9900000022', 'transaction', '2026-06-21', 70);
select test.eq(pg_temp.sees('2026-06'), '2 140 counted_twice 9900000022 70', 'typed as a transaction under the invoice number it is named');

-- a marked one whose sales are not here is not doubled by typing it
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000031', '2026-05-20', 90, '{"billing": true, "tax_no": "DPIN-T-0031"}')));
select pg_temp.typed('9900000031', 'standalone', '2026-05-21', 90);
select test.eq(pg_temp.sees('2026-05'), '1 90', 'with no imported sale beside it nothing counts twice');

-- typed as another kind than the imported sale, with no client
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000041', '2026-04-20', 50)));
select pg_temp.typed('9900000041', 'transaction', '2026-04-20', 50);
select test.eq(pg_temp.sees('2026-04'), '2 100 counted_twice 9900000041 50', 'a sale typed as another kind is named');

-- a month closed before the list came: its sales carry no link, and the number is still named when the list says it
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000051', '2026-03-05', 80),
  pg_temp.inv(3, '9900000052', '2026-03-20', 80, '{"billing": true, "tax_no": "DPIN-T-0052"}')));
select api.finance_month_close('2026-03-01', 'made up');
select pg_temp.typed('9900000052', 'standalone', '2026-08-02', 80);
select test.eq(pg_temp.sees('2026-08'), '1 80 maybe_twice 9900000052 80', 'typed after the close under the marked number');
select pg_temp.imp('corporate_transaction_list', '[{"row_no": 2, "kind": "transaction", "transaction_ref": "9900000051", "invoice_ref": "9900000052", "record_date": "2026-03-05", "amount": 80}]');
select test.eq(pg_temp.sees('2026-08'), '1 80 counted_twice 9900000052 80', 'the list makes it certain for a closed month too');
select test.eq(pg_temp.sees('2026-03'), '1 80 counted_twice 9900000052 80', 'and it is named in the closed month');

-- the sales recorded here in place of the imported ones, one of them after the billing number by day
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000061', '2026-02-05', 60), pg_temp.inv(3, '9900000062', '2026-02-06', 40),
  pg_temp.inv(4, '9900000063', '2026-02-20', 100)));
select pg_temp.imp('corporate_transaction_list', '[{"row_no": 2, "kind": "transaction", "transaction_ref": "9900000061", "invoice_ref": "9900000063", "record_date": "2026-02-05", "amount": 60},
  {"row_no": 3, "kind": "transaction", "transaction_ref": "9900000062", "invoice_ref": "9900000063", "record_date": "2026-02-06", "amount": 40}]');
select api.identifier_add(current_setting('t.a')::uuid, 'payments_client_id', '990571', 'made up', 'postpaid');
select api.finance_row_add('invoice', '{"ref": "9900000061", "kind": "transaction", "status": "Fully Paid", "client_id": "990571", "created_on": "2026-02-05", "total_sar": 60}', 'made up');
select test.eq(pg_temp.sees('2026-02'), '2 100', 'a sale recorded here stands for the imported one');
select pg_temp.typed('9900000063', 'standalone', '2026-02-01', 100);
select test.eq(pg_temp.sees('2026-02'), '3 200 counted_twice 9900000063 100', 'the sales are one copy, recorded here or imported');

-- the billing number recorded here first, with no client: the import holds the row back and Checks remembers it
select pg_temp.typed('9900000073', 'standalone', '2026-01-21', 90);
select test.eq(pg_temp.sees('2026-01'), '1 90', 'nothing says yet that it is a billing invoice');
select set_config('t.b', api.import_batch_start(current_setting('t.a')::uuid, 'invoice_export', 'made-up.csv') ->> 'id', true);
select api.import_apply(current_setting('t.b')::uuid, jsonb_build_array(pg_temp.inv(2, '9900000071', '2026-01-05', 90),
  pg_temp.inv(3, '9900000073', '2026-01-20', 90, '{"billing": true, "tax_no": "DPIN-T-0073"}')));
select test.eq(pg_temp.sees('2026-01'), '2 180 maybe_twice 9900000073 90', 'a billing invoice held back is one to look at');
select set_config('t.b', api.import_batch_start(current_setting('t.a')::uuid, 'invoice_export', 'made-up.csv') ->> 'id', true);
select pg_temp.typed('9900000074', 'standalone', '2026-09-21', 30);
select api.import_apply(current_setting('t.b')::uuid, '[]', '[{"row_no": 2, "reason": "made up", "billing_number": "9900000074"}]');
select test.eq(pg_temp.sees('2026-09'), '1 30 maybe_twice 9900000074 30', 'also when the page held it before Confirm');
