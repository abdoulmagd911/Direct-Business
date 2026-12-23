-- ASK-04 — Landing 64 (the review of 2 Dec, B15): an open question on a removed record waits on nobody. My day's
-- "Waiting on me" and "Waiting on others" listed a question whose task had been removed; the row led to a page that
-- is not there. Now the two lists hold questions on records that are still there; restoring the record brings its
-- question back, unanswered, as it was. Every value is made up.
-- Sabotage: supabase/tests/sabotage/an-open-question-waits-on-a-removed-record.sql.
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_ask4', 'Test Ask Removed Desk', 'فريق السؤال المحذوف');
select set_config('t.mem', test.person('Test Ask Removed Member', 'member')::text, true);
select set_config('t.peer', test.person('Test Ask Removed Peer', 'member')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_ask4')
where id in (current_setting('t.mem')::uuid, current_setting('t.peer')::uuid);

select test.as_person(current_setting('t.mem')::uuid);
select set_config('t.t', api.task_create(jsonb_build_object('title', 'Made-up task with a question',
  'work_type', 'internal')) ->> 'id', true);
select set_config('t.keep', api.task_create(jsonb_build_object('title', 'Made-up task that stays',
  'work_type', 'internal')) ->> 'id', true);
select api.task_helpers_set(current_setting('t.t')::uuid, array[current_setting('t.peer')::uuid]);
select api.task_helpers_set(current_setting('t.keep')::uuid, array[current_setting('t.peer')::uuid]);
select api.comment_add('task', current_setting('t.t')::uuid, 'Made-up: is the visa ready?', current_setting('t.peer')::uuid);
select api.comment_add('task', current_setting('t.keep')::uuid, 'Made-up: is the room booked?', current_setting('t.peer')::uuid);
select test.eq(jsonb_array_length(api.open_asks() -> 'by_me'), 2, 'two questions wait on the colleague');

-- the first task is removed with its question still open
select api.tasks_remove(array[current_setting('t.t')::uuid], 'made up: not needed');
select test.eq(jsonb_array_length(api.open_asks() -> 'by_me'), 1,
  'a question on a removed record is not waiting on others');
select test.eq(api.open_asks() -> 'by_me' -> 0 ->> 'body', 'Made-up: is the room booked?',
  'the asker is left the question on the record that is still there');
select test.as_person(current_setting('t.peer')::uuid);
select test.eq(jsonb_array_length(api.open_asks() -> 'to_me'), 1,
  'a question on a removed record is not waiting on me');

-- restoring the task brings its question back, still open
select test.as_person(current_setting('t.mem')::uuid);
select api.restore('task', current_setting('t.t')::uuid, 'made up: back');
select test.eq(jsonb_array_length(api.open_asks() -> 'by_me'), 2, 'the restored task''s question waits again');
