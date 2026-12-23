-- LOCK-03 — the door can give one answer, and then locks every e-mail alike (Landing 72; the November review, R6).
-- As it was drawn (V213) the door says why it refuses: an e-mail that is not listed or is switched off is told so, and
-- is only stopped at twenty checks. With auth.sign_in_one_answer switched on (Settings › Organization & access) the
-- server answers them as it answers a wrong password; so that the answer is the same on every try, such an e-mail is
-- then locked on its fifth try, as a listed one is on its fifth wrong password. The sign-in log keeps the real reason.
-- The server reads the switch before anyone has signed in; only an admin sets it. Made up.
-- Sabotages: supabase/tests/sabotage/one-answer-locks-only-listed-emails.sql,
--            supabase/tests/sabotage/one-answer-never-reaches-the-server.sql,
--            supabase/tests/sabotage/an-unlisted-email-is-locked-whatever-the-setting.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.am1', test.person('Test Account Manager', 'member')::text, true);
select set_config('t.uid', test.sign_in(current_setting('t.am1')::uuid)::text, true);
select set_config('t.mail', (select email from core.person_auth where auth_user_id = current_setting('t.uid')::uuid), true);
select set_config('t.am2', test.person('Test Account Manager Two', 'member')::text, true);
select set_config('t.uid2', test.sign_in(current_setting('t.am2')::uuid)::text, true);
select set_config('t.mail2', (select email from core.person_auth where auth_user_id = current_setting('t.uid2')::uuid),
  true);

select test.ok(exists (select 1 from core.setting_def where key = 'auth.sign_in_one_answer' and active),
  'the registry has the setting');

-- as drawn: the door says why, and an e-mail that is not listed is not locked by five tries
set local role service_role;
select test.eq(api.app_settings() -> 'auth.sign_in_one_answer', 'false'::jsonb,
  'off until an admin switches it on: the door reads as it was drawn');
select test.eq((select string_agg(api.sign_in_password_check('made.up.stranger@example.test', 'test-agent'), ' ')
                from generate_series(1, 6)),
  'not_listed not_listed not_listed not_listed not_listed not_listed',
  'as drawn, an e-mail that is not listed is told so on every try');
select test.ok(api.sign_in_limited('made.up.stranger@example.test') is null, 'and five tries lock nothing');
reset role;

-- only an admin switches it
-- (another member: a session of their own would start the tries of their e-mail again)
select test.as_person(test.person('Test Member', 'member'));
select test.raises($$select api.setting_set('auth.sign_in_one_answer', null, 'true', null, 'made up')$$, '42501',
  'a member cannot switch it');
select test.as_person(current_setting('t.admin')::uuid);
select test.runs($$select api.setting_set('auth.sign_in_one_answer', null, 'true', null,
                                          'made up: the door gives one answer')$$,
  'an admin switches one answer on');
select test.as_owner();

-- on: the server is told, before anyone has signed in
set local role service_role;
select test.eq(api.app_settings() -> 'auth.sign_in_one_answer', 'true'::jsonb,
  'the server reads the switch before anyone has signed in');
-- an e-mail that is not listed: four tries lock nothing, the fifth locks it — the try a listed e-mail is locked on
select test.eq((select string_agg(api.sign_in_password_check('made.up.second@example.test', 'test-agent'), ' ')
                from generate_series(1, 4)),
  'not_listed not_listed not_listed not_listed', 'the database still knows why, and tells the server');
select test.ok(api.sign_in_limited('made.up.second@example.test') is null, 'four tries lock nothing');
select api.sign_in_password_check('made.up.second@example.test', 'test-agent');
select test.eq(api.sign_in_limited('made.up.second@example.test'), 'locked',
  'the fifth try at an e-mail that is not listed locks it');
select test.eq(api.sign_in_password_check('made.up.second@example.test', 'test-agent'), 'locked',
  'and the next is refused as locked');
-- a listed e-mail, wrong passwords: locked on the same try
select api.sign_in_password_refused(current_setting('t.mail'), 'invalid_credentials', 'test-agent')
from generate_series(1, 4);
select test.ok(api.sign_in_limited(current_setting('t.mail')) is null, 'four wrong passwords lock nothing');
select test.eq(api.sign_in_password_refused(current_setting('t.mail'), 'invalid_credentials', 'test-agent'), 'locked',
  'a listed e-mail is locked on its fifth too: the same try');
reset role;

-- a person switched off: the same
select test.as_person(current_setting('t.admin')::uuid);
select api.person_switch(current_setting('t.am2')::uuid, false, 'made up: left');
select test.as_owner();
set local role service_role;
select test.eq((select string_agg(api.sign_in_password_check(current_setting('t.mail2'), 'test-agent'), ' ')
                from generate_series(1, 5)),
  'switched_off switched_off switched_off switched_off switched_off', 'a switched-off e-mail: the database knows why');
select test.eq(api.sign_in_limited(current_setting('t.mail2')), 'locked', 'and it is locked on its fifth try too');
reset role;

-- the sign-in log keeps the real reason, for the admin
select test.eq((select string_agg(result || ' ×' || n, ', ' order by result)
                from (select result, count(*) as n from core.sign_in_log
                      where email = 'made.up.second@example.test' group by result) x),
  'locked ×1, not_listed ×5', 'the sign-in log still says the e-mail was not listed');

-- switched off again, the lock of an e-mail that is not listed goes with it
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('auth.sign_in_one_answer', null, 'false', null, 'made up: as drawn again');
select test.as_owner();
set local role service_role;
select test.ok(api.sign_in_limited('made.up.second@example.test') is null,
  'switched off again, an e-mail that is not listed is no longer locked by its tries');
select test.eq(api.sign_in_limited(current_setting('t.mail')), 'locked', 'wrong passwords lock as they always did');
reset role;
