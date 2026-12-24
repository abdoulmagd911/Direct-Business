-- ACH-19 — an invoice row linked to an achievement keeps earning when the transaction list brings the same sale, and once
-- when both rows are linked (Landing 92 on V549). Every value is made up.
-- Sabotages: supabase/tests/sabotage/{a-linked-sale-is-lost-when-the-list-names-it,
-- a-linked-sale-is-lost-when-recorded-unpaid}.sql.
select set_config('v2.test_now', '2026-11-25 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.own', test.person('Test Member', 'member')::text, true);
create function pg_temp.imp(sig text, rows jsonb) returns jsonb language sql as $$
  select api.import_apply((api.import_batch_start(current_setting('t.p')::uuid, sig, 'made-up.csv') ->> 'id')::uuid, rows) $$;
create function pg_temp.link(ref text) returns jsonb language sql as $$
  select api.achievement_invoice_add(current_setting('t.a')::uuid, f ->> 'source', (f ->> 'invoice_id')::uuid)
  from (select api.finance_search(ref) -> 0 as f) x $$;
create function pg_temp.beside() returns int language sql as $$
  select (x ->> 'revenue')::numeric::int from jsonb_array_elements(api.kpi_linked_revenue()) x limit 1 $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.link(text), pg_temp.beside() to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.plan', api.plan_open(test.department('commercial'), 2026) ->> 'id', true);
select api.plan_set_status(current_setting('t.plan')::uuid, 'active', (api.plan(current_setting('t.plan')::uuid) ->> 'version')::int);
select set_config('t.p', api.partner_create('{"trade_name_en": "TEST Linked Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.p')::uuid, 'payments_client_id', '990771', 'made up', 'postpaid');
select test.as_person(current_setting('t.own')::uuid);
select set_config('t.a', api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix", "happened_on": "2026-11-10"}') ->> 'id', true);
select test.as_person(current_setting('t.admin')::uuid);

select pg_temp.imp('invoice_export', '[
  {"row_no": 2, "kind": "invoice", "invoice_ref": "9900000801", "record_date": "2026-11-05", "amount": 600, "wallet_topup": 0, "status_text": "Fully Paid", "fully_paid": true},
  {"row_no": 3, "kind": "invoice", "invoice_ref": "9900000802", "record_date": "2026-11-06", "amount": 400, "wallet_topup": 0, "status_text": "Fully Paid", "fully_paid": true},
  {"row_no": 4, "kind": "invoice", "invoice_ref": "9900000809", "record_date": "2026-11-20", "amount": 1000, "wallet_topup": 0, "status_text": "Fully Paid", "fully_paid": true}]');
select pg_temp.link('9900000801');
select test.eq(pg_temp.beside(), 600, 'the invoice row earns its sale');
select pg_temp.imp('corporate_transaction_list', '[
  {"row_no": 2, "kind": "transaction", "transaction_ref": "9900000801", "invoice_ref": "9900000809", "record_date": "2026-11-05", "amount": 600},
  {"row_no": 3, "kind": "transaction", "transaction_ref": "9900000802", "invoice_ref": "9900000809", "record_date": "2026-11-06", "amount": 400}]');
select test.eq(pg_temp.beside(), 600, 'when the list names it, the sale still earns, once');
select test.as_owner();
insert into perf.achievement_invoice (achievement_id, import_record_id)
select current_setting('t.a')::uuid, r.id from work.import_record r
where r.transaction_ref = '9900000801' and r.deleted_at is null;
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(pg_temp.beside(), 600, 'linked by both rows it is one sale');

-- the same sale recorded here as well (V784): the achievement earns what Finance counts, whichever of the two that is
create function pg_temp.rec(ref text, st text, amount numeric) returns jsonb language sql as $$
  select api.finance_row_add('invoice', jsonb_build_object('ref', ref, 'kind', 'transaction', 'status', st,
    'client_id', '990771', 'created_on', '2026-11-05', 'total_sar', amount), 'made up') $$;
create function pg_temp.finance() returns int language sql as $$
  select (api.finance_period('2026-11-01', '2026-11-30') ->> 'revenue')::numeric::int $$;
grant execute on function pg_temp.rec(text, text, numeric), pg_temp.finance() to public;
select pg_temp.link('9900000802');
select test.eq(pg_temp.beside(), 1000, 'a sale linked by the list''s own row earns too');
select set_config('t.r', pg_temp.rec('9900000802', 'Pending', 450) ->> 'request_id', true);
select test.eq(pg_temp.finance(), 1000, 'recorded and not paid: Finance still counts the imported sale');
select test.eq(pg_temp.beside(), 1000, 'and so does the achievement');
select api.undo(current_setting('t.r')::uuid);
select pg_temp.rec('9900000802', 'Fully Paid', 450);
select test.eq(pg_temp.finance(), 1050, 'recorded and paid: Finance counts the one recorded here');
select test.eq(pg_temp.beside(), 1050, 'and so does the achievement, once');
