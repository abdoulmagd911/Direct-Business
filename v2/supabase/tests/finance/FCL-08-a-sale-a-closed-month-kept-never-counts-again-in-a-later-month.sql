-- FCL-08 — a sale a closed month kept never counts again (V540; V610 (4), V620). After October is closed its imported
-- invoices come back dated in November in every way they can: typed by hand, undone and imported again, imported for
-- another organisation, and as the transactions of an invoice kept whole. The year stays what it was, November can be
-- closed without them, and October lists what changed. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-kept-invoice-typed-again-counts-twice.sql,
-- a-kept-invoice-imported-again-counts-twice.sql, a-kept-invoices-transactions-count-beside-it.sql,
-- a-retyped-invoice-counts-beside-its-closed-month.sql, the-next-close-keeps-a-sale-already-kept.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(p text, sig text, rows jsonb) returns jsonb language plpgsql as $$
declare b uuid;
begin
  b := (api.import_batch_start(current_setting(p)::uuid, sig, 'made-up.csv') ->> 'id')::uuid;
  return api.import_apply(b, rows);
end $$;
create function pg_temp.inv(n int, ref text, d text, amount numeric) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', d, 'amount', amount,
    'wallet_topup', 0, 'status_text', 'Fully Paid', 'fully_paid', true, 'provisional', false) $$;
create function pg_temp.txn(n int, ref text, inv text, d text, amount numeric) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', 'transaction', 'transaction_ref', ref, 'invoice_ref', inv, 'record_date', d,
    'amount', amount) $$;
create function pg_temp.typed(ref text, d text, amount numeric) returns uuid language sql as $$
  select (api.finance_row_add('invoice', jsonb_build_object('ref', ref, 'kind', 'standalone', 'status', 'Fully Paid',
    'client_id', '990571', 'created_on', d, 'total_sar', amount), 'made up') ->> 'id')::uuid $$;
-- October, November and the year, on the tile and in the Ledger, and whether the two agree
create function pg_temp.sees() returns text language sql as $$
  select string_agg(concat_ws(' ', x.n, trunc((api.finance_period(x.f, x.t) ->> 'revenue')::numeric),
           trunc((api.finance_unified_ledger(x.f, x.t) -> 'totals' ->> 'revenue')::numeric),
           api.finance_reconciliation(x.f, x.t) ->> 'agrees'), ' | ' order by x.o)
  from (values (1, 'Oct', date '2026-10-01', date '2026-10-31'), (2, 'Nov', '2026-11-01', '2026-11-30'),
               (3, 'year', '2026-01-01', '2026-12-31')) x(o, n, f, t) $$;
create function pg_temp.late() returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_array(l ->> 'ref', l ->> 'change', (l ->> 'revenue_change')::numeric::int)
                            order by l ->> 'ref', l ->> 'change'), '[]')
  from jsonb_array_elements(api.finance_closed_months()) m, jsonb_array_elements(m -> 'late_changes') l $$;
grant execute on function pg_temp.imp(text, text, jsonb), pg_temp.inv(int, text, text, numeric),
  pg_temp.txn(int, text, text, text, numeric), pg_temp.typed(text, text, numeric), pg_temp.sees(), pg_temp.late() to public;

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST Kept Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.b', api.partner_create('{"trade_name_en": "TEST Other Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.a')::uuid, 'payments_client_id', '990571', 'made up', 'postpaid');
select pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000001', '2026-10-05', 1000),
  pg_temp.inv(3, '9900000002', '2026-10-31', 300), pg_temp.inv(4, '9900000003', '2026-10-31', 50),
  pg_temp.inv(5, '9900000004', '2026-10-31', 7)));
select set_config('t.typed', pg_temp.typed('9900000005', '2026-10-31', 20)::text, true);
select api.finance_month_close('2026-10-01', 'made up');
select set_config('t.kept', 'Oct 1377 1377 true | Nov 0 0 true | year 1377 1377 true', true);
select test.eq(pg_temp.sees(), current_setting('t.kept'), 'October keeps the five');

-- typed by hand again, in November
select pg_temp.typed('9900000001', '2026-11-05', 1000);
select test.eq(pg_temp.sees(), current_setting('t.kept'), 'a kept imported invoice typed again in November does not count twice');
select test.eq(pg_temp.late(), '[["9900000001", "moved", 0]]'::jsonb, 'October lists it with its new date, and loses nothing');

-- kept whole, then its transactions, one of them dated in November
select pg_temp.imp('t.a', 'corporate_transaction_list', jsonb_build_array(pg_temp.txn(2, 'TEST-T1', '9900000002', '2026-10-31', 100),
  pg_temp.txn(3, 'TEST-T2', '9900000002', '2026-11-01', 200)));
select test.eq(pg_temp.sees(), current_setting('t.kept'), 'the transactions of an invoice kept whole do not count beside it');
select test.eq(pg_temp.late(), '[["9900000001", "moved", 0], ["9900000002", "moved", 0]]'::jsonb, 'together they are the invoice that was kept');

-- taken back, then imported again in November: for the same organisation, and for another one
select test.as_owner();
update work.import_record set deleted_at = now(), deleted_by = current_setting('t.admin')::uuid, delete_reason = 'made up'
where invoice_ref in ('9900000003', '9900000004');
update finance.invoice set deleted_at = now(), deleted_by = current_setting('t.admin')::uuid, delete_reason = 'made up'
where id = current_setting('t.typed')::uuid;
select test.as_person(current_setting('t.admin')::uuid);
select pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000003', '2026-11-01', 60)));
select pg_temp.imp('t.b', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000004', '2026-11-01', 7)));
select test.eq(pg_temp.sees(), current_setting('t.kept'), 'a kept invoice taken back and imported again does not count twice');
-- the invoice typed here, removed and typed again
select pg_temp.typed('9900000005', '2026-11-02', 20);
select test.eq(pg_temp.sees(), current_setting('t.kept'), 'nor does one typed here, removed and typed again');
-- the first two of the list are the ones above
select test.eq(pg_temp.late() - 0 - 0, '[["9900000003", "revenue_changed", 10], ["9900000004", "dropped", -7],
  ["9900000004", "late_paid", 7], ["9900000005", "dropped", -20],
  ["9900000005", "late_paid", 20]]'::jsonb,
  'October lists each: a new amount, and an invoice that is another organisation''s now under both');

-- a new sale of November counts there, and its close keeps that one alone
select pg_temp.imp('t.a', 'invoice_export', jsonb_build_array(pg_temp.inv(2, '9900000009', '2026-11-03', 5)));
select test.eq((api.finance_month_close('2026-11-01', 'made up') ->> 'units')::int, 1, 'the close of November keeps only its own sale');
select test.eq(pg_temp.sees(), 'Oct 1377 1377 true | Nov 5 5 true | year 1382 1382 true', 'both months closed, each sale once');
