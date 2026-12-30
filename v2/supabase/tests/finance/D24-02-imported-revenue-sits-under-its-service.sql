-- D24-02 — imported revenue sits under its service (V547, D24): each line by its product, or by the item map on its name;
-- a wallet line is no income; a transaction with no invoice lines is whole under the product the list gives it, and so is
-- each transaction of one invoice over several; with neither it stays "Not split by line". The rows add up to the revenue
-- tile. Every value is made up.
-- Sabotages: supabase/tests/sabotage/an-imported-line-has-no-service.sql,
-- one-invoice-gives-its-lines-to-each-transaction.sql, an-imported-wallet-line-is-income.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(sig text, rows jsonb) returns jsonb language plpgsql as $$
begin
  return api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, sig, 'made-up.csv') ->> 'id')::uuid, rows);
end $$;
create function pg_temp.inv(n int, ref text, d text, amount numeric, wallet numeric, items jsonb) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', d, 'amount', amount, 'wallet_topup', wallet,
    'status_text', 'Fully Paid', 'fully_paid', true, 'items', items) $$;
create function pg_temp.txn(n int, txn text, inv text, d text, amount numeric, product text) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'transaction', 'transaction_ref', txn, 'invoice_ref', inv, 'record_date', d,
    'amount', amount, 'product', product) $$;
create function pg_temp.svc(a date, b date) returns jsonb language sql as $$
  select jsonb_object_agg(coalesce(r ->> 'service_key', r ->> 'part'), (r ->> 'revenue')::numeric::int)
  from jsonb_array_elements(api.finance_income_by_service(a, b) -> 'rows') r $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(int, text, text, numeric, numeric, jsonb),
  pg_temp.txn(int, text, text, text, numeric, text), pg_temp.svc(date, date) to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);

select pg_temp.imp('invoice_export', jsonb_build_array(
  pg_temp.inv(2, '9900000001', '2026-09-05', 1000, 0, '[{"product": "Direct Flights", "name": "Made up flight", "total": 700},
    {"product": "Direct Hotels", "name": "Made up night", "total": 200}, {"product": "Made Up Product", "name": "Made up item", "total": 100}]'),
  pg_temp.inv(3, '9900000002', '2026-08-05', 500, 80, '[{"product": "Direct Visas", "name": "Made up visa", "total": 420},
    {"product": "Direct Wallet", "name": "Wallet Balance", "total": 80}]')));
select test.eq(pg_temp.svc('2026-09-01', '2026-09-30'), '{"flights": 700, "hotels": 200, "no_service": 100}'::jsonb,
  'each line sits under its product’s service');
select test.eq(pg_temp.svc('2026-08-01', '2026-08-31'), '{"visas": 420}'::jsonb, 'a wallet line is no income');

select pg_temp.imp('corporate_transaction_list', jsonb_build_array(
  pg_temp.txn(2, 'TEST-T1', '9900000003', '2026-10-05', 600, 'Direct Flights'),
  pg_temp.txn(3, 'TEST-T2', '9900000003', '2026-10-05', 400, 'Direct Hotels'),
  pg_temp.txn(4, 'TEST-T3', '9900000004', '2026-07-05', 50, 'Direct Visas'),
  pg_temp.txn(5, 'TEST-T4', '9900000005', '2026-07-05', 30, null)));
select pg_temp.imp('invoice_export', jsonb_build_array(
  pg_temp.inv(2, '9900000003', '2026-10-05', 1000, 0, '[{"product": "Direct Flights", "name": "Made up flight", "total": 600},
    {"product": "Direct Hotels", "name": "Made up night", "total": 400}]'),
  pg_temp.inv(3, '9900000004', '2026-07-05', 50, 0, '[]'), pg_temp.inv(4, '9900000005', '2026-07-05', 30, 0, '[]')));
select test.eq(pg_temp.svc('2026-10-01', '2026-10-31'), '{"flights": 600, "hotels": 400}'::jsonb,
  'each transaction of one invoice sits whole under its own product');
select test.eq(pg_temp.svc('2026-07-01', '2026-07-31'), '{"visas": 50, "not_split": 30}'::jsonb, 'with no lines, the list’s product; with neither, not split');
select test.eq((api.finance_income_by_service('2026-01-01', '2026-12-31') ->> 'revenue')::numeric,
  (api.finance_period('2026-01-01', '2026-12-31') ->> 'revenue')::numeric, 'the rows add up to the revenue tile');
