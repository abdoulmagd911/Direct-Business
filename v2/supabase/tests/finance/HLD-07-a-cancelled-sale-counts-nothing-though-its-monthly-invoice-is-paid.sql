-- HLD-07 — a sale recorded here that is cancelled or void counts nothing, though the monthly invoice that bills it is paid
-- (V896, V543, V549); what that invoice then adds to its sales that are left is listed in Checks; a month closed before the
-- cancellation keeps the sale and says it as a late change; and one cancelled before it is never "paid late". Every value is
-- made up. When the cancelled sale was also imported and is paid there, that one counts, and Checks says it once (V811).
-- Sabotages: supabase/tests/sabotage/a-cancelled-sale-counts-by-its-monthly-invoice.sql,
-- the-part-of-a-cancelled-sale-is-not-said.sql, a-sale-a-closed-month-kept-is-listed-as-lost.sql,
-- a-cancelled-sale-whose-imported-copy-counts-is-said-twice.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.file(h int, m text, rows jsonb) returns void language sql as $$
  select api.finance_import('invoices', (select jsonb_agg(jsonb_build_object('ref', r ->> 0, 'total_sar', (r ->> 1)::int, 'status', r ->> 2,
      'created_on', m || '-05', 'client_id', '990596', 'is_consolidated', r ->> 3 is null)
      || case when r ->> 3 is null then '{}' else jsonb_build_object('consolidated_ref', r ->> 3) end)
    from jsonb_array_elements(rows) r), now() - make_interval(hours => h)) $$;
create function pg_temp.sees(m text) returns text language sql as $$
  select concat_ws(' ', (p ->> 'units')::int, trunc((p ->> 'revenue')::numeric),
    (select string_agg(concat_ws(' ', r ->> 'reason', r ->> 'source', r ->> 'number', trunc((r ->> 'amount')::numeric)), ', ' order by r ->> 'number')
     from jsonb_array_elements(api.finance_held_rows((m || '-01')::date, (m || '-28')::date) -> 'rows') r))
  from api.finance_period((m || '-01')::date, (m || '-28')::date) p $$;
create function pg_temp.late() returns jsonb language sql as $$
  select jsonb_object_agg(l ->> 'ref', concat_ws(' ', l ->> 'change', trunc((l ->> 'revenue_change')::numeric)))
  from jsonb_array_elements(api.finance_closed_months()) m, jsonb_array_elements(m -> 'late_changes') l $$;
grant execute on function pg_temp.file(int, text, jsonb), pg_temp.sees(text), pg_temp.late() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create('{"trade_name_en": "TEST Monthly Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.p')::uuid, 'payments_client_id', '990596', 'made up', 'postpaid');

savepoint one;
select pg_temp.file(9, '2026-07', '[["BB", 200, "Fully Paid", null], ["S1", 120, "Published", "BB"], ["S2", 80, "Cancelled", "BB"]]');
select test.eq(pg_temp.sees('2026-07'), '1 120 billing_over manual BB 80', 'a cancelled sale counts nothing, and what its invoice adds is said');
rollback to one;
select pg_temp.file(9, '2026-07', '[["BB", 200, "Fully Paid", null], ["S1", 120, "Fully Paid", "BB"], ["S2", 80, "Void", "BB"]]');
select test.eq(pg_temp.sees('2026-07'), '1 120 billing_over manual BB 80', 'a void one is the same');
rollback to one;
select pg_temp.file(9, '2026-07', '[["BB", 120, "Fully Paid", null], ["S1", 120, "Published", "BB"], ["S2", 80, "Cancelled", "BB"]]');
select test.eq(pg_temp.sees('2026-07'), '1 120', 'an invoice of exactly the sales that are left has nothing to say');
rollback to one;
select pg_temp.file(9, '2026-07', '[["BB", 230, "Fully Paid", null], ["S1", 120, "Published", "BB"], ["S2", 80, "Cancelled", "BB"]]');
select test.eq(pg_temp.sees('2026-07'), '2 150 billing_over manual BB 80', 'its fee of 30 counts as before, and only the cancelled part is said');
rollback to one;
select pg_temp.file(9, '2026-07', '[["BB", 200, "Published", null], ["S1", 120, "Published", "BB"], ["S2", 80, "Cancelled", "BB"]]');
select test.eq(pg_temp.sees('2026-07'), '0 0', 'not paid yet: nothing counts and nothing is said');
rollback to one;

select pg_temp.file(9, '2026-07', '[["9900000009", 200, "Fully Paid", null], ["9900000001", 120, "Published", "9900000009"], ["9900000002", 80, "Cancelled", "9900000009"]]');
select api.import_apply((api.import_batch_start(current_setting('t.p')::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid,
  '[{"row_no": 2, "kind": "invoice", "invoice_ref": "9900000002", "record_date": "2026-07-05", "amount": 80, "wallet_topup": 0, "status_text": "Fully Paid", "fully_paid": true}]');
select test.eq(pg_temp.sees('2026-07'), '2 200 cancelled_here import 9900000002 80', 'its imported copy is paid and counts, and is said once');
rollback to one;

-- closed while both counted, then one is cancelled
select pg_temp.file(9, '2026-07', '[["BB", 200, "Fully Paid", null], ["S1", 120, "Published", "BB"], ["S2", 80, "Published", "BB"]]');
-- closed while nothing was paid, one of them cancelled already
select pg_temp.file(8, '2026-08', '[["CC", 200, "Published", null], ["S3", 120, "Published", "CC"], ["S4", 80, "Cancelled", "CC"]]');
select test.eq(pg_temp.sees('2026-07'), '2 200', 'paid with their monthly invoice, both count');
select api.finance_month_close('2026-07-01', 'made up'), api.finance_month_close('2026-08-01', 'made up');
select pg_temp.file(7, '2026-07', '[["BB", 200, "Fully Paid", null], ["S1", 120, "Published", "BB"], ["S2", 80, "Cancelled", "BB"]]');
select pg_temp.file(6, '2026-08', '[["CC", 200, "Fully Paid", null], ["S3", 120, "Published", "CC"], ["S4", 80, "Cancelled", "CC"]]');
select test.eq(pg_temp.sees('2026-07'), '2 200', 'the closed month keeps the sale cancelled later, and nothing of it is missing');
select test.eq(pg_temp.late(), '{"S2": "dropped -80", "S3": "late_paid 120"}'::jsonb, 'the late changes say the cancellation, and only the sale that was paid');
