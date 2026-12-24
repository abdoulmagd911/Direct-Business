-- HLD-03 — a billing invoice the file marks itself is never a sale, with no transaction list at all (V549). Its sales count;
-- one whose sales are not found is listed in Checks, and one sale never answers for two billing invoices. A sale with a tax
-- invoice of its own counts. The mark comes and goes with the file that says so, never with an older one, and Undo takes it
-- back. Unpaid, it is owed. When only the billing invoice is cancelled its sales count and are listed, whether the
-- cancellation or the list came first. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-marked-billing-invoice-is-a-sale.sql, a-billing-invoice-with-no-sales-is-not-said.sql,
-- one-sale-answers-for-two-billing-invoices.sql, an-older-file-takes-the-billing-mark-off.sql,
-- a-cancelled-billing-invoice-is-not-said.sql, a-billing-invoice-cancelled-before-the-list-is-not-said.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(sig text, rows jsonb) returns text language plpgsql as $$
declare b text := api.import_batch_start(current_setting('t.a')::uuid, sig, 'made-up.csv') ->> 'id';
begin
  perform api.import_apply(b::uuid, rows);
  return b;
end $$;
create function pg_temp.inv(n int, ref text, d text, amount numeric, more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', d, 'amount', amount, 'wallet_topup', 0,
    'status_text', 'Fully Paid', 'fully_paid', true, 'status_at', d || 'T10:00:00+03:00', 'billing', false) || more $$;
create function pg_temp.txn(n int, ref text, inv text, d text, amount numeric) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'transaction', 'transaction_ref', ref, 'invoice_ref', inv, 'record_date', d, 'amount', amount) $$;
create function pg_temp.line(name text, total numeric) returns jsonb language sql as $$
  select jsonb_build_object('product', 'Made up', 'name', name, 'total', total) $$;
create function pg_temp.sees(m text) returns text language sql as $$
  select concat_ws(' ', p ->> 'units', trunc((p ->> 'revenue')::numeric), h.said)
  from (select api.finance_period(d, (d + interval '1 month - 1 day')::date) as p, api.finance_held_rows(d, (d + interval '1 month - 1 day')::date) as held
        from (select (m || '-01')::date as d) x) q
  cross join lateral (select string_agg((r ->> 'reason') || ' ' || (r ->> 'number'), ', ' order by r ->> 'number') as said
                      from jsonb_array_elements(held -> 'rows') r where r ->> 'reason' like 'billing%') h $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(int, text, text, numeric, jsonb), pg_temp.txn(int, text, text, text, numeric),
  pg_temp.line(text, numeric), pg_temp.sees(text) to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST Marked Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);

-- two sales, the invoice that bills them, and a sale with a tax invoice of its own
select pg_temp.imp('invoice_export', jsonb_build_array(
  pg_temp.inv(2, '9900000011', '2026-07-05', 600, jsonb_build_object('items', jsonb_build_array(pg_temp.line('Made up one', 600)))),
  pg_temp.inv(3, '9900000012', '2026-07-08', 400, jsonb_build_object('items', jsonb_build_array(pg_temp.line('Made up two', 400)))),
  pg_temp.inv(4, '9900000013', '2026-07-31', 1000, jsonb_build_object('billing', true, 'tax_no', 'DPIN-T-0013',
    'items', jsonb_build_array(pg_temp.line('Made up one', 600), pg_temp.line('Made up two', 400)))),
  pg_temp.inv(5, '9900000014', '2026-07-09', 50, '{"tax_no": "DPIN-T-0014"}')));
select test.eq(pg_temp.sees('2026-07'), '3 1050', 'the three sales count and the billing invoice does not');
select test.eq(api.finance_reconciliation('2026-07-01', '2026-07-31') -> 'agrees', 'true'::jsonb, 'and there is nothing to check');

-- two billing invoices of one amount and one sale of it
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000021', '2026-05-05', 70),
  pg_temp.inv(3, '9900000022', '2026-05-20', 70, '{"billing": true, "tax_no": "DPIN-T-0022"}'),
  pg_temp.inv(4, '9900000023', '2026-05-21', 70, '{"billing": true, "tax_no": "DPIN-T-0023"}')));
select test.eq(pg_temp.sees('2026-05'), '1 70 billing_alone 9900000023', 'the one whose sale is not here is listed, and neither counts');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000024', '2026-05-06', 70)));
select test.eq(pg_temp.sees('2026-05'), '2 140', 'and is listed no more once its sale comes in');

-- stored before the file marked it; then marked; then an older file; then Undo
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000031', '2026-04-05', 90)));
select test.eq(pg_temp.sees('2026-04'), '1 90', 'a row with no mark counts');
select set_config('t.b', pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000031', '2026-04-05', 90,
  '{"billing": true, "tax_no": "DPIN-T-0031", "status_at": "2026-04-10T10:00:00+03:00"}'))), true);
select test.eq(pg_temp.sees('2026-04'), '0 0 billing_alone 9900000031', 'the file that marks it takes it out, and it is listed');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000031', '2026-04-05', 90)));
select test.eq(pg_temp.sees('2026-04'), '0 0 billing_alone 9900000031', 'an older file does not bring it back');
select test.as_owner();
select set_config('t.req', (select r.id::text from audit.request r where r.label_args ->> 'batch' = current_setting('t.b') limit 1), true);
select test.as_person(current_setting('t.admin')::uuid);
select api.undo(current_setting('t.req')::uuid);
select test.eq(pg_temp.sees('2026-04'), '1 90', 'Undo takes the mark back');

-- unpaid it is owed; and the list makes its sales one with it, as before
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000041', '2026-03-05', 80),
  pg_temp.inv(3, '9900000042', '2026-03-31', 80, '{"billing": true, "tax_no": "DPIN-T-0042", "fully_paid": false, "status_text": "Published - Pending Payment"}')));
select test.eq((api.finance_ageing(current_setting('t.a')::uuid, true) ->> 'outstanding')::numeric, 80.00, 'an unpaid billing invoice is owed');
select pg_temp.imp('corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, '9900000041', '9900000042', '2026-03-05', 80)));
select test.eq(pg_temp.sees('2026-03'), '1 80', 'its sale counts, and counts once when the list names it');

-- only the billing invoice is cancelled: after the list, and before it
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000042', '2026-03-31', 80,
  '{"billing": true, "fully_paid": false, "status_text": "Cancelled", "status_at": "2026-04-20T10:00:00+03:00", "only_stored": true, "reason": "made up"}')));
select test.eq(pg_temp.sees('2026-03'), '1 80 billing_cancelled 9900000041', 'a sale whose billing invoice alone was cancelled counts, and is listed');
select pg_temp.imp('invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000051', '2026-02-05', 60), pg_temp.inv(3, '9900000052', '2026-02-20', 60,
  '{"billing": true, "fully_paid": false, "status_text": "Void", "only_stored": true, "reason": "made up"}')));
select test.eq(pg_temp.sees('2026-02'), '1 60', 'nothing links them yet');
select pg_temp.imp('corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, '9900000051', '9900000052', '2026-02-05', 60)));
select test.eq(pg_temp.sees('2026-02'), '1 60 billing_cancelled 9900000051', 'and is listed when the list names the cancelled invoice later');
