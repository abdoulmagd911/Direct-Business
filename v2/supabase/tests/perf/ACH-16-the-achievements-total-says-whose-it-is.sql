-- ACH-16 — the achievements list says whose achievements its total counts (Landing 82; V730): one's own with the Mine
-- filter; one's team for a person below Full; one's department with Full, several when more are seen; all of them for an
-- admin; no word when a colleague is named, for the filter says who. Every word is checked against the rows it counts.
-- Every value is made up.
-- Sabotages (supabase/tests/sabotage/): the-achievements-total-says-nothing, a-teams-total-is-called-ones-own.
select set_config('v2.test_now', '2026-10-01 09:00:00+03', true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_whose_a', 'Test Whose A', 'فريق أ'),
       (test.department('commercial'), 'test_whose_b', 'Test Whose B', 'فريق ب');
select set_config('t.admin', test.person('Test Whose Admin', 'admin')::text, true);
select set_config('t.mgr', test.person('Test Whose Manager', 'manager')::text, true);
select set_config('t.m1', test.person('Test Whose One', 'member')::text, true);
select set_config('t.m2', test.person('Test Whose Two', 'member')::text, true);
select set_config('t.m3', test.person('Test Whose Three', 'member')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_whose_a')
where id in (current_setting('t.m1')::uuid, current_setting('t.m2')::uuid);
update core.person set team_id = (select id from core.team where code = 'test_whose_b')
where id = current_setting('t.m3')::uuid;
select test.as_person(current_setting('t.admin')::uuid);
select api.plan_open(test.department('commercial'), 2026);
do $$
begin
  for i in 1..3 loop
    perform test.as_person(current_setting('t.m' || i)::uuid);
    perform api.achievement_log(jsonb_build_object('category', 'PROBLEM', 'title', 'Made-up result ' || i, 'happened_on', '2026-09-14'));
  end loop;
end $$;

create function pg_temp.says(p jsonb default null) returns text language sql as $$
  select coalesce(a ->> 'whose', 'nobody') || ' ' || (a ->> 'total') from (select api.achievements(p) as a) x
$$;
select test.as_person(current_setting('t.m1')::uuid);
select test.eq(pg_temp.says(), 'team 2', 'a member''s list counts their team''s, and says so');
select test.eq(pg_temp.says('{"scope": "mine"}'), 'mine 1', 'with Mine on, their own');
select test.eq(pg_temp.says(jsonb_build_object('person_id', current_setting('t.m2'))), 'nobody 1',
  'a named colleague: the filter says who');
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(pg_temp.says(), 'department 3', 'with Full, the department''s');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(pg_temp.says(), 'all 3', 'an admin, every department''s');

-- a second department seen, and a person in no team
select test.as_owner();
insert into core.person_department (person_id, department_id)
values (current_setting('t.mgr')::uuid, test.department('operations'));
update core.person set team_id = null where id in (current_setting('t.m1')::uuid);
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(pg_temp.says(), 'departments 3', 'with two departments seen, both');
select test.as_person(current_setting('t.m1')::uuid);
select test.eq(pg_temp.says(), 'mine 1', 'in no team and alone in it, their own');
select test.as_owner();
update core.person set team_id = null where id in (current_setting('t.m2')::uuid);
select test.as_person(current_setting('t.m1')::uuid);
select test.eq(pg_temp.says(), 'no_team 2', 'in no team with a colleague in none, both are counted and said');
