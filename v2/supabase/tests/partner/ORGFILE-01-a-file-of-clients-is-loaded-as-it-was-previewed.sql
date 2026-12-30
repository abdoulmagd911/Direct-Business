-- ORGFILE-01 — organisations from a file (Landing 90, V580 to V584): rows that share a name in any spelling are one
-- organisation with all its people and client numbers; what the app has is found by name or number and only its gaps
-- are filled; a number held under another name waits for a person; the load does what the check said, in one request
-- with one Undo; the same file again adds nothing. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-loaded-number-is-not-questioned.sql, a-load-overwrites-the-app.sql,
-- a-loaded-person-is-added-twice.sql.
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.am', test.person('Test Account Manager', 'member')::text, true);
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST Alpha Travel", "city": "Riyadh", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.a')::uuid, 'payments_client_id', '900001', 'made up', 'prepaid');
select set_config('t.old', api.partner_create('{"trade_name_en": "TEST Old Desk", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.partner_archive(current_setting('t.old')::uuid, 'made up');

select set_config('t.rows', '[
 {"row": 2, "trade_name_en": "TEST Noor Trading Co.", "trade_name_ar": "شركة اختبار النور", "client_ids": [{"value": "900100", "kind": "prepaid"}], "vat": ["7000000013"], "city": "Jeddah",
  "contact": {"name_en": "Test Mona", "email": "mona@example.com", "phone": "0500000001"}},
 {"row": 3, "trade_name_ar": "إختبار النّور", "client_ids": [{"value": "900101", "kind": "postpaid"}], "city": "Dammam",
  "contact": {"name_en": "Test Omar", "email": "omar@example.com"}},
 {"row": 4, "trade_name_en": "TEST ALPHA TRAVEL LLC", "city": "Mecca", "website": "alpha.example.com", "contact": {"email": "desk@example.com"}},
 {"row": 5, "client_ids": [{"value": "0900001"}], "contact": {"name_en": "Test Hind", "phone": "0500000002"}},
 {"row": 6, "trade_name_en": "TEST Beta Group", "client_ids": [{"value": "900001"}]},
 {"row": 7, "trade_name_en": "TEST Gamma", "vat": ["7000000013"]},
 {"row": 8, "client_ids": [{"value": "900999"}]},
 {"row": 9, "trade_name_en": "TEST Old Desk"},
 {"row": 10, "trade_name_en": "TEST Nour Trading"},
 {"row": 11, "trade_name_en": "TEST Alpha Travel", "trade_name_ar": "TEST Old Desk"}
]', true);
select set_config('t.plan', api.partner_import_check('client', current_setting('t.rows')::jsonb)::text, true);
create function pg_temp.of(r int, k text) returns text language sql as
  $$ select x ->> k from jsonb_array_elements(current_setting('t.plan')::jsonb) x where (x ->> 'row')::int = r $$;
select test.eq((select string_agg((x ->> 'row') || ':' || (x ->> 'outcome') || coalesce('/' || (x ->> 'why'), ''), ' ' order by (x ->> 'row')::int)
                from jsonb_array_elements(current_setting('t.plan')::jsonb) x),
  '2:new 3:join 4:add 5:add 6:look 7:look 8:bad/no_name 9:bad/archived 10:new 11:bad/two_organisations',
  'each row says what it would do, and a row naming two organisations spoils only itself');
select test.eq(pg_temp.of(6, 'clash')::jsonb -> 0 -> 'partner' ->> 'name', 'TEST Alpha Travel', 'a held number names its holder');
select test.eq(pg_temp.of(7, 'clash')::jsonb -> 0 ->> 'row', '2', 'or the row that brought it');
select test.eq(pg_temp.of(10, 'like')::jsonb ->> 'row', '2', 'a name that looks like another says so');

select test.eq((select string_agg((x ->> 'outcome') || coalesce('/' || (x ->> 'why'), ''), ' ' order by (x ->> 'row')::int) from jsonb_array_elements(
  api.partner_import_check('client', '[{"row": 2, "trade_name_en": "TEST Solo", "client_ids": [{"value": "900500"}], "choice": "skip"}, {"row": 3, "client_ids": [{"value": "900500"}]}]')) x),
  'skip bad/no_name', 'a row with no name is not loaded once the row that names it is left out');

-- without the row that ties two organisations together, and with a person's answers
select set_config('t.rows', (select jsonb_agg(case (x ->> 'row')::int when 6 then x || '{"choice": "same"}' when 7 then x || '{"choice": "separate"}'
  else x end order by o) from jsonb_array_elements(current_setting('t.rows')::jsonb) with ordinality y(x, o) where (x ->> 'row')::int <> 11)::text, true);
select set_config('t.plan', api.partner_import_check('client', current_setting('t.rows')::jsonb)::text, true);
select test.eq((select string_agg((x ->> 'row') || ':' || (x ->> 'outcome'), ' ' order by (x ->> 'row')::int)
                from jsonb_array_elements(current_setting('t.plan')::jsonb) x),
  '2:new 3:join 4:add 5:add 6:add 7:new 8:bad 9:bad 10:new', 'the answers are followed');
select test.eq(pg_temp.of(4, 'kept'), '["city"]', 'a different value is named, the app''s stays');

select set_config('t.done', api.partner_import(jsonb_build_object('side', 'client', 'file', 'made-up.xlsx', 'type', 'corporate',
  'owner_id', current_setting('t.am'), 'status', 'active', 'rows', current_setting('t.rows')::jsonb))::text, true);
select test.eq((current_setting('t.done')::jsonb - 'request_id' - 'left')::text,
  '{"created": 3, "updated": 1, "contacts": 4, "client_ids": 2}'::jsonb::text, 'the load counts what it did');
select test.eq(jsonb_array_length(current_setting('t.done')::jsonb -> 'left'), 2, 'and names the rows it left out');
select test.as_owner();
select set_config('t.noor', (select id from partner.partner where trade_name_en = 'TEST Noor Trading Co.')::text, true);
select test.eq((select string_agg(value_raw || ' ' || subkind, ', ' order by value_raw) from partner.identifier
  where partner_id = current_setting('t.noor')::uuid and kind = 'payments_client_id'), '900100 prepaid, 900101 postpaid',
  'two rows of one organisation bring both client numbers');
select test.eq((select string_agg(name_en || case when is_primary then '*' else '' end, ', ' order by name_en) from partner.contact
  where partner_id = current_setting('t.noor')::uuid), 'Test Mona*, Test Omar', 'and both people, one of them primary');
select test.eq((select city from partner.partner where id = current_setting('t.noor')::uuid), 'Jeddah', 'the first row that says it wins');
select test.eq(partner.status_of(current_setting('t.noor')::uuid, 'client'), 'active', 'with the status chosen');
select test.eq((select x from partner.side_owners(current_setting('t.noor')::uuid, 'client') x), current_setting('t.am')::uuid, 'and the owner chosen');
select test.eq((select city || ' ' || website from partner.partner where id = current_setting('t.a')::uuid), 'Riyadh alpha.example.com',
  'the app''s own value stays and a gap is filled');
select test.eq((select count(*)::int from partner.identifier i join partner.partner p on p.id = i.partner_id
  where p.trade_name_en = 'TEST Gamma' and i.kind = 'vat'), 0, 'a separate organisation goes in without the number');
select test.eq((select count(*)::int from partner.identifier where kind = 'name' and subkind = 'alias' and partner_id = current_setting('t.a')::uuid),
  1, 'a name said to be the same organisation is kept as another spelling');
select test.eq((select count(*)::int from notify.notification where person_id = current_setting('t.am')::uuid and kind = 'assigned'), 1,
  'the new owner is told once, not once for each organisation');

-- a part whose answer was lost is answered again, not loaded again
select test.as_person(current_setting('t.head')::uuid);
select test.eq(api.partner_import('{"side": "client", "key": "k-1"}'), null, 'a part that never arrived has no answer');
select set_config('t.k', api.partner_import('{"side": "client", "type": "corporate", "key": "k-1", "rows": [{"row": 2, "trade_name_en": "TEST Keyed"}]}')::text, true);
select test.eq(api.partner_import('{"side": "client", "key": "k-1"}'), current_setting('t.k')::jsonb, 'a part that did is answered as it was');
select test.eq(api.partner_import('{"side": "client", "type": "corporate", "key": "k-1", "rows": [{"row": 3, "trade_name_en": "TEST Not again"}]}'),
  current_setting('t.k')::jsonb, 'and a key loads once');
select api.undo((current_setting('t.k')::jsonb ->> 'request_id')::uuid);

-- again: nothing
select set_config('t.again', api.partner_import(jsonb_build_object('side', 'client', 'file', 'made-up.xlsx', 'type', 'corporate',
  'rows', (select jsonb_agg(x) from jsonb_array_elements(current_setting('t.rows')::jsonb) x where (x ->> 'row')::int <> 7)))::text, true);
select test.eq((current_setting('t.again')::jsonb - 'request_id' - 'left')::text,
  '{"created": 0, "updated": 0, "contacts": 0, "client_ids": 0}'::jsonb::text, 'the same file again adds nothing');
select test.eq(current_setting('t.again')::jsonb ->> 'request_id', null, 'and offers no Undo');

-- one Undo
select api.undo((current_setting('t.done')::jsonb ->> 'request_id')::uuid);
select test.as_owner();
select test.eq((select count(*)::int from partner.partner where deleted_at is null and trade_name_en like 'TEST %'), 2, 'one Undo takes every new organisation back');
select test.eq((select website from partner.partner where id = current_setting('t.a')::uuid), null, 'and empties what it filled');
select test.eq((select count(*)::int from partner.contact c where c.deleted_at is null and c.partner_id = current_setting('t.a')::uuid), 0, 'its people too');
select test.as_person(current_setting('t.head')::uuid);
select test.eq((api.partner_import(jsonb_build_object('side', 'client', 'type', 'corporate', 'rows', current_setting('t.rows')::jsonb)) ->> 'created')::int, 3,
  'after which the file can be loaded again');
