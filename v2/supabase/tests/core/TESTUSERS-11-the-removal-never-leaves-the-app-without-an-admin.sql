-- TESTUSERS-11 (V563) — The removal is refused when the only admin who can sign in is a TEST user, and takes nothing;
-- with another admin there it goes through. Every value is made up.
-- Sabotage: supabase/tests/sabotage/the-test-removal-takes-the-last-admin.sql.
select test.department('commercial');
select test.as_owner();
select core.test_users_seed();
update core.person set can_sign_in = false where role_id in (select id from core.role where is_admin) and not is_test;
select test.sign_in(test.person('TEST Made-up Admin', 'admin'));
select test.raises('select core.test_users_remove()', 'P0001', 'the last admin is not taken', '%test_users.no_admin_left%');
select test.eq((select count(*)::int from core.test_people()), 7, 'and nothing was removed');
select test.person('Made-up Real Admin', 'admin');
select test.eq((core.test_users_remove() ->> 'people')::int, 7, 'with another admin there, all seven go');
