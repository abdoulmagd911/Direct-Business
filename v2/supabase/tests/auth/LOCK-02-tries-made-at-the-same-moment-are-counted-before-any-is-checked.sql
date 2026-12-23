-- LOCK-02 — tries made at the same moment are counted before any is checked (Landing 72; the November review, R7;
-- V172). The door writes a try down the moment it allows it — a wrong password still waiting for its answer — so the
-- sixth try sent before any answer came is refused and no sixth password is checked. The answer settles the line and
-- adds none: a wrong password stays one, a failure that is no wrong password is logged as the failure it was, and a
-- sign-in takes its own line away, so the right password after four wrong ones still signs in. A wrong password that
-- came by another way (My profile's current password) is written as before. Made up.
-- Sabotages: supabase/tests/sabotage/a-try-is-counted-only-once-answered.sql,
--            supabase/tests/sabotage/an-answer-adds-a-second-line.sql,
--            supabase/tests/sabotage/a-sign-in-leaves-its-try-a-wrong-password.sql,
--            supabase/tests/sabotage/a-failure-to-reach-auth-stays-a-wrong-password.sql.
select set_config('t.am1', test.person('Test Account Manager', 'member')::text, true);
select set_config('t.uid', test.sign_in(current_setting('t.am1')::uuid)::text, true);
select set_config('t.mail', (select email from core.person_auth where auth_user_id = current_setting('t.uid')::uuid), true);
create function pg_temp.lines(p_mail text) returns text language sql as $$
  select coalesce(string_agg(x.result || coalesce(' (' || x.detail || ')', '') || ' ×' || x.n, ', '
                             order by x.result, x.detail), 'nothing')
  from (select result, detail, count(*) as n from core.sign_in_log where email = p_mail group by result, detail) x
$$;

-- five tries sent together: each is allowed, and written down at once
set local role service_role;
select test.eq((select string_agg(api.sign_in_password_check(current_setting('t.mail'), 'test-agent'), ' ')
                from generate_series(1, 5)),
  'allowed allowed allowed allowed allowed', 'five tries sent before any answer came are each allowed');
reset role;
select test.eq(pg_temp.lines(current_setting('t.mail')), 'wrong_password (waiting) ×5',
  'each is written down the moment it is allowed, waiting for its answer');
set local role service_role;
select test.eq(api.sign_in_password_check(current_setting('t.mail'), 'test-agent'), 'locked',
  'the sixth try sent before any answer came is refused: no sixth password is checked');
select test.eq(api.sign_in_limited(current_setting('t.mail')), 'locked', 'the e-mail is locked while they wait');

-- the answers come: all five were wrong. Each settles its own line and adds none
select test.eq((select string_agg(api.sign_in_password_refused(current_setting('t.mail'), 'invalid_credentials',
                                                               'test-agent'), ' ')
                from generate_series(1, 5)),
  'locked locked locked locked locked', 'each answer finds the e-mail locked');
reset role;
select test.eq(pg_temp.lines(current_setting('t.mail')), 'locked ×1, wrong_password (invalid_credentials) ×5',
  'five tries are five lines: an answer settles its line, it adds none');

-- four wrong passwords, then the right one: its own try is no wrong password, so it signs in
select set_config('t.am2', test.person('Test Account Manager Two', 'member')::text, true);
select set_config('t.uid2', test.sign_in(current_setting('t.am2')::uuid)::text, true);
select set_config('t.mail2', (select email from core.person_auth where auth_user_id = current_setting('t.uid2')::uuid),
  true);
set local role service_role;
select api.sign_in_password_check(current_setting('t.mail2'), 'test-agent'),
       api.sign_in_password_refused(current_setting('t.mail2'), 'invalid_credentials', 'test-agent')
from generate_series(1, 4);
select test.eq(api.sign_in_password_check(current_setting('t.mail2'), 'test-agent'), 'allowed',
  'after four wrong passwords a fifth try is allowed');
select test.eq(api.sign_in_limited(current_setting('t.mail2')), 'locked',
  'and while it waits for its answer it counts: a sixth sent beside it would be refused');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.uid2'), 'role', 'authenticated',
  'session_id', gen_random_uuid(), 'amr', json_build_array(json_build_object('method', 'password')))::text, true);
set local role authenticated;
select test.eq(api.sign_in_complete('email', 'Test browser', 'test-agent'), 'ok',
  'four wrong, then the right one: its own try does not lock it out');
reset role;
select set_config('request.jwt.claims', '', true);
select test.eq(pg_temp.lines(current_setting('t.mail2')), 'ok ×1, wrong_password (invalid_credentials) ×4',
  'the try that signed in is not left behind as a wrong password');

-- two tries sent together, one right and one wrong: the sign-in takes one line, the wrong answer settles the other
select set_config('t.am3', test.person('Test Account Manager Three', 'member')::text, true);
select set_config('t.uid3', test.sign_in(current_setting('t.am3')::uuid)::text, true);
select set_config('t.mail3', (select email from core.person_auth where auth_user_id = current_setting('t.uid3')::uuid),
  true);
set local role service_role;
select api.sign_in_password_check(current_setting('t.mail3'), 'test-agent') from generate_series(1, 2);
reset role;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.uid3'), 'role', 'authenticated',
  'session_id', gen_random_uuid(), 'amr', json_build_array(json_build_object('method', 'password')))::text, true);
set local role authenticated;
select test.eq(api.sign_in_complete('email', 'Test browser', 'test-agent'), 'ok', 'the right one signs in');
reset role;
select set_config('request.jwt.claims', '', true);
select test.eq(pg_temp.lines(current_setting('t.mail3')), 'ok ×1, wrong_password (waiting) ×1',
  'it takes away one line, its own: the other try still waits');
set local role service_role;
select test.eq(api.sign_in_password_refused(current_setting('t.mail3'), 'invalid_credentials', 'test-agent'),
  'wrong_password', 'the other answer is a wrong password');
reset role;
select test.eq(pg_temp.lines(current_setting('t.mail3')), 'ok ×1, wrong_password (invalid_credentials) ×1',
  'and settles the line that waited');

-- a failure that is no wrong password is logged as the failure it was, and is no try
select set_config('t.am4', test.person('Test Account Manager Four', 'member')::text, true);
select set_config('t.uid4', test.sign_in(current_setting('t.am4')::uuid)::text, true);
select set_config('t.mail4', (select email from core.person_auth where auth_user_id = current_setting('t.uid4')::uuid),
  true);
set local role service_role;
select api.sign_in_password_check(current_setting('t.mail4'), 'test-agent'),
       api.sign_in_password_refused(current_setting('t.mail4'), 'made up: the service did not answer', 'test-agent')
from generate_series(1, 5);
select test.eq(api.sign_in_password_check(current_setting('t.mail4'), 'test-agent'), 'allowed',
  'five failures to reach the service lock nothing');
-- a wrong password that came with no try written by the door (My profile's current password) is written as before
select test.eq(api.sign_in_password_refused(current_setting('t.mail4'), 'invalid_credentials', 'test-agent'),
  'wrong_password', 'the answer settles the try that waited');
select test.eq(api.sign_in_password_refused(current_setting('t.mail4'), 'invalid_credentials', 'test-agent'),
  'wrong_password', 'a wrong password with no try waiting is written down itself');
reset role;
select test.eq(pg_temp.lines(current_setting('t.mail4')),
  'provider_error (made up: the service did not answer) ×5, wrong_password (invalid_credentials) ×2',
  'a failure is a failure, a wrong password a wrong password, one line each');

-- a refusal at the door leaves no try waiting
set local role service_role;
select api.sign_in_password_check('made.up.stranger@example.test', 'test-agent');
reset role;
select test.eq(pg_temp.lines('made.up.stranger@example.test'), 'not_listed ×1',
  'an e-mail the door refused has no try waiting');
