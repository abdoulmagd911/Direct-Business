-- HLD-05 — a sale recorded here as cancelled, while its imported row is paid, still counts by the imported row and is listed
-- for a person (V811), with its organisation or with none, and as another kind. Paid here too, or cancelled in the file too, it
-- is not listed; nor is a cancelled copy of another organisation (V542). Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-sale-cancelled-here-only-is-not-listed.sql,
-- a-cancelled-copy-of-another-organisation-is-listed.sql, a-billing-invoice-cancelled-here-is-not-listed.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(ref text, d text, status text, at text) returns jsonb language sql as $$
  select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid,
    jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', d, 'amount', 1000, 'wallet_topup', 0,
      'status_text', status, 'fully_paid', status = 'Fully Paid', 'status_at', at)
      || case status when 'Fully Paid' then '{}' else '{"only_stored": true, "reason": "made up"}'::jsonb end)) $$;
create function pg_temp.typed(ref text, kind text, client text, d text, status text) returns jsonb language sql as $$
  select api.finance_row_add('invoice', jsonb_strip_nulls(jsonb_build_object('ref', ref, 'kind', kind, 'status', status, 'client_id', client,
    'created_on', d, 'total_sar', 1000)), 'made up') $$;
create function pg_temp.sees(m text) returns text language sql as $$
  select concat_ws(' ', api.finance_period(d, e) ->> 'units', trunc((api.finance_period(d, e) ->> 'revenue')::numeric),
    (select string_agg((r ->> 'reason') || ' ' || (r ->> 'number') || ' ' || trunc((r ->> 'amount')::numeric), ', ' order by r ->> 'number')
     from jsonb_array_elements(api.finance_held_rows(d, e) -> 'rows') r where r ->> 'reason' = 'cancelled_here'))
  from (select (m || '-01')::date as d, ((m || '-01')::date + interval '1 month - 1 day')::date as e) x $$;
grant execute on function pg_temp.imp(text, text, text, text), pg_temp.typed(text, text, text, text, text), pg_temp.sees(text) to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.b', api.partner_create('{"trade_name_en": "TEST Two Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.a')::uuid, 'payments_client_id', '990571', 'made up', 'postpaid');
select api.identifier_add(current_setting('t.b')::uuid, 'payments_client_id', '990572', 'made up', 'postpaid');

select pg_temp.imp('9900000001', '2026-07-05', 'Fully Paid', '2026-07-05T10:00:00+03:00');
select pg_temp.typed('9900000001', 'standalone', '990571', '2026-07-05', 'Cancelled');
select test.eq(pg_temp.sees('2026-07'), '1 1000 cancelled_here 9900000001 1000', 'cancelled here and paid in the file: it counts as before, and is listed');
select pg_temp.imp('9900000001', '2026-07-05', 'Cancelled', '2026-07-20T10:00:00+03:00');
select test.eq(pg_temp.sees('2026-07'), '0 0', 'cancelled in the file too, it counts nothing and is not listed');

select pg_temp.imp('9900000002', '2026-06-05', 'Fully Paid', '2026-06-05T10:00:00+03:00');
select pg_temp.typed('9900000002', 'transaction', null, '2026-06-05', 'Cancelled');
select test.eq(pg_temp.sees('2026-06'), '1 1000 cancelled_here 9900000002 1000', 'with no client and as another kind it is listed too');

select pg_temp.imp('9900000003', '2026-05-05', 'Fully Paid', '2026-05-05T10:00:00+03:00');
select pg_temp.typed('9900000003', 'standalone', '990571', '2026-05-05', 'Fully Paid');
select test.eq(pg_temp.sees('2026-05'), '1 1000', 'paid in both it counts once and is not listed');

select pg_temp.typed('9900000004', 'standalone', '990572', '2026-04-05', 'Cancelled');
select pg_temp.imp('9900000004', '2026-04-05', 'Fully Paid', '2026-04-05T10:00:00+03:00');
select test.eq(pg_temp.sees('2026-04'), '1 1000', 'a cancelled copy of another organisation is not listed');

-- a billing invoice cancelled here is listed once under its own number, by the file's mark and by the list
select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid,
  (select jsonb_agg(jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', '990000001' || n, 'record_date', '2026-03-05', 'amount', a, 'wallet_topup', 0,
    'status_text', 'Fully Paid', 'fully_paid', true, 'status_at', '2026-03-05T10:00:00+03:00', 'billing', n = 4, 'tax_no', case when n = 4 then 'DPIN-T-0014' end,
    'items', i)) from (values (2, 600, '[{"product": "Made up", "name": "a", "total": 600}]'::jsonb), (3, 400, '[{"product": "Made up", "name": "b", "total": 400}]'),
    (4, 1000, '[{"product": "Made up", "name": "a", "total": 600}, {"product": "Made up", "name": "b", "total": 400}]')) v(n, a, i)));
select pg_temp.typed('9900000014', 'standalone', '990571', '2026-03-05', 'Cancelled');
select test.eq(pg_temp.sees('2026-03'), '2 1000 cancelled_here 9900000014 1000', 'a billing invoice cancelled here is listed once, by the mark');
select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, 'corporate_transaction_list', 'made-up.csv') ->> 'id')::uuid,
  '[{"row_no": 2, "kind": "transaction", "transaction_ref": "9900000012", "invoice_ref": "9900000014", "record_date": "2026-03-05", "amount": 600},
    {"row_no": 3, "kind": "transaction", "transaction_ref": "9900000013", "invoice_ref": "9900000014", "record_date": "2026-03-05", "amount": 400}]');
select test.eq(pg_temp.sees('2026-03'), '2 1000 cancelled_here 9900000014 1000', 'and by the list');
