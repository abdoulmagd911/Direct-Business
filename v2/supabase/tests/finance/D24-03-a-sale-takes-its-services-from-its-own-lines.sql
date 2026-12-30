-- D24-03 — each sale sits under the services of its own lines, though one invoice bills several (V549, D24). A product
-- written in the singular is the plural of the list; lines that no service is set for say No service, never Not split; a
-- sale whose only lines are its billing invoice's, all of them with no service, says No service too. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-sale-takes-its-service-from-its-billing-invoice.sql,
-- a-product-in-the-singular-has-no-service.sql, lines-with-no-service-read-as-not-split.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(sig text, rows jsonb) returns jsonb language sql as $$
  select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, sig, 'made-up.csv') ->> 'id')::uuid, rows) $$;
create function pg_temp.inv(n int, ref text, d text, amount numeric, items jsonb) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', d, 'amount', amount, 'wallet_topup', 0,
    'status_text', 'Fully Paid', 'fully_paid', true, 'items', items) $$;
create function pg_temp.svc(a date, b date) returns jsonb language sql as $$
  select jsonb_object_agg(coalesce(r ->> 'service_key', r ->> 'part'), (r ->> 'revenue')::numeric::int)
  from jsonb_array_elements(api.finance_income_by_service(a, b) -> 'rows') r $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(int, text, text, numeric, jsonb), pg_temp.svc(date, date) to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);

select pg_temp.imp('invoice_export', jsonb_build_array(
  pg_temp.inv(2, '9900000001', '2026-07-05', 1000, '[{"product": "Direct Flights", "name": "Made up flight", "total": 700}, {"product": "Direct Visa", "name": "Made up visa", "total": 300}]'),
  pg_temp.inv(3, '9900000002', '2026-07-06', 200, '[{"product": "Made Up Course", "name": "Made up course", "total": 200}]'),
  pg_temp.inv(4, '9900000003', '2026-07-31', 1200, '[{"product": "Direct Flights", "name": "Made up flight", "total": 700},
    {"product": "Direct Visa", "name": "Made up visa", "total": 300}, {"product": "Made Up Course", "name": "Made up course", "total": 200}]')));
select pg_temp.imp('corporate_transaction_list', '[
  {"row_no": 2, "kind": "transaction", "transaction_ref": "9900000001", "invoice_ref": "9900000003", "record_date": "2026-07-05", "amount": 1000, "product": "Direct Flights"},
  {"row_no": 3, "kind": "transaction", "transaction_ref": "9900000002", "invoice_ref": "9900000003", "record_date": "2026-07-06", "amount": 200}]');
select test.eq(pg_temp.svc('2026-07-01', '2026-07-31'), '{"flights": 700, "visas": 300, "no_service": 200}'::jsonb,
  'each sale sits under its own lines, whole');

select pg_temp.imp('corporate_transaction_list', '[
  {"row_no": 2, "kind": "transaction", "transaction_ref": "9900000011", "invoice_ref": "9900000013", "record_date": "2026-06-05", "amount": 20},
  {"row_no": 3, "kind": "transaction", "transaction_ref": "9900000012", "invoice_ref": "9900000013", "record_date": "2026-06-05", "amount": 10}]');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000013', '2026-06-30', 30,
  '[{"product": "Made Up Course", "name": "Made up course", "total": 20}, {"product": "Made Up Course", "name": "Made up course two", "total": 10}]')));
select test.eq(pg_temp.svc('2026-06-01', '2026-06-30'), '{"no_service": 30}'::jsonb, 'lines with no service say No service');
