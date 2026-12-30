-- SIGN-13 (V564, V166) — A session made with a password completes, whatever else its token names; one made any other
-- way follows the code door's setting: refused and logged while the door is off, let in while it is on.
-- Every value is made up. Sabotage: supabase/tests/sabotage/a-session-of-another-kind-has-no-door.sql.
select set_config('t.p', test.person('Test Account Manager', 'member')::text, true);
select set_config('t.uid', test.sign_in(current_setting('t.p')::uuid)::text, true);
create function pg_temp.come_in(ways text[]) returns text language plpgsql as $$
declare
  r text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('t.uid'), 'role', 'authenticated',
    'session_id', gen_random_uuid(), 'amr', (select json_agg(json_build_object('method', w)) from unnest(ways) w))::text, true);
  perform set_config('request.jwt.claim.sub', current_setting('t.uid'), true);
  set local role authenticated;
  r := api.sign_in_complete('email');
  perform test.as_owner();
  return r;
end
$$;
select test.eq(pg_temp.come_in(array['password']), 'ok', 'a password session completes');
select test.eq(pg_temp.come_in(array['totp', 'password']), 'ok', 'and so does one with a second step beside the password');
select test.eq((select array_agg(distinct pg_temp.come_in(array[w])) from unnest(array['otp', 'magiclink', 'recovery', 'invite',
  'email/signup', 'oauth', 'sso/saml', 'anonymous']) w), array['code_off'], 'every other kind follows the code door, which is off');
select test.eq((select count(*)::int from core.sign_in_log where detail = 'code_door_off' and method = 'code'), 8, 'each refusal is logged');
insert into core.setting (key, value, valid_from, reason) values ('auth.code_door_enabled', 'true', '2026-01-01', 'a test');
select test.eq(pg_temp.come_in(array['otp']), 'ok', 'with the door switched on a mailed code completes');
