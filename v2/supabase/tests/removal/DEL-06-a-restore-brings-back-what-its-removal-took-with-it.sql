-- DEL-06 — Landing 64 (the review of 2 Dec, B14): a restore brings back what its removal took with it. Removing a
-- TEST task removes its action items, its helper links and the reminder of its follow-up in the same request; Undo
-- brought all of them back, Restore from Recently deleted brought back the task alone. Now the restore brings back
-- every row that removal took that belongs to the task, in one request, so one Undo of the restore takes all of it
-- away again. Another task removed in the same request is its own restore; a step removed earlier, by hand, stays
-- removed. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-restore-leaves-what-went-with-it.sql,
--            supabase/tests/sabotage/a-restore-brings-back-its-neighbours.sql,
--            supabase/tests/sabotage/a-restore-brings-back-what-was-removed-before.sql.
select set_config('v2.test_now', '2026-12-22 09:00:00+03', true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_whole', 'Test Whole Restore Desk', 'فريق الاستعادة');
select set_config('t.mem', test.person('Test Whole Member', 'member')::text, true);
select set_config('t.peer', test.person('Test Whole Peer', 'member')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_whole'), is_test = true
where id in (current_setting('t.mem')::uuid, current_setting('t.peer')::uuid);

select test.as_person(current_setting('t.mem')::uuid);
select set_config('t.t', api.task_create(jsonb_build_object('title', 'Made-up task with steps')) ->> 'id', true);
select set_config('t.other', api.task_create(jsonb_build_object('title', 'Made-up task removed beside it')) ->> 'id', true);
select set_config('t.early', api.action_item_add(current_setting('t.t')::uuid,
  jsonb_build_object('text', 'Made-up step removed earlier')) ->> 'id', true);
select api.action_item_add(current_setting('t.t')::uuid, jsonb_build_object('text', 'Made-up step one'));
select api.action_item_add(current_setting('t.t')::uuid, jsonb_build_object('text', 'Made-up step two'));
select api.action_item_add(current_setting('t.other')::uuid, jsonb_build_object('text', 'Made-up step of the other task'));
select api.task_helpers_set(current_setting('t.t')::uuid, array[current_setting('t.peer')::uuid]);
-- a follow-up on the task: a private reminder note about it
select set_config('t.fu', api.note_capture('reminder', jsonb_build_object('title', 'Follow-up',
  'remind_at', '2026-12-24 09:00:00+03',
  'about', jsonb_build_object('entity', 'task', 'id', current_setting('t.t')))) ->> 'id', true);
-- one step is removed by hand first: that removal is its own, not the task's
select api.action_items_remove(array[current_setting('t.early')::uuid], 'made up: not needed');
select test.eq(jsonb_array_length(api.task(current_setting('t.t')::uuid) -> 'action_items'), 2, 'the task has two steps left');

-- both tasks are removed in ONE request
select api.test_tasks_remove(array[current_setting('t.t')::uuid, current_setting('t.other')::uuid], 'made up: remove both');
select test.as_owner();
select test.eq((select count(*)::int from core.reminder r where r.note_id = current_setting('t.fu')::uuid
                and r.deleted_at is not null), 1, 'the follow-up''s reminder went with the task');

-- the first task is restored from Recently deleted
select test.as_person(current_setting('t.mem')::uuid);
select set_config('t.r', api.restore('task', current_setting('t.t')::uuid, 'made up: back')::text, true);
select test.as_owner();
select test.eq((select deleted_at is not null from work.action_item where id = current_setting('t.early')::uuid), true,
  'a step removed earlier, by hand, is not brought back by the task''s restore');
select test.eq((select deleted_at is not null from work.task where id = current_setting('t.other')::uuid), true,
  'another task removed in the same request stays removed: it is its own restore');
select test.eq((select count(*)::int from work.action_item where task_id = current_setting('t.other')::uuid
                and deleted_at is null), 0, 'and so do that other task''s steps');
select test.as_person(current_setting('t.mem')::uuid);
select test.eq(jsonb_array_length(api.task(current_setting('t.t')::uuid) -> 'action_items'), 2,
  'the restored task has its action items back');
select test.eq(api.task(current_setting('t.t')::uuid) -> 'helpers', jsonb_build_array(current_setting('t.peer')),
  'and its helper');
select test.as_owner();
select test.eq((select count(*)::int from core.reminder r where r.note_id = current_setting('t.fu')::uuid
                and r.deleted_at is null), 1, 'and the reminder of its follow-up');
select test.eq((current_setting('t.r')::jsonb ->> 'restored_with')::int, 4,
  'the restore says how many rows came back with the record');
select test.eq((select count(distinct c.request_id)::int from audit.change c
                where c.action = 'restore' and c.row_id in (
                  select id from work.action_item where task_id = current_setting('t.t')::uuid
                  union select current_setting('t.t')::uuid)), 1,
  'the task and what came back with it are one request');

-- one Undo of the restore takes all of it away again
select test.as_person(current_setting('t.mem')::uuid);
select api.undo((current_setting('t.r')::jsonb ->> 'request_id')::uuid);
select test.as_owner();
select test.eq((select deleted_at is not null from work.task where id = current_setting('t.t')::uuid), true,
  'undoing the restore removes the task again');
select test.eq((select count(*)::int from work.action_item where task_id = current_setting('t.t')::uuid
                and deleted_at is null), 0, 'with its action items');
select test.eq((select count(*)::int from work.task_helper where task_id = current_setting('t.t')::uuid
                and deleted_at is null), 0, 'and its helper');
