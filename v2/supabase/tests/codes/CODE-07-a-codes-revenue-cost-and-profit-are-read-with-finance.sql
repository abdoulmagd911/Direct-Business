-- CODE-07 — the Discount codes page shows a code's revenue, cost and profit to a reader of Finance only (V843; as V458 and
-- V718 say of a report). Without Finance the three are empty on the list, on the code's page, on each of its invoices and
-- in the companies view; the code, its days, its terms, its discount and its invoices are read as before.
-- Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-codes-page-tells-its-money-without-finance.sql,
--            the-codes-list-tells-its-money-without-finance.sql, the-companies-view-tells-its-money-without-finance.sql,
--            a-codes-money-is-hidden-from-everyone.sql.
select set_config('t.head', test.person('Test Codes Head', 'head')::text, true);
select set_config('t.with', test.person('Test Codes Reader', 'member')::text, true);
select set_config('t.without', test.person('Test Codes Without Finance', 'member')::text, true);
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.with')::uuid, 'finance', 'view', 'made up: reads Finance'),
       (current_setting('t.without')::uuid, 'finance', 'none', 'made up: no Finance');
select set_config('t.d', (core.riyadh_today() - 5)::text, true);

select test.as_person(current_setting('t.head')::uuid);
select set_config('t.p', api.partner_create('{"trade_name_en": "Made Up Money Co",
  "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.code', api.identifier_add(current_setting('t.p')::uuid, 'discount_code', 'MADEUPMONEY',
  'made up') ->> 'id', true);
select set_config('t.inv', api.finance_row_add('invoice', jsonb_build_object('ref', '9907700001', 'kind', 'transaction',
  'status', 'Fully Paid', 'created_on', current_setting('t.d'), 'total_sar', 7331, 'customer_name', 'Made Up Money Co'), 'made up') ->> 'id', true);
select api.finance_row_add('expense_line', jsonb_build_object('invoice_id', current_setting('t.inv'), 'expense_type', 'Hotel', 'amount_sar', 6113, 'status', 'Approved'), 'made up');
select api.code_use_add(current_setting('t.code')::uuid, '9907700001', 40, 'manual', null, 'made up: by phone');
select api.codes_attribution_add(current_setting('t.code')::uuid, current_setting('t.p')::uuid, 'made up: their campaign');

create function pg_temp.of(l jsonb, k text, v text) returns jsonb language sql as $$
  select x from jsonb_array_elements(l) x where x ->> k = v $$;
grant execute on function pg_temp.of(jsonb, text, text) to authenticated;

-- a reader of Finance reads the three, as before
select test.as_person(current_setting('t.with')::uuid);
select set_config('t.full', api.codes_detail(current_setting('t.code')::uuid)::text, true);
select test.eq((current_setting('t.full')::jsonb -> 'totals') - 'units',
  '{"total_discount": 40.00, "total_collected": 7331.00, "total_cost": 6113.00, "total_profit": 1218.00}'::jsonb,
  'with Finance, the code''s page has its revenue, cost and profit');
select test.eq((select jsonb_build_array(l -> 'revenue', l -> 'cost', l -> 'profit') from jsonb_array_elements(current_setting('t.full')::jsonb -> 'ledger') l),
  '[7331.00, 6113.00, 1218.00]'::jsonb, 'and so has its invoice');
select test.eq(pg_temp.of(api.codes_list(), 'id', current_setting('t.code')) -> 'total_collected', '7331.00'::jsonb, 'and the list');
select test.eq((select jsonb_build_array(c -> 'total_collected', c -> 'total_profit') from pg_temp.of(api.codes_by_company(), 'partner_id', current_setting('t.p')) c),
  '[7331.00, 1218.00]'::jsonb, 'and the companies view');

-- without Finance the three are empty, and everything else is the same
select test.as_person(current_setting('t.without')::uuid);
select set_config('t.shut', api.codes_detail(current_setting('t.code')::uuid)::text, true);
select test.eq(position('7331.00' in current_setting('t.shut')) + position('6113.00' in current_setting('t.shut'))
  + position('1218.00' in current_setting('t.shut')), 0, 'without Finance, no figure of money is on the code''s page');
select test.eq(current_setting('t.shut')::jsonb -> 'totals', current_setting('t.full')::jsonb -> 'totals'
  || '{"total_collected": null, "total_cost": null, "total_profit": null}', 'its discount and its number of invoices are');
select test.eq(current_setting('t.shut')::jsonb #> '{ledger,0}', (current_setting('t.full')::jsonb #> '{ledger,0}')
  || '{"revenue": null, "cost": null, "profit": null}', 'its invoice is listed, without the three');
select test.eq(current_setting('t.shut')::jsonb - 'totals' - 'ledger', current_setting('t.full')::jsonb - 'totals' - 'ledger', 'the rest of the page is the same');
select test.eq((select jsonb_build_array(c -> 'total_collected', c -> 'total_discount', c -> 'units') from pg_temp.of(api.codes_list(), 'id', current_setting('t.code')) c),
  '[null, 40.00, 1]'::jsonb, 'the list leaves out what was collected');
select test.eq((select jsonb_build_array(c -> 'total_collected', c -> 'total_profit', c -> 'total_discount') from pg_temp.of(api.codes_by_company(), 'partner_id', current_setting('t.p')) c),
  '[null, null, 40.00]'::jsonb, 'and the companies view leaves out the revenue and the profit');
