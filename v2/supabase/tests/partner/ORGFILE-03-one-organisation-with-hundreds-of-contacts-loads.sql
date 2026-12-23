-- ORGFILE-03 — one organisation with 500 contacts loads well inside the 8 seconds the app is given (Landing 90, V583;
-- found by the go-live rehearsal, tracker row 118), and two contacts are still told apart the same way: by their
-- e-mails when both have one, else by the name and the phone. Every value is made up.
-- Sabotage: supabase/tests/sabotage/two-emails-do-not-decide.sql.
select test.eq(partner.import_same_contact('Test Mona', 'm@example.test', null, 'Test Omar', 'M@example.test ', null), true, 'one e-mail is one person');
select test.eq(partner.import_same_contact('Test Mona', 'm@example.test', '0550000001', 'Test Mona', 'n@example.test', '0550000001'), false, 'two e-mails are two people, whatever else agrees');
select test.eq(partner.import_same_contact('Test Mona', null, '0550000001', 'test mona', 'n@example.test', '+966 55 000 0001'), true, 'a missing e-mail leaves it to the name and the phone');
select test.eq(partner.import_same_contact('Test Mona', null, '0550000001', 'Test Mona', null, '0550000002'), false, 'another phone is another person');
select test.eq(partner.import_same_contact(null, null, null, null, null, null), false, 'nothing is nobody');
select test.as_person(test.person('Test Head', 'head'));
set local statement_timeout = '4s';
select test.eq((api.partner_import(jsonb_build_object('side', 'client', 'type', 'corporate', 'rows',
  (select jsonb_agg(jsonb_build_object('row', i + 1, 'trade_name_en', 'TEST Many People', 'contact',
     jsonb_build_object('name_en', 'Test Person ' || i, 'email', 'p' || i || '@example.test'))) from generate_series(1, 500) i))) ->> 'contacts')::int,
  500, 'every one of 500 contacts is loaded');
