-- IMP-17 — an invoice put right counts once, and never nowhere (V541, V542). An invoice imported under the wrong
-- organisation and excluded there, or cancelled there, comes in under the right one; it cannot then start counting in
-- both. A cancelled invoice and the one that replaces it end the same whichever file comes first. Every value is made up.
-- Sabotages: supabase/tests/sabotage/an-excluded-copy-still-holds-the-invoice.sql,
-- a-cancelled-copy-still-holds-the-invoice.sql, a-corrected-invoice-is-included-in-both.sql,
-- a-cancelled-copy-comes-back-beside-the-other.sql, a-transaction-keeps-its-old-invoices-status.sql,
-- the-new-status-stops-at-the-invoices-own-row.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(p text, sig text, rows jsonb) returns jsonb language plpgsql as $$
declare b uuid;
begin
  b := (api.import_batch_start(current_setting(p)::uuid, sig, 'made-up.csv') ->> 'id')::uuid;
  return api.import_apply(b, rows);
end $$;
create function pg_temp.inv(n int, ref text, amount numeric, status text, at text) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', '2026-10-05', 'amount', amount,
    'wallet_topup', 0, 'status_text', status, 'fully_paid', status = 'Fully Paid', 'provisional', false, 'status_at', at)
    || case when status <> 'Fully Paid' then '{"only_stored": true, "reason": "made up"}'::jsonb else '{}' end $$;
create function pg_temp.txn(n int, ref text, inv text, amount numeric) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'transaction', 'transaction_ref', ref, 'invoice_ref', inv,
    'record_date', '2026-10-05', 'amount', amount) $$;
create function pg_temp.sees() returns text language sql as $$
  select concat_ws(' ', trunc((api.finance_period('2026-10-01', '2026-10-31') ->> 'revenue')::numeric),
    trunc((api.finance_unified_ledger('2026-10-01', '2026-10-31') -> 'totals' ->> 'revenue')::numeric)) $$;
grant execute on function pg_temp.imp(text, text, jsonb), pg_temp.inv(int, text, numeric, text, text),
  pg_temp.txn(int, text, text, numeric), pg_temp.sees() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.b', api.partner_create('{"trade_name_en": "TEST Two Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);

-- excluded under the wrong organisation, imported under the right one
select pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000001', 1000, 'Fully Paid', '2026-10-05T10:00:00+03:00')));
select api.finance_row_exclude(current_setting('t.a')::uuid, '9900000001', 'made up: wrong organisation');
select pg_temp.imp('t.b', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000001', 1000, 'Fully Paid', '2026-10-05T10:00:00+03:00')));
select test.eq(pg_temp.sees(), '1000 1000', 'an invoice excluded under the wrong organisation counts under the right one');
select test.raises(format('select api.finance_row_include(%L, %L, %L)', current_setting('t.a'), '9900000001', 'made up'),
  'P0001', 'including the first copy again is refused while the other counts', 'finance.row_counts_elsewhere');
select api.finance_row_exclude(current_setting('t.b')::uuid, '9900000001', 'made up');
select api.finance_row_include(current_setting('t.a')::uuid, '9900000001', 'made up');
select test.eq(pg_temp.sees(), '1000 1000', 'once the other is out, the first can come back');

-- cancelled here, paid there
select pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000002', 40, 'Fully Paid', '2026-10-05T10:00:00+03:00')));
select pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000002', 40, 'Cancelled', '2026-10-06T10:00:00+03:00')));
select pg_temp.imp('t.b', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000002', 40, 'Fully Paid', '2026-10-07T10:00:00+03:00')));
select test.eq(pg_temp.sees(), '1040 1040', 'an invoice cancelled under one organisation counts under the other');
select test.eq(pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000002', 40, 'Fully Paid', '2026-10-08T10:00:00+03:00')))
  -> 'problems' -> 0 ->> 'reason', 'Already stored under TEST Two Co: held, so it is not counted twice',
  'the cancelled copy does not come back beside it');
select test.eq(pg_temp.sees(), '1040 1040', 'and it still counts once');

-- cancelled and issued again under a new number, the invoice file first
select pg_temp.imp('t.a', 'corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, 'TEST-T1', '9900000011', 500)));
select pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000011', 500, 'Fully Paid', '2026-10-05T10:00:00+03:00')));
select set_config('t.again', jsonb_build_array(pg_temp.inv(2, '9900000011', 500, 'Cancelled', '2026-10-06T10:00:00+03:00'),
  pg_temp.inv(3, '9900000012', 500, 'Fully Paid', '2026-10-06T11:00:00+03:00'))::text, true);
select pg_temp.imp('t.a', 'invoice_export', current_setting('t.again')::jsonb);
select test.eq(pg_temp.sees(), '1540 1540', 'the new invoice counts in place of the cancelled one');
select pg_temp.imp('t.a', 'corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, 'TEST-T1', '9900000012', 500)));
select test.eq(pg_temp.sees(), '1540 1540', 'and goes on counting when the transaction list comes after it');
select pg_temp.imp('t.a', 'invoice_export', current_setting('t.again')::jsonb);
select test.eq(pg_temp.sees(), '1540 1540', 'and when the same invoice file is read again');
select pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000012', 500, 'Cancelled', '2026-10-09T10:00:00+03:00')));
select test.eq(pg_temp.sees(), '1040 1040', 'cancelled in its turn, it stops counting');

-- the same story with the transaction list first
select pg_temp.imp('t.a', 'corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, 'TEST-T2', '9900000021', 60)));
select pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000021', 60, 'Fully Paid', '2026-10-07T10:00:00+03:00')));
select pg_temp.imp('t.a', 'corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, 'TEST-T2', '9900000022', 60)));
select test.eq(pg_temp.sees(), '1100 1100', 'a paid transaction stays paid until its new invoice is known');
select pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000022', 60, 'Waiting', '2026-10-06T10:00:00+03:00')));
select test.eq(pg_temp.sees(), '1040 1040', 'then the new invoice''s own status decides, whatever its time');

-- a transaction with no invoice number yet, its paid invoice, then the number
select pg_temp.imp('t.a', 'corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, 'TEST-T3', null, 9)));
select pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000031', 9, 'Fully Paid', '2026-10-05T10:00:00+03:00')));
select pg_temp.imp('t.a', 'corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, 'TEST-T3', '9900000031', 9)));
select test.eq(pg_temp.sees(), '1049 1049', 'a transaction that gets its number late takes its paid invoice''s status');
