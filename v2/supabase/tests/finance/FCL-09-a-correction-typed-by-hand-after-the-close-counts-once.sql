-- FCL-09 — an invoice a closed month kept under the wrong organisation is put right by hand, and counts once (V544, V540).
-- Imported and excluded, then typed for the right organisation in the next month; or typed, removed, then imported for it.
-- The closed month lists both. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-kept-import-typed-elsewhere-counts-twice.sql,
-- a-kept-typed-invoice-imported-elsewhere-counts-twice.sql, a-correction-in-an-open-month-is-silent.sql.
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
select pg_temp.imp('t.a', pg_temp.inv('9900000001', '2026-10-05', 1000));
select set_config('t.typed', pg_temp.typed('9900000002', '990571', '2026-10-31', 30)::text, true);
select api.finance_month_close('2026-10-01', 'made up');

select api.finance_row_exclude(current_setting('t.a')::uuid, '9900000001', 'made up: wrong organisation');
select pg_temp.typed('9900000001', '990572', '2026-11-05', 1000);
select test.eq(pg_temp.year(), '1030 1030 true', 'imported, excluded, then typed for the right organisation: once');

select api.finance_rows_remove('invoice', array[current_setting('t.typed')::uuid], 'made up');
select pg_temp.imp('t.b', pg_temp.inv('9900000002', '2026-11-01', 30));
select test.eq(pg_temp.year(), '1030 1030 true', 'typed, removed, then imported for the right organisation: once');

select test.eq((select jsonb_agg(jsonb_build_array(l ->> 'ref', l ->> 'change', (l ->> 'revenue_change')::numeric::int)
                                 order by l ->> 'ref', l ->> 'change')
                from jsonb_array_elements(api.finance_closed_months()) m, jsonb_array_elements(m -> 'late_changes') l),
  '[["9900000001", "dropped", -1000], ["9900000001", "late_paid", 1000], ["9900000002", "dropped", -30],
    ["9900000002", "late_paid", 30]]'::jsonb, 'the closed month lists what left and what came in its place');
