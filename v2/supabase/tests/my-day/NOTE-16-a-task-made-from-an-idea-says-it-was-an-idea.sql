-- NOTE-16 — The task shows the idea it became (Landing 61, V433, V454): a task made from an idea by Turn into names
-- the note it came from and says it was an idea, to the one who may see the note; a task made from a plain note says
-- it was not; and a private idea is its author's alone, so a colleague who may see the task is shown no note at all
-- (the words of a private note never leave their author). Every value is made up.
-- Sabotage: supabase/tests/sabotage/a-from-note-never-says-idea.sql, a-from-note-shows-a-private-idea.sql.
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_idea_desk', 'Test Idea Desk', 'فريق الأفكار');
select set_config('t.author', test.person('Test Author', 'member')::text, true);
select set_config('t.mate', test.person('Test Teammate', 'member')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_idea_desk')
where id in (current_setting('t.author')::uuid, current_setting('t.mate')::uuid);

select test.as_person(current_setting('t.author')::uuid);
-- an idea (private by default) turned into a task
select set_config('t.idea', api.note_capture('idea', jsonb_build_object('title', 'Made-up idea for a newsletter')) ->> 'id', true);
select set_config('t.task1', api.note_turn_into(current_setting('t.idea')::uuid, 'task', '{}'::jsonb) ->> 'id', true);
select test.eq(api.from_note('task', current_setting('t.task1')::uuid) ->> 'id', current_setting('t.idea'),
  'the task shows the note it came from');
select test.eq(api.from_note('task', current_setting('t.task1')::uuid) ->> 'idea', 'true', 'and says it was an idea');

-- a plain note turned into a task is not an idea
select set_config('t.note', api.note_capture('sticky', jsonb_build_object('title', 'Made-up follow-up list')) ->> 'id', true);
select set_config('t.task2', api.note_turn_into(current_setting('t.note')::uuid, 'task', '{}'::jsonb) ->> 'id', true);
select test.eq(api.from_note('task', current_setting('t.task2')::uuid) ->> 'idea', 'false', 'a plain note is not an idea');

-- the author shares the task with a teammate (a helper); the private idea stays private
select api.task_helpers_set(current_setting('t.task1')::uuid, array[current_setting('t.mate')::uuid]);
select test.as_person(current_setting('t.mate')::uuid);
select test.eq(api.task(current_setting('t.task1')::uuid) ->> 'title', 'Made-up idea for a newsletter',
  'the teammate can read the task');
select test.ok(api.from_note('task', current_setting('t.task1')::uuid) is null,
  'but is shown no note: a private idea is its author''s alone');
