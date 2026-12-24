-- TESTUSERS-09 (QA-599, V656, V366) — The removal before go-live does not stop at a draft report a TEST user is
-- Responsible for: it takes it, and the people, and leaves a real person's own alone. Every value is made up.
-- Sabotage: supabase/tests/sabotage/the-test-removal-stops-at-draft-report.sql.
select set_config('v2.test_now', '2026-12-23 09:00:00+03', true);
select test.department('commercial');
select test.as_owner();
select core.test_users_seed();
select set_config('t.real', test.person('Made-up Real Person', 'admin')::text, true);
select set_config('t.tm', core.test_id('person', 5)::text, true);
select set_config('t.k', (select id::text from report.kind where months = 1), true);
select test.as_person(current_setting('t.real')::uuid);
select api.report_add(current_setting('t.k')::uuid, d::date) from unnest(array['2026-10-01', '2026-11-01']) d;
select test.as_owner();
update report.report set person_id = current_setting('t.tm')::uuid where period_start = '2026-11-01';
select core.test_users_remove();
select test.eq((select count(*)::int from core.person p where p.id in (select core.test_id('person', k) from generate_series(1, 6) k) and p.deleted_at is null), 0, 'the removal went through: no TEST person is live');
select test.eq((select array_agg(r.person_id::text) from report.report r where r.deleted_at is null), array[current_setting('t.real')], 'the TEST user''s draft is removed and a real person''s stays');
