-- TSK-08 — Landing 68 (the review of 2 Dec, B1, marked as blocking work): a task ticked done can be unticked. The
-- door api.task_reopen puts a DONE task back in the status it held before it was finished, read from the task's own
-- status history — never a status the screen picks — and in the list's default open status when it has none. It is
-- the ordinary status move: the same people may do it, it is one history row, and one Undo takes it back (the task
-- is done again, with its closed time). A task that is not done is refused in words, a cancelled one included; so is
-- someone who may not act on the task. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-reopened-task-always-starts-again.sql,
--            supabase/tests/sabotage/any-task-is-reopened.sql,
--            supabase/tests/sabotage/anyone-reopens-a-task.sql.
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_reopen', 'Test Reopen Desk', 'فريق إعادة الفتح');
select set_config('t.mem', test.person('Test Reopen Member', 'member')::text, true);
select set_config('t.peer', test.person('Test Reopen Peer', 'member')::text, true);
select set_config('t.viewer', test.person('Test Reopen Viewer', 'viewer')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_reopen')
where id in (current_setting('t.mem')::uuid, current_setting('t.peer')::uuid, current_setting('t.viewer')::uuid);

select test.as_person(current_setting('t.mem')::uuid);
select set_config('t.a', api.task_create(jsonb_build_object('title', 'Made-up task that was in progress')) ->> 'id', true);
select set_config('t.b', api.task_create(jsonb_build_object('title', 'Made-up task not started')) ->> 'id', true);
select set_config('t.c', api.task_create(jsonb_build_object('title', 'Made-up task cancelled')) ->> 'id', true);

-- in progress, then done by mistake: the untick puts it back In progress
select api.task_status_set(current_setting('t.a')::uuid, 'in_progress');
select api.task_status_set(current_setting('t.a')::uuid, 'done');
select test.ok(api.task(current_setting('t.a')::uuid) ->> 'closed_at' is not null, 'a done task has its closed time');
select set_config('t.r', api.task_reopen(current_setting('t.a')::uuid)::text, true);
select test.eq(api.task(current_setting('t.a')::uuid) ->> 'status', 'in_progress',
  'a reopened task is back in the status it held before it was finished');
select test.ok(api.task(current_setting('t.a')::uuid) ->> 'closed_at' is null, 'and is no longer closed');
select test.eq(jsonb_array_length(api.task(current_setting('t.a')::uuid) -> 'status_history'), 3,
  'the untick is one row of the task''s status history, like any move');

-- one Undo takes the untick back: done again
select api.undo((current_setting('t.r')::jsonb ->> 'request_id')::uuid);
select test.eq(api.task(current_setting('t.a')::uuid) ->> 'meaning', 'done', 'undoing the untick makes the task done again');
select test.ok(api.task(current_setting('t.a')::uuid) ->> 'closed_at' is not null, 'with its closed time back');

-- done straight from Not started: the untick puts it back there
select api.task_status_set(current_setting('t.b')::uuid, 'done');
select api.task_reopen(current_setting('t.b')::uuid);
select test.eq(api.task(current_setting('t.b')::uuid) ->> 'status', 'not_started',
  'a task finished straight from Not started is reopened as Not started');

-- only a done task is reopened this way
select test.raises(format('select api.task_reopen(%L)', current_setting('t.b')), 'P0001',
  'a task that is not done is not reopened', 'task.not_done');
select api.task_status_set(current_setting('t.c')::uuid, 'cancelled', null, 'made up: not needed');
select test.raises(format('select api.task_reopen(%L)', current_setting('t.c')), 'P0001',
  'a cancelled task is not unticked: it carries a reason and is brought back from its own page', 'task.not_done');

-- who may: whoever may act on the task, nobody else
select api.task_status_set(current_setting('t.b')::uuid, 'done');
select test.as_person(current_setting('t.viewer')::uuid);
select test.raises(format('select api.task_reopen(%L)', current_setting('t.b')), '42501',
  'a viewer, who may not act on the task, does not untick it');
select test.as_person(current_setting('t.mem')::uuid);

-- the status it held is no longer in use: the list's default open status takes it
select test.as_owner();
update work.task_status_change c set from_status_id = (select id from work.task_status where key = 'cancelled')
where c.task_id = current_setting('t.b')::uuid
  and c.to_status_id = (select id from work.task_status where key = 'done');
select test.as_person(current_setting('t.mem')::uuid);
select api.task_reopen(current_setting('t.b')::uuid);
select test.eq(api.task(current_setting('t.b')::uuid) ->> 'status', 'not_started',
  'when the status before is not an open one, the default open status takes the task');
