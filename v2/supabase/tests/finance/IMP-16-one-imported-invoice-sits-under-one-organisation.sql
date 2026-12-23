-- IMP-16 — one imported invoice sits under one organisation (V542). A Direct number names one document, so an invoice, a
-- transaction or an expense whose number another organisation already has is held at the import with that organisation's
-- name, in the preview's read and again on Confirm, and nothing counts twice; the same organisation's own row goes on
-- being updated; an invoice typed here counts as having the number too, with its organisation still unknown or not.
-- Every value is made up.
-- Sabotages: supabase/tests/sabotage/an-invoice-is-stored-under-a-second-organisation.sql,
-- the-look-elsewhere-forgets-the-typed-invoices.sql, a-row-already-here-is-held-too.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.viewer', test.person('Test Viewer', 'viewer')::text, true);
create function pg_temp.imp(p uuid, rows jsonb) returns jsonb language plpgsql as $$
declare b uuid;
begin
  b := (api.import_batch_start(p, 'invoice_export', 'made-up.csv') ->> 'id')::uuid;
  return api.import_apply(b, rows);
end $$;
create function pg_temp.r(n int, kind text, txn text, inv text, amount numeric) returns jsonb language sql as $$
  select jsonb_build_object('row_no', n, 'kind', kind, 'transaction_ref', txn, 'invoice_ref', inv, 'record_date', '2026-10-05',
    'amount', amount, 'wallet_topup', 0, 'status_text', 'Fully Paid', 'fully_paid', true, 'cost', 10,
    'lines', jsonb_build_array(jsonb_build_object('amount', 10, 'approved_at', '2026-10-05 10:00', 'expense_type', 'Hotel'))) $$;
create function pg_temp.sees() returns text language sql as $$
  select concat_ws(' ', (p ->> 'units')::int, trunc((p ->> 'revenue')::numeric), '| ledger', (l ->> 'units')::int,
                   trunc((l ->> 'revenue')::numeric))
  from api.finance_period('2026-10-01', '2026-10-31') p,
       (select api.finance_unified_ledger('2026-10-01', '2026-10-31') -> 'totals' as l) q $$;
create function pg_temp.reasons(a jsonb) returns jsonb language sql as $$
  select jsonb_object_agg(x ->> 'row_no', x ->> 'reason') from jsonb_array_elements(a -> 'problems') x $$;
grant execute on function pg_temp.imp(uuid, jsonb), pg_temp.r(int, text, text, text, numeric), pg_temp.sees(),
  pg_temp.reasons(jsonb) to public;

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.b', api.partner_create('{"trade_name_en": "TEST Two Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.a')::uuid, 'payments_client_id', '990581', 'made up', 'postpaid');
select pg_temp.imp(current_setting('t.a')::uuid, jsonb_build_array(pg_temp.r(2, 'invoice', null, '9900000001', 1000),
  pg_temp.r(3, 'transaction', 'TEST-TX-1', '9900000002', 400)));
select api.finance_row_add('invoice', '{"ref": "9900000005", "kind": "standalone", "client_id": "990581", "status": "Fully Paid",
  "created_on": "2026-10-05", "total_sar": 70}', 'made up');
select api.finance_row_add('invoice', '{"ref": "9900000006", "kind": "standalone", "status": "Fully Paid",
  "created_on": "2026-10-05", "total_sar": 30}', 'made up');
select set_config('t.before', pg_temp.sees(), true);

-- the same documents arrive for a second organisation, with one that is really new
select set_config('t.rows', jsonb_build_array(pg_temp.r(2, 'invoice', null, '9900000001', 1000),
  pg_temp.r(3, 'transaction', 'test-tx-1', '9900000009', 400), pg_temp.r(4, 'transaction', 'TEST-TX-9', '9900000002', 90),
  pg_temp.r(5, 'invoice', null, '9900000005', 70), pg_temp.r(6, 'invoice', null, '9900000006', 30),
  pg_temp.r(7, 'expense', 'TEST-TX-1', null, null), pg_temp.r(8, 'invoice', null, '9900000008', 5))::text, true);
select test.eq((select jsonb_object_agg(x ->> 'row_no', coalesce(x ->> 'name_en', '?'))
                from jsonb_array_elements(api.import_elsewhere(current_setting('t.b')::uuid, current_setting('t.rows')::jsonb)) x),
  '{"2": "TEST One Co", "3": "TEST One Co", "4": "TEST One Co", "5": "TEST One Co", "6": "?", "7": "TEST One Co"}'::jsonb,
  'the preview is told which rows another organisation has, and whose they are');
select set_config('t.done', pg_temp.imp(current_setting('t.b')::uuid, current_setting('t.rows')::jsonb)::text, true);
select test.eq(pg_temp.reasons(current_setting('t.done')::jsonb),
  '{"2": "Already stored under TEST One Co: held, so it is not counted twice",
    "3": "Already stored under TEST One Co: held, so it is not counted twice",
    "4": "Already stored under TEST One Co: held, so it is not counted twice",
    "5": "Already stored under TEST One Co: held, so it is not counted twice",
    "6": "Already recorded with no organisation yet: held, so it is not counted twice",
    "7": "Already stored under TEST One Co: held, so it is not counted twice"}'::jsonb,
  'Confirm holds the same rows, each with the organisation that has it');
select test.eq((current_setting('t.done')::jsonb -> 'counts' ->> 'excluded')::int, 6, 'six are left out');
select test.eq(current_setting('t.before'), '3 1100 | ledger 3 1100', 'before: the three paid documents');
select test.eq(pg_temp.sees(), '4 1105 | ledger 4 1105', 'only the new one is added: nothing counts twice');

-- the first organisation's own rows go on being updated
select test.eq(pg_temp.imp(current_setting('t.a')::uuid, jsonb_build_array(pg_temp.r(2, 'invoice', null, '9900000001', 1100))) -> 'counts' -> 'excluded',
  '0'::jsonb, 'an organisation''s own invoice is never held as somebody else''s');
select test.eq(pg_temp.sees(), '4 1205 | ledger 4 1205', 'its new amount counts');

-- a number both already have (from before this rule) can still be updated, a cancellation too
select test.as_owner();
insert into work.import_record (partner_id, batch_id, kind, invoice_ref, record_date, amount_sar, revenue_sar, fully_paid, created_by)
select current_setting('t.b')::uuid, r.batch_id, 'invoice', r.invoice_ref, r.record_date, r.amount_sar, r.revenue_sar, true, r.created_by
from work.import_record r where r.invoice_ref = '9900000001';
select test.as_person(current_setting('t.admin')::uuid);
select pg_temp.imp(current_setting('t.b')::uuid, jsonb_build_array(pg_temp.r(2, 'invoice', null, '9900000001', 1150)));
select test.eq(pg_temp.sees(), '5 2355 | ledger 5 2355', 'a row this organisation already has is updated, not held');
select pg_temp.imp(current_setting('t.b')::uuid, jsonb_build_array(pg_temp.r(2, 'invoice', null, '9900000001', 1150)
  || '{"status_text": "Cancelled", "fully_paid": false, "only_stored": true, "reason": "made up"}'));
select test.eq(pg_temp.sees(), '4 1205 | ledger 4 1205', 'the second copy, cancelled, stops counting');

select test.as_person(current_setting('t.viewer')::uuid);
select test.raises(format('select api.import_elsewhere(%L, %L::jsonb)', current_setting('t.a'), '[]'), '42501',
  'only a person who may import can ask');
