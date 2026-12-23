-- LFT-01 — Landing 67, the Finance reading screens (the fix plan of 2 Dec 2026: A6, A7, A9), on the database's side.
--   A6  the Ledger's Client ID filter: a Client ID keeps only its client's rows; text with no digit in it is refused
--       in words (it used to be read as "no filter" and answered everything); a blank box is no filter.
--   A7  "Is it counted?" for the Ledger's own view: with no filter it is exactly the table it always was; under a
--       partner, a Client ID or an invoice type it adds up what the Ledger adds up for the same view — rows recorded
--       here and imported rows alike — difference 0.
--   A9  the two import columns seeded under their raw field words are named in words; the header the import matches
--       is the export's own word, unchanged.
-- Every value is made up.
-- Sabotage: supabase/tests/sabotage/a-client-id-with-no-digit-filters-nothing.sql,
--           supabase/tests/sabotage/is-it-counted-ignores-the-partner.sql,
--           supabase/tests/sabotage/is-it-counted-ignores-the-client-id.sql,
--           supabase/tests/sabotage/is-it-counted-skips-the-imported-rows-of-the-view.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Finance Head', 'head')::text, true);
select set_config('t.v', test.person('Test Viewer', 'viewer')::text, true);
select set_config('t.d', (core.riyadh_today() - 5)::text, true);
select set_config('t.from', (core.riyadh_today() - 30)::text, true);
select set_config('t.to', core.riyadh_today()::text, true);

select test.as_person(current_setting('t.head')::uuid);
select set_config('t.pa', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Filter A Org',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
select set_config('t.pb', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Filter B Org',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
select test.as_person(current_setting('t.admin')::uuid);
select api.identifier_add(current_setting('t.pa')::uuid, 'payments_client_id', '990671', 'made up', 'prepaid');
select api.identifier_add(current_setting('t.pb')::uuid, 'payments_client_id', '990672', 'made up', 'prepaid');

-- recorded here: A paid 500 and a draft 300; B paid 900 — and one imported paid row of 400 for B
select test.as_person(current_setting('t.head')::uuid);
select api.finance_row_add('invoice', jsonb_build_object('ref', 'LFT-A1', 'kind', 'transaction', 'client_id', '990671',
  'status', 'Fully Paid', 'created_on', current_setting('t.d'), 'paid_on', current_setting('t.d'), 'total_sar', 500), 'made up: typed');
select api.finance_row_add('invoice', jsonb_build_object('ref', 'LFT-A2', 'kind', 'transaction', 'client_id', '990671',
  'status', 'Draft', 'created_on', current_setting('t.d'), 'total_sar', 300), 'made up: typed');
select api.finance_row_add('invoice', jsonb_build_object('ref', 'LFT-B1', 'kind', 'transaction', 'client_id', '990672',
  'status', 'Fully Paid', 'created_on', current_setting('t.d'), 'paid_on', current_setting('t.d'), 'total_sar', 900), 'made up: typed');
select test.act(current_setting('t.head')::uuid);
insert into work.import_batch (id, partner_id, signature, file_name, created_by)
values ('00000000-0000-4000-8000-0000000c6701', current_setting('t.pb')::uuid, 'invoice_export', 'made-up-lft.csv', current_setting('t.head')::uuid);
insert into work.import_record (partner_id, batch_id, kind, transaction_ref, invoice_ref, record_date, amount_sar, revenue_sar, fully_paid, status_text, created_by)
values (current_setting('t.pb')::uuid, '00000000-0000-4000-8000-0000000c6701', 'transaction', 'LFT-B2', 'LFT-INV-B2',
        current_setting('t.d')::date, 400, 400, true, 'Fully Paid', current_setting('t.head')::uuid);
select test.done();

create function pg_temp.ledger(p_partner uuid default null, p_client text default null, p_kind text default null) returns jsonb
language sql as $$ select api.finance_unified_ledger(current_setting('t.from')::date, current_setting('t.to')::date, p_partner, p_client, p_kind) -> 'totals' $$;
create function pg_temp.counted(p_partner uuid default null, p_client text default null, p_kind text default null) returns jsonb
language sql as $$ select api.finance_counted_by_month_filtered(current_setting('t.from')::date, current_setting('t.to')::date, p_partner, p_client, p_kind) $$;
-- one figure of the table, added over its months
create function pg_temp.added(p_table jsonb, p_key text) returns numeric language sql as
$$ select coalesce(sum((m ->> p_key)::numeric), 0) from pg_catalog.jsonb_array_elements(p_table -> 'months') m $$;
grant execute on function pg_temp.ledger(uuid, text, text), pg_temp.counted(uuid, text, text), pg_temp.added(jsonb, text) to public;

select test.as_person(current_setting('t.head')::uuid);
-- ---------------------------------------------------------------- A6: the Client ID filter
select test.eq((pg_temp.ledger() ->> 'revenue')::numeric, 1800.00, 'with no filter the Ledger adds up every counted row: 500 + 900 + 400');
select test.eq((pg_temp.ledger(null, '990671') ->> 'revenue')::numeric, 500.00, 'a Client ID keeps only its client''s rows');
select test.eq((pg_temp.ledger(null, '990671') ->> 'units')::int, 1, 'one counted row under that Client ID');
select test.eq((pg_temp.ledger(null, ' 990672 ') ->> 'revenue')::numeric, 1300.00,
  'the other Client ID keeps its own — the row recorded here and the imported one');
select test.eq((pg_temp.ledger(null, '   ') ->> 'revenue')::numeric, 1800.00, 'a blank box is no filter');
select test.raises(format($$select api.finance_unified_ledger(%L, %L, null, 'abc')$$, current_setting('t.from'), current_setting('t.to')),
  'P0001', 'a Client ID with no digit in it is refused, never read as no filter', 'finance.client_id_not_a_number');
select test.eq((pg_temp.ledger(null, '555000111') ->> 'units')::int, 0, 'a number nobody holds answers no rows');

-- ---------------------------------------------------------------- A7: "Is it counted?" follows the view
select test.eq(pg_temp.counted(), api.finance_counted_by_month(current_setting('t.from')::date, current_setting('t.to')::date),
  'with no filter it is exactly the table it always was');
select test.eq(pg_temp.added(pg_temp.counted(current_setting('t.pa')::uuid), 'counted_revenue'),
  (pg_temp.ledger(current_setting('t.pa')::uuid) ->> 'revenue')::numeric,
  'under a partner it adds up what the Ledger adds up for that partner: difference 0');
select test.eq(pg_temp.added(pg_temp.counted(current_setting('t.pa')::uuid), 'counted_revenue'), 500.00, 'which is 500');
select test.eq(pg_temp.added(pg_temp.counted(current_setting('t.pa')::uuid), 'not_paid_units'), 1::numeric,
  'and it lists that partner''s draft as not fully paid');
select test.eq(pg_temp.added(pg_temp.counted(current_setting('t.pa')::uuid), 'not_paid_revenue'), 300.00, 'with its 300');
select test.eq(pg_temp.added(pg_temp.counted(null, '990672'), 'counted_revenue'),
  (pg_temp.ledger(null, '990672') ->> 'revenue')::numeric,
  'under a Client ID it adds up what the Ledger adds up for that Client ID: difference 0');
select test.eq(pg_temp.added(pg_temp.counted(null, '990672'), 'counted_revenue'), 1300.00,
  'the imported row of that client is in it: 900 + 400');
select test.eq(pg_temp.added(pg_temp.counted(null, '990672'), 'counted_units'), 2::numeric, 'two counted rows');
select test.eq(pg_temp.added(pg_temp.counted(null, null, 'standalone'), 'counted_revenue'),
  (pg_temp.ledger(null, null, 'standalone') ->> 'revenue')::numeric,
  'under an invoice type it adds up what the Ledger adds up for that type');
select test.eq(pg_temp.added(pg_temp.counted(null, null, 'transaction'), 'counted_revenue'), 1800.00, 'every row here is a transaction');
select test.eq(jsonb_array_length(pg_temp.counted(current_setting('t.pa')::uuid) -> 'years'), 1, 'the year row is the filtered months'' own');
select test.eq((pg_temp.counted(current_setting('t.pa')::uuid) -> 'years' -> 0 ->> 'counted_revenue')::numeric, 500.00, 'and adds up to the same 500');
select test.raises(format($$select api.finance_counted_by_month_filtered(%L, %L, null, 'abc')$$, current_setting('t.from'), current_setting('t.to')),
  'P0001', 'here too a Client ID with no digit is refused', 'finance.client_id_not_a_number');
select test.raises(format($$select api.finance_counted_by_month_filtered(%L, %L, null, null, 'weekly')$$, current_setting('t.from'), current_setting('t.to')),
  'P0001', 'an invoice type that is not one is refused');
select test.raises(format($$select api.finance_counted_by_month_filtered(%L, %L)$$, current_setting('t.to'), current_setting('t.from')),
  'P0001', 'a period that ends before it starts is refused');
-- View reads it; a person with no level on Finance does not
select test.as_person(current_setting('t.v')::uuid);
select test.runs(format($$select api.finance_counted_by_month_filtered(%L, %L)$$, current_setting('t.from'), current_setting('t.to')), 'View reads the table');
select test.as_owner();
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.v')::uuid, 'finance', 'none', 'made up: no Finance');
select test.as_person(current_setting('t.v')::uuid);
select test.raises(format($$select api.finance_counted_by_month_filtered(%L, %L)$$, current_setting('t.from'), current_setting('t.to')),
  '42501', 'a person with no level on Finance reads none of it');

-- ---------------------------------------------------------------- A9: the two import columns are named in words
select test.as_owner();
select test.eq((select array_agg(m.name_en order by m.key) from finance.import_map m where m.key in ('inv_consolidated_ref', 'inv_is_consolidated')),
  array['Monthly invoice no.', 'Monthly invoice (yes or no)'], 'the two columns read as words in Settings');
select test.eq((select array_agg(m.header order by m.key) from finance.import_map m where m.key in ('inv_consolidated_ref', 'inv_is_consolidated')),
  array['consolidated_proforma_id', 'is_consolidated'], 'the header the import matches is still the export''s own word');
select test.eq((select count(*)::int from finance.import_map m where m.deleted_at is null and m.name_en ~ '^[a-z]+(_[a-z]+)+$'), 0,
  'no import column is named by a raw field word');
