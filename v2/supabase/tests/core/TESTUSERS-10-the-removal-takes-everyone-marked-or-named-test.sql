-- TESTUSERS-10 (V563, V656) — The removal before go-live takes every TEST user, not only the six seeded ones: one added
-- later and marked, and one only named TEST, whom it marks first. The preview names the same people and writes nothing.
-- A real person stays, and so does an account that may switch to a TEST user. Every value is made up.
-- Sabotage: supabase/tests/sabotage/the-test-removal-takes-only-the-six.sql, the-test-removal-forgets-the-name.sql.
select test.department('commercial');
select test.as_owner();
select core.test_users_seed();
select set_config('t.real', test.person('Made-up Real Person', 'admin')::text, true);
select set_config('t.close', test.person('Testa Made-up', 'member')::text, true);
select set_config('t.holder', test.person('TEST Made-up Holder', 'admin')::text, true);
insert into core.test_switch_holder (person_id) values (current_setting('t.holder')::uuid);
select set_config('t.marked', test.person('Made-up Extra Admin', 'admin')::text, true);
update core.person set is_test = true where id = current_setting('t.marked')::uuid;
select set_config('t.named', test.person('TEST Made-up Viewer', 'member')::text, true);
select test.sign_in(current_setting('t.named')::uuid);
update core.department set head_person_id = current_setting('t.named')::uuid where code = 'commercial';

select set_config('t.p', core.test_users_preview()::text, true);
select test.eq((current_setting('t.p')::jsonb ->> 'people')::int, 8, 'the preview counts the six and the two added');
select test.eq((current_setting('t.p')::jsonb ->> 'to_mark')::int, 1, 'one of them is not marked yet');
select test.eq((select x ->> 'name' from jsonb_array_elements(current_setting('t.p')::jsonb -> 'list') x where not (x ->> 'marked')::boolean),
  'TEST Made-up Viewer', 'and the preview says who');
select test.eq((select is_test from core.person where id = current_setting('t.named')::uuid), false, 'the preview marks nobody');

select set_config('t.r', core.test_users_remove()::text, true);
select test.eq((select count(*)::int from core.test_people()), 0, 'nobody is left to take');
select test.eq((current_setting('t.r')::jsonb ->> 'people')::int, 8, 'the removal took the eight the preview named');
select test.eq((current_setting('t.r')::jsonb ->> 'marked')::int, 1, 'and marked the one who was only named so');
select test.eq((select count(*)::int from core.person where id in (current_setting('t.marked')::uuid, current_setting('t.named')::uuid)
  and (deleted_at is null or can_sign_in or active or not is_test)), 0, 'the two added are gone and cannot sign in');
select test.eq((select count(*)::int from core.person where id in (current_setting('t.real')::uuid, current_setting('t.close')::uuid,
  current_setting('t.holder')::uuid) and deleted_at is null and active and can_sign_in and not is_test), 3,
  'a real person, one whose name only begins alike and the holder of the switch stay as they were');
select test.eq((select head_person_id is null from core.department where code = 'commercial'), true, 'the place one of them held is open');
