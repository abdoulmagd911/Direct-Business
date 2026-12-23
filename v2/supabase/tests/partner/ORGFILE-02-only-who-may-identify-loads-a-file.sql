-- ORGFILE-02 — who may load organisations from a file (Landing 90, V584): Full on the side's page and the power to
-- identify. A member and a viewer are refused, the check as well as the load; a blocked number is dropped; a file is
-- loaded in parts of at most 500 rows. Every value is made up.
-- Sabotage: supabase/tests/sabotage/anyone-loads-a-file.sql.
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.member', test.person('Test Member', 'member')::text, true);
select set_config('t.viewer', test.person('Test Viewer', 'viewer')::text, true);
select test.as_person(current_setting('t.member')::uuid);
select test.raises($$select api.partner_import_check('client', '[{"row": 2, "trade_name_en": "TEST One"}]')$$, '42501', 'a member may not check a file');
select test.raises($$select api.partner_import('{"side": "client", "type": "corporate", "rows": [{"row": 2, "trade_name_en": "TEST One"}]}')$$, '42501', 'nor load one');
select test.as_person(current_setting('t.viewer')::uuid);
select test.raises($$select api.partner_import('{"side": "client", "type": "corporate", "rows": [{"row": 2, "trade_name_en": "TEST One"}]}')$$, '42501', 'nor may a viewer');
select test.as_owner();
insert into partner.identifier_block (kind, value, value_key, reason, created_by)
values ('vat', '311111111111113', '311111111111113', 'made up: a dummy number', current_setting('t.head')::uuid);
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.r', '[{"row": 2, "trade_name_en": "TEST One", "vat": ["311111111111113"]}, {"row": 3, "trade_name_en": "TEST Two", "vat": ["311111111111113"]}]', true);
select test.eq((select string_agg(x ->> 'outcome', ' ') from jsonb_array_elements(api.partner_import_check('client', current_setting('t.r')::jsonb)) x),
  'new new', 'a blocked number ties nobody together');
select test.eq((api.partner_import(jsonb_build_object('side', 'client', 'type', 'corporate', 'rows', current_setting('t.r')::jsonb)) ->> 'created')::int, 2, 'and is left out');
select test.raises($$select api.partner_import(jsonb_build_object('side', 'client', 'type', 'corporate', 'rows',
  (select jsonb_agg(jsonb_build_object('row', i, 'trade_name_en', 'TEST ' || i)) from generate_series(1, 501) i)))$$, 'P0001', 'more than 500 rows in one part is refused', 'partner.import_too_many');
select test.raises($$select api.partner_import_check('client', '[]')$$, 'P0001', 'an empty file is refused', 'common.nothing_selected');
