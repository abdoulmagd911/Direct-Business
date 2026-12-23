-- FEI-01 — Landing 63, Finance entry integrity (the fix plan of 2 Dec 2026, A1–A4), on the database's side.
--   A1  an amount typed by hand on an invoice, a line or an expense is never below zero — added or edited — and
--       nothing of a refused entry is kept; the setting finance.entry_negative_amounts opens it, and only it does.
--   A2  an invoice's card answers its expenses beside it: the approved part (its cost) apart from the part still
--       waiting — and the invoice's total is the total, never the total plus an expense.
--   A3  the partner picked while typing: an invoice whose clues are that partner's is simply under it; one whose
--       clues match nothing is pinned to it (Full on Finance) and Undo lets the pin go; one whose clues are another
--       partner's is refused, naming that partner; a partner's Client IDs are answered for the form to offer.
--   A4  the card says who may change the invoice, by the doors' own rule: Full, or Own and the client is theirs;
--       never a monthly invoice; an edit and a removal through the row door show in the card, and Undo restores.
-- Every value is made up.
-- Sabotage: supabase/tests/sabotage/a-negative-price-is-kept-as-a-real-invoice.sql,
--           supabase/tests/sabotage/the-negative-setting-is-not-asked.sql,
--           supabase/tests/sabotage/an-expense-waiting-is-added-to-the-cost.sql,
--           supabase/tests/sabotage/a-picked-partner-is-overruled-in-silence.sql,
--           supabase/tests/sabotage/the-card-lets-anyone-edit.sql,
--           supabase/tests/sabotage/own-reads-any-partners-client-ids.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Finance Head', 'head')::text, true);
select set_config('t.a', test.person('Test Member A', 'member')::text, true);
select set_config('t.v', test.person('Test Viewer', 'viewer')::text, true);
select set_config('t.d', (core.riyadh_today() - 5)::text, true);

-- two partners, each with its Client ID; A's Client side is Member A's
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.pa', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Entry A Org',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate', 'owner_id', current_setting('t.a'))))) ->> 'id', true);
select set_config('t.pb', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Entry B Org',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
select test.as_person(current_setting('t.admin')::uuid);
select api.identifier_add(current_setting('t.pa')::uuid, 'payments_client_id', '990631', 'made up', 'prepaid');
select api.identifier_add(current_setting('t.pa')::uuid, 'payments_client_id', '990633', 'made up', 'postpaid');
select api.identifier_add(current_setting('t.pb')::uuid, 'payments_client_id', '990632', 'made up', 'prepaid');

-- ---------------------------------------------------------------- A1: never below zero
select test.as_person(current_setting('t.head')::uuid);
select test.eq(api.finance_entry_rules(), jsonb_build_object('negative_amounts', false),
  'the form is told the rule: an amount below zero is not allowed to start with');
select test.raises(format($$select api.finance_row_add('invoice', jsonb_build_object('ref', 'FEI-NEG', 'kind', 'transaction',
  'status', 'Fully Paid', 'created_on', %L, 'total_sar', -500), 'made up')$$, current_setting('t.d')),
  'P0001', 'an invoice with a total below zero is refused', 'finance.amount_negative');
select test.as_owner();
select test.eq((select count(*)::int from finance.invoice where ref = 'FEI-NEG'), 0, 'and nothing of it is kept');

select test.as_person(current_setting('t.head')::uuid);
select set_config('t.i1', api.finance_row_add('invoice', jsonb_build_object('ref', 'FEI-1', 'kind', 'transaction',
  'client_id', '990631', 'customer_name', 'Made Up Entry A Org', 'status', 'Fully Paid',
  'created_on', current_setting('t.d'), 'total_sar', 500), 'made up: typed') ->> 'id', true);
select test.raises(format($$select api.finance_row_add('invoice_line', jsonb_build_object('invoice_id', %L,
  'name', 'Made-up line', 'qty', 1, 'unit_price', -500, 'total_sar', -500), 'made up')$$, current_setting('t.i1')),
  'P0001', 'a line with a price below zero is refused', 'finance.amount_negative');
select test.raises(format($$select api.finance_row_add('invoice_line', jsonb_build_object('invoice_id', %L,
  'name', 'Made-up line', 'qty', -1, 'unit_price', 500, 'total_sar', 500), 'made up')$$, current_setting('t.i1')),
  'P0001', 'a line with a quantity below zero is refused', 'finance.amount_negative');
select test.raises(format($$select api.finance_row_add('expense_line', jsonb_build_object('invoice_id', %L,
  'expense_type', 'Hotel', 'status', 'Approved', 'amount_sar', -200), 'made up')$$, current_setting('t.i1')),
  'P0001', 'an expense below zero is refused', 'finance.amount_negative');
select test.raises(format($$select api.finance_row_edit('invoice', %L, '{"total_sar": -1}', 1, 'made up')$$, current_setting('t.i1')),
  'P0001', 'an edit to a total below zero is refused', 'finance.amount_negative');
select test.as_owner();
select test.eq((select total_sar from finance.invoice where id = current_setting('t.i1')::uuid), 500.00,
  'and the invoice keeps the total it had');
select test.eq((select count(*)::int from finance.invoice_line where invoice_id = current_setting('t.i1')::uuid)
             + (select count(*)::int from finance.expense_line where invoice_id = current_setting('t.i1')::uuid), 0,
  'no refused line or expense was kept');
-- zero is an amount; only below zero is refused
select test.as_person(current_setting('t.head')::uuid);
select test.runs(format($$select api.finance_row_add('invoice_line', jsonb_build_object('invoice_id', %L,
  'name', 'Made-up free line', 'qty', 1, 'unit_price', 0, 'total_sar', 0), 'made up')$$, current_setting('t.i1')),
  'a line at zero is kept');
-- the setting opens it, and only the setting
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('finance.entry_negative_amounts', null, 'true', null, 'made up: credit notes typed for a test');
select test.as_person(current_setting('t.head')::uuid);
select test.eq(api.finance_entry_rules() ->> 'negative_amounts', 'true', 'the setting turned on is what the form is told');
select set_config('t.neg', api.finance_row_add('invoice', jsonb_build_object('ref', 'FEI-NEG-OK', 'kind', 'transaction',
  'status', 'Draft', 'created_on', current_setting('t.d'), 'total_sar', -500), 'made up: allowed by the setting') ->> 'id', true);
select test.ok(current_setting('t.neg') <> '', 'with the setting on, an amount below zero is kept');
select api.finance_rows_remove('invoice', array[current_setting('t.neg')::uuid], 'made up: taken away again');
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('finance.entry_negative_amounts', null, 'false', null, 'made up: off again');
select test.as_person(current_setting('t.head')::uuid);
select test.raises(format($$select api.finance_row_edit('invoice', %L, '{"total_sar": -1}', 1, 'made up')$$, current_setting('t.i1')),
  'P0001', 'turned off again, it is refused again', 'finance.amount_negative');

-- ---------------------------------------------------------------- A2: the expenses beside the invoice, never in its total
select api.finance_row_add('expense_line', jsonb_build_object('invoice_id', current_setting('t.i1'),
  'expense_type', 'Hotel', 'status', 'Approved', 'amount_sar', 200, 'merchant', 'Made Up Supplier'), 'made up: typed');
select api.finance_row_add('expense_line', jsonb_build_object('invoice_id', current_setting('t.i1'),
  'expense_type', 'Visa', 'status', 'Pending', 'amount_sar', 50), 'made up: typed');
create function pg_temp.card(p_id text) returns jsonb language sql as $$ select api.finance_invoice_card(p_id::uuid) $$;
grant execute on function pg_temp.card(text) to public;
select test.eq((pg_temp.card(current_setting('t.i1')) ->> 'total_sar')::numeric, 500.00,
  'the invoice''s total is its total: an expense of 200 is never added to it');
select test.eq((pg_temp.card(current_setting('t.i1')) -> 'sums' ->> 'approved_sar')::numeric, 200.00,
  'the approved expense is its cost, shown beside it');
select test.eq((pg_temp.card(current_setting('t.i1')) -> 'sums' ->> 'waiting_sar')::numeric, 50.00,
  'the expense still waiting is shown apart, in no cost');
select test.eq((pg_temp.card(current_setting('t.i1')) -> 'sums' ->> 'expense_count')::int, 2, 'both expenses are listed');
select test.eq(jsonb_array_length(pg_temp.card(current_setting('t.i1')) -> 'expenses'), 2, 'each with its own row');
select test.eq((select u.cost from api.finance_period_units(current_setting('t.d')::date, current_setting('t.d')::date) u
                where u.ref = 'FEI-1'), 200.00,
  'the card''s cost is the cost the figures count: the approved 200');
select test.eq((select u.revenue from api.finance_period_units(current_setting('t.d')::date, current_setting('t.d')::date) u
                where u.ref = 'FEI-1'), 500.00,
  'and its revenue is 500, not 700');

-- ---------------------------------------------------------------- A3: the partner picked
select test.eq(api.finance_partner_client_ids(current_setting('t.pa')::uuid),
  jsonb_build_array(jsonb_build_object('value', '990633', 'subkind', 'postpaid'),
                    jsonb_build_object('value', '990631', 'subkind', 'prepaid')),
  'a picked partner''s Client IDs are answered for the form to offer');
select test.eq(pg_temp.card(current_setting('t.i1')) -> 'partner' ->> 'id', current_setting('t.pa'),
  'an invoice typed with a partner''s Client ID is under that partner');
select test.eq(api.finance_invoice_partner_pick(current_setting('t.i1')::uuid, current_setting('t.pa')::uuid, 'made up: picked'),
  jsonb_build_object('partner_id', current_setting('t.pa'), 'by', 'client_id', 'pinned', false, 'request_id', null),
  'picking the partner its clues already name changes nothing');
select test.raises(format($$select api.finance_invoice_partner_pick(%L, %L, 'made up: picked')$$,
  current_setting('t.i1'), current_setting('t.pb')), 'P0001',
  'picking another partner than the one its Client ID names is refused', 'finance.partner_differs');
-- a customer typed as words only: no clue matches, so it is under no partner until one is picked
select set_config('t.i2', api.finance_row_add('invoice', jsonb_build_object('ref', 'FEI-2', 'kind', 'transaction',
  'customer_name', 'Made Up Words Only Customer', 'status', 'Draft', 'created_on', current_setting('t.d'),
  'total_sar', 300), 'made up: typed') ->> 'id', true);
select test.eq(pg_temp.card(current_setting('t.i2')) -> 'partner', 'null'::jsonb,
  'an invoice with only a typed name is under no partner');
select test.eq(pg_temp.card(current_setting('t.i2')) ->> 'customer_name', 'Made Up Words Only Customer',
  'and the name typed is kept as typed');
select set_config('t.pick', api.finance_invoice_partner_pick(current_setting('t.i2')::uuid, current_setting('t.pb')::uuid, 'made up: picked')::text, true);
select test.eq((current_setting('t.pick')::jsonb ->> 'pinned')::boolean, true, 'picking a partner for it pins it there');
select test.eq(pg_temp.card(current_setting('t.i2')) -> 'partner' ->> 'id', current_setting('t.pb'),
  'and the invoice is now under the partner picked');
select test.eq(pg_temp.card(current_setting('t.i2')) -> 'match' ->> 'level', 'pin', 'by a pin, said as such');
select api.undo((current_setting('t.pick')::jsonb ->> 'request_id')::uuid);
select test.eq(pg_temp.card(current_setting('t.i2')) -> 'partner', 'null'::jsonb, 'Undo lets the pin go');
select test.raises(format($$select api.finance_invoice_partner_pick(%L, %L, 'made up')$$, current_setting('t.i2'), gen_random_uuid()),
  'P0002', 'a partner that is not there is not found');

-- ---------------------------------------------------------------- A4: who may change it, and the change shows
select test.eq((pg_temp.card(current_setting('t.i1')) ->> 'may_edit')::boolean, true, 'Full on Finance may change the invoice');
-- Own: their own client's invoice, never a colleague's, never one under no partner
select test.as_person(current_setting('t.a')::uuid);
select test.eq((pg_temp.card(current_setting('t.i1')) ->> 'may_edit')::boolean, true,
  'Own may change an invoice of a client that is theirs');
select test.eq((pg_temp.card(current_setting('t.i2')) ->> 'may_edit')::boolean, false,
  'and not one under no partner');
select test.raises(format($$select api.finance_invoice_partner_pick(%L, %L, 'made up')$$, current_setting('t.i2'), current_setting('t.pa')),
  '42501', 'Own does not pin an invoice to a partner');
select test.eq(jsonb_array_length(api.finance_partner_client_ids(current_setting('t.pa')::uuid)), 2,
  'Own reads the Client IDs of a client that is theirs, for the form');
select test.eq(api.finance_partner_client_ids(current_setting('t.pb')::uuid), '[]'::jsonb,
  'and none of a colleague''s client');
-- View reads the card and changes nothing
select test.as_person(current_setting('t.v')::uuid);
select test.eq((pg_temp.card(current_setting('t.i1')) ->> 'may_edit')::boolean, false, 'View reads the card and may not change it');
select test.raises(format($$select api.finance_partner_client_ids(%L)$$, current_setting('t.pa')), '42501',
  'View is not offered the form''s Client IDs');
select test.raises($$select api.finance_entry_rules()$$, '42501', 'nor the form''s rules');
-- a monthly invoice is changed at its transactions
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.bill', api.finance_row_add('invoice', jsonb_build_object('ref', 'FEI-BILL', 'kind', 'billing',
  'client_id', '990632', 'status', 'Draft', 'created_on', current_setting('t.d'), 'total_sar', 900), 'made up: typed') ->> 'id', true);
select test.eq((pg_temp.card(current_setting('t.bill')) ->> 'may_edit')::boolean, false,
  'a monthly invoice is not offered for editing');
-- an edit and a removal through the row door, with the card's own version
select set_config('t.edit', api.finance_row_edit('invoice', current_setting('t.i1')::uuid, '{"total_sar": 650, "paid_on": null}',
  (pg_temp.card(current_setting('t.i1')) ->> 'version')::int, 'made up: corrected')::text, true);
select test.eq((pg_temp.card(current_setting('t.i1')) ->> 'total_sar')::numeric, 650.00, 'an edit shows in the card');
select test.raises(format($$select api.finance_row_edit('invoice', %L, '{"total_sar": 700}', 1, 'made up: stale')$$, current_setting('t.i1')),
  'P0001', 'an edit from a stale copy is refused', 'common.conflict');
select set_config('t.gone', api.finance_rows_remove('invoice', array[current_setting('t.i1')::uuid], 'made up: typed twice')::text, true);
select test.raises(format($$select api.finance_invoice_card(%L)$$, current_setting('t.i1')), 'P0002',
  'a removed invoice has no card');
select test.eq((select count(*)::int from api.finance_period_units(current_setting('t.d')::date, current_setting('t.d')::date) u
                where u.ref = 'FEI-1'), 0, 'and it is in no figure');
select api.undo((current_setting('t.gone')::jsonb ->> 'request_id')::uuid);
select test.eq((pg_temp.card(current_setting('t.i1')) ->> 'total_sar')::numeric, 650.00, 'Undo brings the removed invoice back as it was');
select test.raises(format($$select api.finance_invoice_card(%L)$$, gen_random_uuid()), 'P0002', 'an invoice that is not there is not found');
