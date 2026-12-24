-- ASK-06 — V762 (tracker row 41; V624 (4), (5)): an ask for feedback or help is seen by the asker, the person asked and
-- the people named, and by nobody else, an admin included: in the discussion, Activity and its search, the history of a
-- change, the bell, Recently deleted, Undo. A decision stays the team's. An ask nobody answered says so to its asker.
-- Every value is made up.
-- Sabotages: an-ask-is-seen-by-everyone-on-the-task, an-admin-sees-every-ask, an-ask-tells-the-tasks-owner,
-- an-ask-in-the-discussion-without-its-rule, no-answer-yet-is-never-said.
select set_config('v2.test_now', '2026-10-05 09:00:00+03', true);   -- a Monday; the weekend is Friday and Saturday
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_ask6', 'Test Ask Desk Six', 'فريق الأسئلة السادس');
select set_config('t.own', test.person('Test Ask Six Owner', 'manager')::text, true);
select set_config('t.mem', test.person('Test Ask Six Member', 'member')::text, true);
select set_config('t.peer', test.person('Test Ask Six Peer', 'member')::text, true);
select set_config('t.named', test.person('Test Ask Six Named', 'member')::text, true);
select set_config('t.other', test.person('Test Ask Six Other', 'member')::text, true);
select set_config('t.admin', test.person('Test Ask Six Admin', 'admin')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_ask6')
where id in (current_setting('t.own')::uuid, current_setting('t.mem')::uuid, current_setting('t.peer')::uuid,
             current_setting('t.named')::uuid, current_setting('t.other')::uuid);
insert into core.setting (key, department_id, value, valid_from, reason, created_by)
values ('notify.kinds_enabled', test.department('commercial'),
        (select default_value from core.setting_def where key = 'notify.kinds_enabled'),
        core.riyadh_today(), 'made up: every kind is on', current_setting('t.admin')::uuid);

-- the task is the manager's; the member and the others help on it, so all of them see it and may write on it
select test.as_person(current_setting('t.own')::uuid);
select set_config('t.t', api.task_create('{"title": "Made-up shared task", "work_type": "internal"}') ->> 'id', true);
select api.task_helpers_set(current_setting('t.t')::uuid, array[current_setting('t.mem')::uuid, current_setting('t.other')::uuid]);

create function pg_temp.sees(p_person text) returns text language plpgsql as $$
declare r text;
begin
  perform test.as_person(current_setting(p_person)::uuid);
  select coalesce(string_agg(c ->> 'body', ',' order by c ->> 'body'), '-') into r
  from jsonb_array_elements(api.comments('task', current_setting('t.t')::uuid) -> 'comments') c;
  return r;
end $$;
grant execute on function pg_temp.sees(text) to public;

select test.as_person(current_setting('t.mem')::uuid);
select set_config('t.f', api.comment_add('task', current_setting('t.t')::uuid, 'zebrafeedback', current_setting('t.peer')::uuid,
  p_mentions => array[current_setting('t.named')::uuid], p_ask_kind => 'feedback')::text, true);
select api.comment_add('task', current_setting('t.t')::uuid, 'zebradecision', current_setting('t.other')::uuid, p_ask_kind => 'decision');

-- the discussion
select test.eq(pg_temp.sees('t.mem'), 'zebradecision,zebrafeedback', 'the asker sees both');
select test.eq(pg_temp.sees('t.peer'), 'zebradecision,zebrafeedback', 'the person asked sees both');
select test.eq(pg_temp.sees('t.named'), 'zebradecision,zebrafeedback', 'the person named sees both');
select test.eq(pg_temp.sees('t.other'), 'zebradecision', 'a colleague on the same task sees the decision only');
select test.eq(pg_temp.sees('t.own'), 'zebradecision', 'the task''s own Responsible sees the decision only');
select test.eq(pg_temp.sees('t.admin'), 'zebradecision', 'an admin who is not named sees the decision only');

-- Activity, its search and its count (its download holds the same rows)
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(jsonb_array_length(api.activity(p_q => 'zebrafeedback')), 0, 'Activity finds nothing of it for an admin');
select test.eq(api.activity_total(p_q => 'zebrafeedback'), 0, 'nor counts it');
select test.eq(jsonb_array_length(api.activity(p_q => 'zebradecision')), 1, 'while the decision is there');
select test.ok(not exists (select 1 from jsonb_array_elements(api.activity(p_limit => 500)) a
  where a ->> 'request_id' = current_setting('t.f')::jsonb ->> 'request_id'), 'not even that something was asked');
select test.ok(api.record_history('task', current_setting('t.t')::uuid)::text !~ 'zebrafeedback', 'nor does the task''s history');

-- the bell: the person asked and the person named are told, the task's Responsible is not
select test.as_owner();
select test.eq((select string_agg(p.full_name_en || ' ' || n.kind, ', ' order by p.full_name_en) from notify.notification n
                join core.person p on p.id = n.person_id
                where n.request_id = (current_setting('t.f')::jsonb ->> 'request_id')::uuid),
  'Test Ask Six Named mentioned, Test Ask Six Peer asked', 'only its people are told');
select test.ok(not exists (select 1 from work.task_helper where task_id = current_setting('t.t')::uuid
  and person_id = current_setting('t.named')::uuid), 'a person named to read it is not made a helper');

-- a stranger asking the same person is not told an ask is open; an admin holding its id does nothing with it
select test.as_person(current_setting('t.other')::uuid);
select test.runs(format('select api.comment_add(%L, %L, %L, %L, p_ask_kind => %L)', 'task', current_setting('t.t'), 'zebrahelp',
  current_setting('t.peer'), 'help'), 'a second asker is not refused, which would say that the first ask is there');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(format('select api.comment_remove(%L)', current_setting('t.f')::jsonb ->> 'id'), 'P0002',
  'an admin does not remove an ask they cannot see', 'common.not_found');
select test.raises(format('select api.comment_decide(%L, true)', current_setting('t.f')::jsonb ->> 'id'), 'P0002',
  'nor marks it', 'common.not_found');
select test.raises(format('select api.undo(%L)', current_setting('t.f')::jsonb ->> 'request_id'), '42501', 'nor undoes it', 'undo.not_allowed');
select test.as_person(current_setting('t.mem')::uuid);
select test.raises(format('select api.comment_decide(%L, true)', current_setting('t.f')::jsonb ->> 'id'), 'P0001',
  'an ask for its people only is not the record''s decision', 'comment.decision_for_everyone');

-- (a row's created_at is the real clock's, so the test puts these two on its own Monday)
select test.as_owner();
alter table core.comment disable trigger stamp;
update core.comment set created_at = '2026-10-05 09:00:00+03' where entity_id = current_setting('t.t')::uuid;
alter table core.comment enable trigger stamp;
create function pg_temp.unanswered(p_body text) returns text language sql as $$
  select a ->> 'no_answer' from jsonb_array_elements(api.open_asks() -> 'by_me') a where a ->> 'body' = p_body $$;
grant execute on function pg_temp.unanswered(text) to public;
select test.as_person(current_setting('t.mem')::uuid);

-- no answer yet: after two working days, to the asker; asking again tells the person once more and starts over
select test.eq(pg_temp.unanswered('zebrafeedback'), 'false', 'nothing is said on the day');
select test.raises(format('select api.comment_ask_again(%L)', current_setting('t.f')::jsonb ->> 'id'), 'P0001',
  'too early to ask again', 'comment.ask_again_early');
select set_config('v2.test_now', '2026-10-07 23:00:00+03', true);
select test.eq(pg_temp.unanswered('zebrafeedback'), 'false', 'nor on the second working day');
select set_config('v2.test_now', '2026-10-08 09:00:00+03', true);
select test.eq(pg_temp.unanswered('zebrafeedback'), 'true', 'two working days without an answer are said');
select test.as_person(current_setting('t.peer')::uuid);
select test.raises(format('select api.comment_ask_again(%L)', current_setting('t.f')::jsonb ->> 'id'), '42501',
  'only the asker asks again', 'comment.not_yours');
select test.as_person(current_setting('t.mem')::uuid);
select api.comment_ask_again((current_setting('t.f')::jsonb ->> 'id')::uuid);
select test.as_owner();
select test.eq((select count(*)::int from notify.notification where person_id = current_setting('t.peer')::uuid and kind = 'asked'
  and label_args ->> 'preview' = 'zebrafeedback'), 2, 'the person asked is told once more');
select set_config('v2.test_now', '2026-10-12 09:00:00+03', true);   -- Thursday + Sunday + Monday: the weekend is not counted
select test.as_person(current_setting('t.mem')::uuid);
select test.ok(exists (select 1 from jsonb_array_elements(api.open_asks() -> 'by_me') a where a ->> 'body' = 'zebrafeedback'
  and a ->> 'no_answer' = 'false'), 'the days start over, the weekend left out');
select set_config('v2.test_now', '2026-10-13 09:00:00+03', true);
select test.ok(exists (select 1 from jsonb_array_elements(api.open_asks() -> 'by_me') a where a ->> 'body' = 'zebrafeedback'
  and a ->> 'no_answer' = 'true'), 'and pass again');

-- the answer is its people's too; so is the ask in Recently deleted, and a later change of the list moves nothing
select test.as_person(current_setting('t.peer')::uuid);
select api.comment_answer((current_setting('t.f')::jsonb ->> 'id')::uuid, 'zebraanswer');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(jsonb_array_length(api.activity(p_q => 'zebraanswer')), 0, 'the answer stays with its people');
select api.list_save('ask_kind', (x ->> 'id')::uuid, '{"seen_by": null}', (x ->> 'version')::int)
from jsonb_array_elements(api.list('ask_kind', true)) x where x ->> 'key' = 'feedback';
select test.eq(pg_temp.sees('t.other'), 'zebradecision,zebrahelp', 'an ask already sent keeps its reach');
select test.as_person(current_setting('t.mem')::uuid);
select api.comment_remove((current_setting('t.f')::jsonb ->> 'id')::uuid);
select test.as_person(current_setting('t.admin')::uuid);
select test.ok(api.recently_deleted()::text !~ 'zebrafeedback', 'Recently deleted keeps it from an admin');
select test.raises(format('select api.restore(%L, %L)', 'comment', current_setting('t.f')::jsonb ->> 'id'), '42501',
  'and an admin does not bring it back');

-- V790: the log asks about many rows at once, and is answered as for each row alone.
select test.same_sight('ASK-06''s own records and people');
