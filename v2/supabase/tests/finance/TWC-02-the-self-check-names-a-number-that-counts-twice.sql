-- TWC-02 — the self-check says when one number counts more than once (V544): an invoice typed with no organisation beside
-- the imported one, in another month. It names the number and the riyals too much, in either month; the parts of one
-- invoice are not a second copy. Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-self-check-misses-a-number-counted-twice.sql,
-- the-self-check-takes-parts-for-copies.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(p text, rows jsonb) returns jsonb language plpgsql as $$
declare b uuid;
begin
  b := (api.import_batch_start(current_setting(p)::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid;
  return api.import_apply(b, rows);
end $$;
create function pg_temp.inv(ref text, d text, amount numeric, status text default 'Fully Paid', at text default null) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', d, 'amount', amount,
    'wallet_topup', 0, 'status_text', status, 'fully_paid', status = 'Fully Paid', 'provisional', false, 'status_at', at)
    || case when status <> 'Fully Paid' then '{"only_stored": true, "reason": "made up"}'::jsonb else '{}' end) $$;
create function pg_temp.typed(ref text, client text, d text, amount numeric) returns uuid language sql as $$
  select (api.finance_row_add('invoice', jsonb_strip_nulls(jsonb_build_object('ref', ref, 'kind', 'standalone', 'status', 'Fully Paid',
    'client_id', client, 'created_on', d, 'total_sar', amount)), 'made up') ->> 'id')::uuid $$;
create function pg_temp.year() returns text language sql as $$
  select concat_ws(' ', trunc((api.finance_period('2026-01-01', '2026-12-31') ->> 'revenue')::numeric),
    trunc((api.finance_unified_ledger('2026-01-01', '2026-12-31') -> 'totals' ->> 'revenue')::numeric),
    api.finance_reconciliation('2026-01-01', '2026-12-31') ->> 'agrees') $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(text, text, numeric, text, text),
  pg_temp.typed(text, text, text, numeric), pg_temp.year() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.b', api.partner_create('{"trade_name_en": "TEST Two Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.a')::uuid, 'payments_client_id', '990571', 'made up', 'postpaid');
select api.identifier_add(current_setting('t.b')::uuid, 'payments_client_id', '990572', 'made up', 'postpaid');
select set_config('t.batch', api.import_batch_start(current_setting('t.a')::uuid, 'corporate_transaction_list', 'made-up.csv') ->> 'id', true);
select api.import_apply(current_setting('t.batch')::uuid, '[{"row_no": 2, "kind": "transaction", "transaction_ref": "TEST-T1", "invoice_ref": "9900000005", "record_date": "2026-10-05", "amount": 60},
  {"row_no": 3, "kind": "transaction", "transaction_ref": "TEST-T2", "invoice_ref": "9900000005", "record_date": "2026-10-05", "amount": 40}]');
select pg_temp.imp('t.a', pg_temp.inv('9900000005', '2026-10-05', 100));
select pg_temp.imp('t.a', pg_temp.inv('9900000001', '2026-10-05', 1000));
select test.eq(pg_temp.year(), '1100 1100 true', 'an invoice over two transactions is one sale in two parts');
select pg_temp.typed('9900000001', null, '2026-11-05', 1000);
select test.eq((select jsonb_agg(jsonb_build_array(g ->> 'kind', g ->> 'number', (g ->> 'difference')::numeric::int, g -> 'failing'))
                from jsonb_array_elements(api.finance_reconciliation('2026-01-01', '2026-12-31') -> 'gaps') g),
  '[["counted_twice", "9900000001", 1000, true]]'::jsonb, 'the number that counts twice is named with the riyals too much');
select test.eq(api.finance_reconciliation('2026-11-01', '2026-11-30') -> 'agrees', 'false'::jsonb, 'in the month of either copy');
select test.eq(api.finance_reconciliation('2026-09-01', '2026-09-30') -> 'agrees', 'true'::jsonb, 'and in no other month');
