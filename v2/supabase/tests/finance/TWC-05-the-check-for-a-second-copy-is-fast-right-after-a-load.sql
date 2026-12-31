-- TWC-05 — the check that nothing counts twice, which every Undo of a Finance entry asks twice over the whole company, stays
-- far inside the 8 seconds the app is given right after thousands of sales were loaded, when the database does not know yet
-- how many there are, and also when it was last counted while nearly empty (V830, V887); and it still finds the one that
-- counts twice. Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-check-for-a-second-copy-compares-all-with-all.sql,
-- the-check-for-a-second-copy-trusts-an-old-count.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.b', api.partner_create('{"trade_name_en": "TEST Two Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.batch', api.import_batch_start(current_setting('t.a')::uuid, 'invoice_export', 'made-up.csv') ->> 'id', true);
select test.as_owner();
create function pg_temp.sales() returns void language sql as $$
insert into work.import_record (partner_id, batch_id, kind, invoice_ref, record_date, amount_sar, revenue_sar, fully_paid, created_by)
select current_setting('t.a')::uuid, current_setting('t.batch')::uuid, 'invoice', (9900000000 + i)::text, date '2026-01-01' + i % 300, 10, 10, true,
       current_setting('t.admin')::uuid
from generate_series(1, 12000) i;
$$;
-- the count was last taken while the table held room for them and not one sale
do $$ begin perform pg_temp.sales(); raise exception 'taken back'; exception when raise_exception then null; end $$;
analyze work.import_record;
select test.ok((select reltuples < 100 and relpages > 100 from pg_class where oid = 'work.import_record'::regclass),
  'the database believes the table is nearly empty');
select pg_temp.sales();
set local statement_timeout = '4s';
select test.eq(finance.twice_now(), '{}'::text[], '12,000 sales, each once: nothing is named, and in time');
select finance.refuse_twice('{}');
set local statement_timeout = '30s';
insert into work.import_record (partner_id, batch_id, kind, transaction_ref, record_date, amount_sar, revenue_sar, fully_paid, created_by)
values (current_setting('t.b')::uuid, current_setting('t.batch')::uuid, 'transaction', '9900000007', '2026-10-05', 10, 10, true, current_setting('t.admin')::uuid);
set local statement_timeout = '4s';
select test.eq(cardinality(finance.twice_now()), 2, 'a transaction under one organisation and its invoice under another are named, each beside the other');
select test.raises($$select finance.refuse_twice('{}')$$, 'P0001', 'and that is refused', 'finance.row_counts_elsewhere');
