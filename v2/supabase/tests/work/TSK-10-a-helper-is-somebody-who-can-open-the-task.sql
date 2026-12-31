-- TSK-10 — a helper is somebody who can open the task (V875). A person with no access to Tasks, or of another department, is refused in words, is
-- told nothing, and the others asked for in the same save are not added either; a colleague is added as before, and one
-- whose access was taken away later can still be removed. Every value is made up.
-- Sabotage: supabase/tests/sabotage/a-helper-cannot-open-the-task.sql.
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_desk', 'Test Desk', 'فريق الاختبار');
select set_config('t.own', test.person('Test Owner', 'member')::text, true);
select set_config('t.mate', test.person('Test Mate', 'member')::text, true);
select set_config('t.shut', test.person('Test No Tasks', 'member')::text, true);
select set_config('t.far', test.person('Test Far Member', 'member', 'test_other_dept')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_desk')
where id in (current_setting('t.own')::uuid, current_setting('t.mate')::uuid, current_setting('t.shut')::uuid);
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.shut')::uuid, 'tasks', 'none', 'Made up');

select test.as_person(current_setting('t.own')::uuid);
select set_config('t.t', api.task_create(jsonb_build_object('title', 'Made-up plan')) ->> 'id', true);
select test.raises(format('select api.task_helpers_set(%L, array[%L, %L]::uuid[])', current_setting('t.t'),
  current_setting('t.mate'), current_setting('t.shut')), 'P0001',
  'someone who cannot open the task does not become its helper', 'task.helper_cannot_see');
select test.raises(format('select api.task_helpers_set(%L, array[%L]::uuid[])', current_setting('t.t'),
  current_setting('t.far')), 'P0001', 'nor does someone of another department, who could not open it either',
  'task.helper_cannot_see');
select test.as_owner();
select test.eq((select count(*)::int from work.task_helper where task_id = current_setting('t.t')::uuid), 0,
  'and nothing of that save is kept');
select test.eq((select count(*)::int from notify.notification where person_id = current_setting('t.shut')::uuid), 0,
  'nor is anybody told of a task they cannot open');

select test.as_person(current_setting('t.own')::uuid);
select test.eq((api.task_helpers_set(current_setting('t.t')::uuid, array[current_setting('t.mate')::uuid]) ->> 'added')::int,
  1, 'a colleague who can open it helps');
select test.as_owner();
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.mate')::uuid, 'tasks', 'none', 'Made up');
select test.as_person(current_setting('t.own')::uuid);
select test.runs(format('select api.task_helpers_set(%L, array[%L]::uuid[])', current_setting('t.t'),
  current_setting('t.mate')), 'a helper who lost their access stays in a list saved again');
select test.runs(format('select api.task_helpers_set(%L, array[]::uuid[])', current_setting('t.t')),
  'and can be removed');
