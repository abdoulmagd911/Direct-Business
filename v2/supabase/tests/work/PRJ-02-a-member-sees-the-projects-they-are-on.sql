-- PRJ-02 — who sees a project (V708). With Own on Projects a person sees the ones they are on: responsible, maker, added
-- to its people, or with a task in it; a colleague of the same department does not, until the setting opens the
-- department's projects. Being on a project does not change it; a person of another department is not added to it.
-- Every value is made up.
-- Sabotages: supabase/tests/sabotage/own-sees-the-whole-departments-projects.sql,
--            supabase/tests/sabotage/a-project-takes-someone-from-elsewhere.sql.
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.own', test.person('Test Responsible', 'member')::text, true);
select set_config('t.on', test.person('Test Added', 'member')::text, true);
select set_config('t.col', test.person('Test Colleague', 'member')::text, true);
select set_config('t.far', test.person('Test Far', 'member', 'test_other_dept')::text, true);

insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_desk', 'Test Desk', 'فريق الاختبار');
update core.person set team_id = (select id from core.team where code = 'test_desk') where department_id = test.department('commercial');
select test.as_person(current_setting('t.head')::uuid);
create function pg_temp.names() returns jsonb language sql as $$
  select coalesce(jsonb_agg(p ->> 'name' order by p ->> 'name'), '[]') from jsonb_array_elements(api.projects_screen() -> 'projects') p $$;
select set_config('t.given', api.project_save(null, jsonb_build_object('name', 'Made-up given project', 'work_type', 'internal',
  'owner_id', current_setting('t.own'))) ->> 'id', true);
select test.as_person(current_setting('t.own')::uuid);
select test.eq(pg_temp.names(), '["Made-up given project"]'::jsonb, 'its responsible sees it');
select test.runs(format('select api.project_member_set(%L, %L, true)', current_setting('t.given'), current_setting('t.on')),
  'its responsible adds a person');
select test.raises(format('select api.project_member_set(%L, %L, true)', current_setting('t.given'), current_setting('t.far')),
  'P0001', 'someone of another department is not added', 'project.person_elsewhere');
select test.as_person(current_setting('t.on')::uuid);
select test.eq(pg_temp.names(), '["Made-up given project"]'::jsonb, 'a person added to it sees it');
select test.raises(format('select api.project_save(%L, %L::jsonb, 1)', current_setting('t.given'), '{"name": "Made up, renamed"}'),
  '42501', 'and does not change it', 'access.needs_level');
select test.raises(format('select api.project_member_set(%L, %L, true)', current_setting('t.given'), current_setting('t.col')),
  '42501', 'nor add people to it', 'access.needs_level');

select test.as_person(current_setting('t.col')::uuid);
select test.eq(pg_temp.names(), '[]'::jsonb, 'a colleague who is not on it does not see it');
select test.raises(format('select api.project(%L)', current_setting('t.given')), 'P0002', 'nor open it', 'common.not_found');
select test.as_person(current_setting('t.head')::uuid);
select api.task_create(jsonb_build_object('title', 'Made-up task in it', 'work_type', 'internal', 'project_id', current_setting('t.given'),
  'owner_id', current_setting('t.col')));
select test.eq(pg_temp.names(), '["Made-up given project"]'::jsonb, 'a head sees every project of the department');
select test.as_person(current_setting('t.col')::uuid);
select test.eq(pg_temp.names(), '["Made-up given project"]'::jsonb, 'with a task in it, they see it');

select test.as_person(current_setting('t.own')::uuid);
select test.runs(format('select api.project_member_set(%L, %L, false)', current_setting('t.given'), current_setting('t.on')),
  'a person is taken off');
select test.as_person(current_setting('t.on')::uuid);
select test.eq(pg_temp.names(), '[]'::jsonb, 'and no longer sees it');
select test.as_owner();
insert into core.setting (key, department_id, value, valid_from, reason)
values ('projects.member_sees', null, '"department"', core.riyadh_today(), 'made up: the whole team sees the projects');
select test.as_person(current_setting('t.on')::uuid);
select test.eq(pg_temp.names(), '["Made-up given project"]'::jsonb, 'set to the department, the whole team sees it');
select test.as_person(current_setting('t.far')::uuid);
select test.eq(pg_temp.names(), '[]'::jsonb, 'another department never does');

-- V790: the log asks about many rows at once, and is answered as for each row alone.
select test.same_sight('PRJ-02''s own records and people');
