-- TWC-05 — the check that nothing counts twice, which every Undo of a Finance entry asks twice over the whole company, stays
-- far inside the 8 seconds the app is given right after thousands of sales were loaded, when the database does not know yet
-- how many there are (V830); and it still finds the one that counts twice. Every value is made up.
-- Sabotage: supabase/tests/sabotage/the-check-for-a-second-copy-compares-all-with-all.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.b', api.partner_create('{"trade_name_en": "TEST Two Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.batch', api.import_batch_start(current_setting('t.a')::uuid, 'invoice_export', 'made-up.csv') ->> 'id', true);
select test.as_owner();
insert into work.import_record (partner_id, batch_id, kind, invoice_ref, record_date, amount_sar, revenue_sar, fully_paid, created_by)
select current_setting('t.a')::uuid, current_setting('t.batch')::uuid, 'invoice', (9900000000 + i)::text, date '2026-01-01' + i % 300, 10, 10, true,
       current_setting('t.admin')::uuid
from generate_series(1, 12000) i;
set local statement_timeout = '4s';
select test.eq(finance.twice_now(), '{}'::text[], '12,000 sales, each once: nothing is named, and in time');
select finance.refuse_twice('{}');
set local statement_timeout = '30s';
insert into work.import_record (partner_id, batch_id, kind, transaction_ref, record_date, amount_sar, revenue_sar, fully_paid, created_by)
values (current_setting('t.b')::uuid, current_setting('t.batch')::uuid, 'transaction', '9900000007', '2026-10-05', 10, 10, true, current_setting('t.admin')::uuid);
set local statement_timeout = '4s';
select test.eq(cardinality(finance.twice_now()), 2, 'a transaction under one organisation and its invoice under another are named, each beside the other');
select test.raises($$select finance.refuse_twice('{}')$$, 'P0001', 'and that is refused', 'finance.row_counts_elsewhere');
