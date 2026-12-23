-- FCL-10 — a sale a closed month kept by one of its rows never counts again when the others arrive (V540, V549). July is
-- closed with the invoice file only; then its transaction list, its expense, and the same invoice file again come in, the
-- list dated in August. July keeps what it was closed with, August gains nothing, and July lists what changed: the second
-- row of the sale is too much, and the cost came late. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-kept-sale-counts-again-as-its-transaction.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(sig text, rows jsonb) returns jsonb language sql as $$
  select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, sig, 'made-up.csv') ->> 'id')::uuid, rows) $$;
create function pg_temp.inv(n int, ref text, amount numeric) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', '2026-07-05', 'amount', amount,
    'wallet_topup', 0, 'status_text', 'Fully Paid', 'fully_paid', true) $$;
create function pg_temp.sees() returns text language sql as $$
  select string_agg(concat_ws(' ', x.n, trunc((api.finance_period(x.f, x.t) ->> 'revenue')::numeric),
           trunc((api.finance_unified_ledger(x.f, x.t) -> 'totals' ->> 'revenue')::numeric)), ' | ' order by x.n desc)
  from (values ('July', date '2026-07-01', date '2026-07-31'), ('August', '2026-08-01', '2026-08-31')) x(n, f, t) $$;
create function pg_temp.late() returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_array(l ->> 'ref', l ->> 'change', (l ->> 'revenue_change')::numeric::int, (l ->> 'cost_change')::numeric::int)
                            order by l ->> 'ref', l ->> 'change'), '[]')
  from jsonb_array_elements(api.finance_closed_months()) m, jsonb_array_elements(m -> 'late_changes') l $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(int, text, numeric), pg_temp.sees(), pg_temp.late() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST Kept Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
-- one sale not billed yet, and one with its billing invoice
select set_config('t.file', jsonb_build_array(pg_temp.inv(2, '9900000001', 100), pg_temp.inv(3, '9900000002', 1000),
  pg_temp.inv(4, '9900000003', 1000))::text, true);
select pg_temp.imp('invoice_export', current_setting('t.file')::jsonb);
select api.finance_month_close('2026-07-01', 'made up');
select test.eq(pg_temp.sees(), 'July 2100 2100 | August 0 0', 'July keeps the three invoices it was closed with');

select pg_temp.imp('corporate_transaction_list', '[
  {"row_no": 2, "kind": "transaction", "transaction_ref": "9900000001", "invoice_ref": null, "record_date": "2026-08-01", "amount": 100},
  {"row_no": 3, "kind": "transaction", "transaction_ref": "9900000002", "invoice_ref": "9900000003", "record_date": "2026-08-01", "amount": 1000}]');
select test.eq(pg_temp.sees(), 'July 2100 2100 | August 0 0', 'the transactions count in neither month a second time');
select test.eq((select sum((x ->> 2)::int)::int from jsonb_array_elements(pg_temp.late()) x), -1000, 'July lists the 1000 that was counted twice');
select pg_temp.imp('transaction_expense_export', '[{"row_no": 2, "kind": "expense", "transaction_ref": "9900000001", "record_date": "2026-08-02", "cost": 60}]');
select pg_temp.imp('invoice_export', current_setting('t.file')::jsonb);
select test.eq(pg_temp.sees(), 'July 2100 2100 | August 0 0', 'nor when its cost arrives and the invoice file is read again');
select test.eq((select jsonb_agg(x) from jsonb_array_elements(pg_temp.late()) x where x ->> 0 = '9900000001'), '[["9900000001", "cost_changed", 0, 60]]'::jsonb,
  'July lists the cost that came late');
select api.finance_month_close('2026-08-01', 'made up');
select test.eq(pg_temp.sees(), 'July 2100 2100 | August 0 0', 'and August closes without them');
