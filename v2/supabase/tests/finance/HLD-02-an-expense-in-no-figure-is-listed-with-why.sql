-- HLD-02 — an approved expense that is in no figure is listed, with its amount and why (V549): its sale is in no file yet, or
-- its sale is not paid. Once the sale is in and paid it is a cost, and is listed no more. Every value is made up.
-- Sabotages: supabase/tests/sabotage/an-expense-left-out-is-not-said.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(sig text, rows jsonb) returns jsonb language sql as $$
  select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, sig, 'made-up.csv') ->> 'id')::uuid, rows) $$;
create function pg_temp.inv(ref text, status text, at text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', '2026-07-05', 'amount', 500,
    'status_text', status, 'fully_paid', status = 'Fully Paid', 'status_at', at)) $$;
create function pg_temp.out() returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_array(r ->> 'reason', r ->> 'number', (r ->> 'amount')::numeric::int) order by r ->> 'number'), '[]')
  from jsonb_array_elements(api.finance_held_rows('2026-07-01', '2026-07-31') -> 'rows') r where r ->> 'reason' like 'cost%' $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(text, text, text), pg_temp.out() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select pg_temp.imp('transaction_expense_export', '[{"row_no": 2, "kind": "expense", "transaction_ref": "9900000001", "record_date": "2026-07-06", "cost": 300},
  {"row_no": 3, "kind": "expense", "transaction_ref": "9900000002", "record_date": "2026-07-06", "cost": 200}]');
select pg_temp.imp('invoice_export', pg_temp.inv('9900000002', 'Published - Pending Payment', '2026-07-05T10:00:00+03:00'));
select test.eq(pg_temp.out(), '[["cost_no_sale", "9900000001", 300], ["cost_not_paid", "9900000002", 200]]'::jsonb, 'each expense left out is listed with why');
select pg_temp.imp('invoice_export', pg_temp.inv('9900000002', 'Fully Paid', '2026-07-20T10:00:00+03:00'));
select pg_temp.imp('invoice_export', pg_temp.inv('9900000001', 'Fully Paid', '2026-07-20T10:00:00+03:00'));
select test.eq(pg_temp.out(), '[]'::jsonb, 'and none is, once its sale is in and paid');
select test.eq(trunc((api.finance_period('2026-07-01', '2026-07-31') ->> 'cost')::numeric), 500::numeric, 'both are costs then');
