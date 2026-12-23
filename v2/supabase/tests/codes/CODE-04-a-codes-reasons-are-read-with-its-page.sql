-- CODE-04 — the reasons behind a discount code's recorded uses and the partners it is shown under are read with its
-- page (Landing 66, F-12): what was typed, who recorded it and when. Anyone who reads the Discount codes page reads
-- them; a person with no level on the page is refused; a removed use is no longer listed; an id that is not a
-- discount code is not found. Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-codes-reasons-are-open-to-anyone.sql,
--            supabase/tests/sabotage/a-removed-use-keeps-its-reason-on-the-page.sql.
select set_config('t.head', test.person('Test Codes Head', 'head')::text, true);
select set_config('t.reader', test.person('Test Codes Reader', 'member')::text, true);
select set_config('t.nobody', test.person('Test Codes Nobody', 'member')::text, true);
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.nobody')::uuid, 'codes', 'none', 'made up: no codes');
select set_config('t.d', (core.riyadh_today() - 5)::text, true);

select test.as_person(current_setting('t.head')::uuid);
select set_config('t.p', api.partner_create('{"trade_name_en": "Made Up Reasons Co",
  "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.code', api.identifier_add(current_setting('t.p')::uuid, 'discount_code', 'MADEUPWHY',
  'made up') ->> 'id', true);
select api.finance_row_add('invoice', jsonb_build_object('ref', '9906600001', 'kind', 'transaction',
  'status', 'Fully Paid', 'created_on', current_setting('t.d'), 'total_sar', 400, 'customer_name', 'Made Up Reasons Co'), 'made up');
select api.finance_row_add('invoice', jsonb_build_object('ref', '9906600002', 'kind', 'transaction',
  'status', 'Fully Paid', 'created_on', current_setting('t.d'), 'total_sar', 600, 'customer_name', 'Made Up Reasons Co'), 'made up');
select set_config('t.u1', api.code_use_add(current_setting('t.code')::uuid, '9906600001', 40, 'manual', null,
  'made up: the client asked by phone') ->> 'id', true);
select set_config('t.u2', api.code_use_add(current_setting('t.code')::uuid, '9906600002', 60, 'manual', null,
  'made up: a second booking') ->> 'id', true);
select set_config('t.at', api.codes_attribution_add(current_setting('t.code')::uuid, current_setting('t.p')::uuid,
  'made up: their campaign') ->> 'id', true);

-- a reader of the page reads the reasons, with who and when
select test.as_person(current_setting('t.reader')::uuid);
select set_config('t.ans', api.codes_reasons(current_setting('t.code')::uuid)::text, true);
select test.eq(pg_catalog.jsonb_array_length(current_setting('t.ans')::jsonb -> 'uses'), 2, 'both recorded uses are listed');
select test.eq((select u ->> 'reason' from pg_catalog.jsonb_array_elements(current_setting('t.ans')::jsonb -> 'uses') u
                where u ->> 'use_id' = current_setting('t.u1')), 'made up: the client asked by phone',
  'a use carries the reason typed with it');
select test.eq((select u ->> 'recorded_by' from pg_catalog.jsonb_array_elements(current_setting('t.ans')::jsonb -> 'uses') u
                where u ->> 'use_id' = current_setting('t.u1')), current_setting('t.head'),
  'and who recorded it');
select test.ok((select (u ->> 'recorded_at') is not null from pg_catalog.jsonb_array_elements(current_setting('t.ans')::jsonb -> 'uses') u
                where u ->> 'use_id' = current_setting('t.u1')), 'and when');
select test.eq((select a ->> 'reason' from pg_catalog.jsonb_array_elements(current_setting('t.ans')::jsonb -> 'attributions') a
                where a ->> 'id' = current_setting('t.at')), 'made up: their campaign',
  'a partner the code is shown under carries its reason');

-- no level on the page: refused
select test.as_person(current_setting('t.nobody')::uuid);
select test.raises(format('select api.codes_reasons(%L)', current_setting('t.code')), '42501',
  'a person with no level on Discount codes reads no reasons', 'access.needs_level');

-- a removed use is no longer listed; an id that is no discount code is not found
select test.as_person(current_setting('t.head')::uuid);
select api.code_use_remove(current_setting('t.u2')::uuid, 'made up: recorded twice');
select test.eq(pg_catalog.jsonb_array_length(api.codes_reasons(current_setting('t.code')::uuid) -> 'uses'), 1,
  'a removed use is no longer listed');
select test.raises(format('select api.codes_reasons(%L)', current_setting('t.p')), 'P0002',
  'an id that is not a discount code is not found', 'common.not_found');
