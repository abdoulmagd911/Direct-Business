-- LOCK-04 — the sign-in lock's numbers are a setting (Landing 83, V737): five wrong passwords, fifteen minutes and twenty
-- checks until an admin changes them; then the door counts with the admin's. It is a protection: each number has a floor
-- and a ceiling, refused by the door AND by the table itself, so no value switches the lock off; only an admin changes
-- it, for everyone at once, and Activity shows the change. Made up.
-- Sabotages: supabase/tests/sabotage/the-lock-still-counts-five.sql, the-lock-still-lasts-fifteen-minutes.sql,
-- the-lock-forgets-tries-after-half-an-hour.sql, the-checks-still-stop-at-twenty.sql, the-lock-is-switched-off-in-the-table.sql,
-- a-lock-of-no-minutes-is-stored.sql, the-lock-is-changed-with-a-number-missing.sql, the-sign-in-page-is-not-told-the-minutes.sql.
select set_config('v2.test_now', '2026-11-03 10:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);

-- wrong passwords of a made-up e-mail, at the minutes given before now
create function pg_temp.wrong(p_mail text, variadic p_ago int[]) returns void language sql as $$
  insert into core.sign_in_log (at, email, provider, method, result)
  select core.clock() - make_interval(mins => m), p_mail, 'email', 'password', 'wrong_password' from unnest(p_ago) m
$$;

select test.eq(core.setting_at('auth.sign_in_lock', null, core.riyadh_today()),
  '{"tries": 5, "minutes": 15, "checks": 20}'::jsonb, 'it starts as it was: 5 tries, 15 minutes, 20 checks');
select test.eq((core.app_settings() ->> 'auth.sign_in_lock_minutes')::int, 15, 'the sign-in page is told the minutes');
select pg_temp.wrong('four@example.test', 1, 2, 3, 4);
select test.ok(core.sign_in_limited('four@example.test') is null, 'four wrong passwords lock nothing at the start');
select pg_temp.wrong('five@example.test', 1, 2, 3, 4, 5);
select test.eq(core.sign_in_limited('five@example.test'), 'locked', 'five do');

-- who may change it, and how far
select test.as_person(current_setting('t.head')::uuid);
select test.raises($$select api.setting_set('auth.sign_in_lock', null, '{"tries": 4, "minutes": 15, "checks": 20}', null,
                                            'made up')$$, '42501', 'a head does not change the lock');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(format('select api.setting_set(''auth.sign_in_lock'', null, %L, null, ''made up'')', v), 'P0001',
  'the door refuses ' || v, 'setting.invalid_value')
from unnest(array['{"tries": 2, "minutes": 15, "checks": 20}', '{"tries": 11, "minutes": 15, "checks": 20}',
                  '{"tries": 5, "minutes": 9, "checks": 20}', '{"tries": 5, "minutes": 61, "checks": 20}',
                  '{"tries": 5, "minutes": 15, "checks": 9}', '{"tries": 5, "minutes": 15, "checks": 41}',
                  '{"tries": 5, "minutes": 15}', 'null', 'false']) v;
select test.raises(format($$select api.setting_set('auth.sign_in_lock', %L, '{"tries": 4, "minutes": 15, "checks": 20}',
                                                   null, 'made up')$$, test.department('commercial')),
  'P0001', 'one team has no lock of its own', 'setting.for_everyone');
select test.as_owner();
select test.raises(format('insert into core.setting (key, value, valid_from, reason, created_by) values
    (''auth.sign_in_lock'', %L, core.riyadh_today(), ''made up'', %L)', v, current_setting('t.admin')), 'P0001',
  'the table refuses ' || v, 'setting.invalid_value')
from unnest(array['{"tries": 0, "minutes": 15, "checks": 20}', '{"tries": 1000, "minutes": 15, "checks": 20}',
                  '{"tries": 5, "minutes": 0, "checks": 20}', '{"tries": 5, "minutes": 100000, "checks": 20}',
                  '{"tries": 5, "minutes": 15, "checks": 0}', '{"tries": 5, "minutes": 15, "checks": 100000}',
                  '{"tries": 5.5, "minutes": 15, "checks": 20}', '{"tries": "5", "minutes": 15, "checks": 20}',
                  '{"tries": 5, "minutes": 15}', '{}', 'null', 'false']) v;

-- a change is used at the next try: three tries, forty minutes, ten checks
select test.as_person(current_setting('t.admin')::uuid);
select test.runs($$select api.setting_set('auth.sign_in_lock', null, '{"tries": 3, "minutes": 40, "checks": 10}', null,
                                          'made up: a stricter lock')$$, 'an admin makes the lock stricter');
select test.ok(exists (
  select 1 from jsonb_array_elements(api.settings_log()) r, jsonb_array_elements(r -> 'changes') c
  where r ->> 'label_key' = 'setting.changed' and r -> 'label_args' ->> 'key' = 'auth.sign_in_lock'
    and r ->> 'actor_id' = current_setting('t.admin') and r ->> 'reason' = 'made up: a stricter lock'
    and c -> 'after' -> 'value' = '{"tries": 3, "minutes": 40, "checks": 10}'::jsonb),
  'Activity says who changed it, why, and to what');
select test.as_owner();
select test.eq(core.sign_in_limited('four@example.test'), 'locked', 'four wrong passwords lock the e-mail now');
select pg_temp.wrong('two@example.test', 1, 2);
select test.ok(core.sign_in_limited('two@example.test') is null, 'two do not');
-- the third try was thirty-five minutes ago, the first seventy: inside forty of each other, and still locked
select pg_temp.wrong('slow@example.test', 35, 50, 70);
select test.eq(core.sign_in_limited('slow@example.test'), 'locked', 'the lock lasts the forty minutes set');
select pg_temp.wrong('old@example.test', 41, 42, 43);
select test.ok(core.sign_in_limited('old@example.test') is null, 'and no longer');
insert into core.sign_in_log (at, email, provider, method, result)
select core.clock() - interval '30 minutes', 'asked@example.test', 'email', 'code', 'code_sent' from generate_series(1, 10);
select test.eq(core.sign_in_limited('asked@example.test'), 'rate_limited', 'ten checks in forty minutes are the most');
select test.eq((core.app_settings() ->> 'auth.sign_in_lock_minutes')::int, 40, 'the sign-in page says forty minutes');
