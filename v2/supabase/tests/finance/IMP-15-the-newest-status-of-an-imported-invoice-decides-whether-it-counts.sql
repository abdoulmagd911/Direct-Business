-- IMP-15 — the newest status of an imported invoice decides whether it counts (V541; V610 (2), D21). An invoice cancelled
-- after it was paid stops counting on every screen; paid again, it counts again; an older file never puts its older
-- status, amount or day back, it only fills what is empty; an invoice that does not count and was never stored stays
-- held; and a transaction that arrives after its invoice takes the status the invoice gave the others. In a closed
-- month the cancellation is a late change (V540, V620). Every value is made up.
-- Sabotages: supabase/tests/sabotage/an-older-file-overwrites-a-newer-status.sql,
-- a-cancelled-invoice-nobody-stored-is-written.sql, a-transaction-after-its-invoice-is-left-unpaid.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.imp(rows jsonb) returns jsonb language plpgsql as $$
declare b uuid;
begin
  b := (api.import_batch_start(current_setting('t.p')::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid;
  return api.import_apply(b, rows);
end $$;
create function pg_temp.inv(ref text, status text, at text, amount numeric, more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', '2026-10-05',
    'amount', amount, 'wallet_topup', 0, 'status_text', status, 'status_at', at, 'fully_paid', status = 'Fully Paid',
    'provisional', false) || more) $$;
create function pg_temp.txn(ref text, inv text, amount numeric) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'transaction', 'transaction_ref', ref, 'invoice_ref', inv,
    'record_date', '2026-10-05', 'amount', amount)) $$;
create function pg_temp.sees() returns text language sql as $$
  select concat_ws(' ', (p ->> 'units')::int, trunc((p ->> 'revenue')::numeric), '| ledger', (l ->> 'units')::int,
                   trunc((l ->> 'revenue')::numeric), '| by service', trunc((s ->> 'revenue')::numeric))
  from api.finance_period('2026-10-01', '2026-10-31') p,
       (select api.finance_unified_ledger('2026-10-01', '2026-10-31') -> 'totals' as l) q,
       api.finance_income_by_service('2026-10-01', '2026-10-31') s $$;
create function pg_temp.kept(ref text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_array(r ->> 'status_text', r -> 'fully_paid', (r ->> 'amount_sar')::numeric::int, r ->> 'tax_no')
                   order by r ->> 'transaction_ref')
  from jsonb_array_elements(api.import_ledger(current_setting('t.p')::uuid) -> 'records') r where r ->> 'invoice_ref' = ref $$;
grant execute on function pg_temp.imp(jsonb), pg_temp.inv(text, text, text, numeric, jsonb), pg_temp.txn(text, text, numeric),
  pg_temp.sees(), pg_temp.kept(text) to public;

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'TEST Cancelled Co', 'sides',
  jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate', 'owner_id', current_setting('t.admin'))))) ->> 'id', true);
select pg_temp.imp(pg_temp.inv('9900000001', 'Fully Paid', '2026-10-06T10:00:00+03:00', 1000));
select pg_temp.imp(pg_temp.inv('9900000002', 'Fully Paid', '2026-10-06T10:00:00+03:00', 300));
select test.eq(pg_temp.sees(), '2 1300 | ledger 2 1300 | by service 1300', 'both paid invoices count');

-- cancelled later
select pg_temp.imp(pg_temp.inv('9900000001', 'Cancelled', '2026-11-02T09:00:00+03:00', null, '{"only_stored": true, "reason": "made up"}'));
select test.eq(pg_temp.sees(), '1 300 | ledger 1 300 | by service 300', 'an invoice cancelled after it was paid stops counting');
select test.eq(pg_temp.kept('9900000001'), '[["Cancelled", false, 1000, null]]'::jsonb, 'its amount stays readable');

-- the first file read again is older: it fills the empty tax number and overwrites nothing
select pg_temp.imp(pg_temp.inv('9900000001', 'Fully Paid', '2026-10-06T10:00:00+03:00', 1200, '{"tax_no": "TEST-TAX-1"}'));
select test.eq(pg_temp.kept('9900000001'), '[["Cancelled", false, 1000, "TEST-TAX-1"]]'::jsonb,
  'an older file fills what is empty and overwrites nothing');
-- a day with no time is some time that day, so it is not older
select pg_temp.imp(pg_temp.inv('9900000001', 'Void', '2026-11-02T00:00:00+03:00', 1000));
select test.eq(pg_temp.kept('9900000001') -> 0 ->> 0, 'Void', 'the same day with no time is not older');
-- paid again by a newer file: it counts again
select pg_temp.imp(pg_temp.inv('9900000001', 'Fully Paid', '2026-11-09T09:00:00+03:00', 1000));
select test.eq(pg_temp.sees(), '2 1300 | ledger 2 1300 | by service 1300', 'a newer file that says paid counts it again');

-- one that does not count and was never stored: held with its reason, never written
select test.eq((select jsonb_build_array(a -> 'counts' -> 'excluded', a -> 'problems' -> 0 ->> 'reason')
                from pg_temp.imp(pg_temp.inv('9900000003', 'Cancelled', '2026-11-02T09:00:00+03:00', 50,
                                             '{"only_stored": true, "reason": "Not fully paid (Cancelled): not counted"}')) a),
  '[1, "Not fully paid (Cancelled): not counted"]'::jsonb, 'one never stored is held');
select test.ok(pg_temp.kept('9900000003') is null, 'and not written');

-- one invoice over two transactions, the second arriving after the invoice
select pg_temp.imp(pg_temp.txn('TEST-TX-1', '9900000004', 100));
select pg_temp.imp(pg_temp.inv('9900000004', 'Fully Paid', '2026-10-06T10:00:00+03:00', 250, '{"tax_no": "TEST-TAX-4"}'));
select pg_temp.imp(pg_temp.txn('TEST-TX-2', '9900000004', 150));
select test.eq(pg_temp.kept('9900000004'), '[["Fully Paid", true, 100, "TEST-TAX-4"], ["Fully Paid", true, 150, "TEST-TAX-4"]]'::jsonb,
  'a transaction that arrives after its invoice takes its status');
select pg_temp.imp(pg_temp.txn('TEST-TX-3', null, 40));
select pg_temp.imp(pg_temp.txn('TEST-TX-3', '9900000004', 40));
select test.eq(pg_temp.sees(), '5 1590 | ledger 5 1590 | by service 1590', 'and so does one given its invoice number later');
select pg_temp.imp(pg_temp.inv('9900000004', 'Cancelled', '2026-11-02T09:00:00+03:00', 290));
select test.eq(pg_temp.sees(), '2 1300 | ledger 2 1300 | by service 1300', 'cancelled, all three stop counting');

-- in a closed month the cancellation is a late change, and the month does not move
select api.finance_month_close('2026-10-01', 'made up');
select pg_temp.imp(pg_temp.inv('9900000002', 'Cancelled', '2026-11-20T09:00:00+03:00', 300));
select test.eq(pg_temp.sees(), '2 1300 | ledger 2 1300 | by service 1300', 'a closed month does not move');
select test.eq((select jsonb_agg(jsonb_build_array(l ->> 'ref', l ->> 'change', (l ->> 'revenue_change')::numeric::int))
                from jsonb_array_elements(api.finance_closed_months()) m, jsonb_array_elements(m -> 'late_changes') l),
  '[["9900000002", "dropped", -300]]'::jsonb, 'the cancellation is listed under it');
