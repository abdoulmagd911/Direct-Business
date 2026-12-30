-- IMP-18 — an invoice first seen as cancelled is not brought in as paid by an older file (V546, D21). The newer file stores
-- nothing, leaves the status and its time behind, and the older one is held with that reason, in the preview's read and on
-- Confirm, for any organisation; a file newer still brings it in. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-status-seen-first-is-forgotten.sql, a-newer-payment-is-held-too.sql.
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
select test.eq(pg_temp.imp('t.a', pg_temp.inv('9900000001', '2026-10-05', 1000, 'Cancelled', '2026-10-06T10:00:00+03:00')) -> 'counts' -> 'excluded',
  '1'::jsonb, 'a cancelled invoice nobody stored is held');
select test.eq((select count(*)::int from jsonb_array_elements(api.import_ledger(current_setting('t.a')::uuid) -> 'records')), 0, 'nothing is stored');
select test.eq(api.import_elsewhere(current_setting('t.a')::uuid, pg_temp.inv('9900000001', '2026-10-05', 1000, 'Fully Paid', '2026-10-05T10:00:00+03:00'))
  -> 0 ->> 'newer_status', 'Cancelled', 'the preview is told what the newer file said');
select test.eq(pg_temp.imp('t.a', pg_temp.inv('9900000001', '2026-10-05', 1000, 'Fully Paid', '2026-10-05T10:00:00+03:00')) -> 'problems' -> 0 ->> 'reason',
  'A newer file already said Cancelled: not counted', 'the older file is held on Confirm');
select pg_temp.imp('t.b', pg_temp.inv('9900000001', '2026-10-05', 1000, 'Fully Paid', '2026-10-05T10:00:00+03:00'));
select test.eq(pg_temp.year(), '0 0 true', 'it counts for nobody');
select pg_temp.imp('t.a', pg_temp.inv('9900000001', '2026-10-05', 1000, 'Fully Paid', '2026-10-07T10:00:00+03:00'));
select test.eq(pg_temp.year(), '1000 1000 true', 'paid by a newer file, it counts');
