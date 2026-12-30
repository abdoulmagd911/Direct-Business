-- ASK-05 — V761 (tracker row 41): an ask says what is asked for and by when; the asked person sees both in the open
-- asks and in the notice; a decision is answered Yes or No, words optional; the kinds are a list an admin edits.
-- Every value is made up.
-- Sabotages: a-decision-is-answered-without-yes-or-no, a-late-ask-says-nothing, a-day-already-past-is-taken.
select set_config('v2.test_now', '2026-10-05 09:00:00+03', true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_ask5', 'Test Ask Desk Five', 'فريق الأسئلة الخامس');
select set_config('t.mem', test.person('Test Ask Five Member', 'member')::text, true);
select set_config('t.peer', test.person('Test Ask Five Peer', 'member')::text, true);
select set_config('t.admin', test.person('Test Ask Five Admin', 'admin')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_ask5')
where id in (current_setting('t.mem')::uuid, current_setting('t.peer')::uuid);
insert into core.setting (key, department_id, value, valid_from, reason, created_by)
values ('notify.kinds_enabled', test.department('commercial'),
        (select default_value from core.setting_def where key = 'notify.kinds_enabled'),
        core.riyadh_today(), 'made up: every kind is on', current_setting('t.admin')::uuid);

select test.as_person(current_setting('t.mem')::uuid);
select set_config('t.t', api.task_create('{"title": "Made-up quote", "work_type": "internal"}') ->> 'id', true);
select test.eq((select string_agg(k ->> 'key', ',') from jsonb_array_elements(api.comments('task', current_setting('t.t')::uuid) -> 'ask_kinds') k),
  'decision,feedback,help', 'the record offers the kinds in their order');

-- what is refused
select test.raises(format('select api.comment_add(%L, %L, %L, %L, p_ask_kind => %L)', 'task', current_setting('t.t'), 'Made up',
  current_setting('t.peer'), 'no_such_kind'), 'P0001', 'a kind that is not on the list is refused', 'comment.ask_kind_unknown');
select test.raises(format('select api.comment_add(%L, %L, %L, %L, p_answer_by => %L)', 'task', current_setting('t.t'), 'Made up',
  current_setting('t.peer'), '2026-10-04'), 'P0001', 'a day already past is refused', 'comment.answer_by_past');

-- a decision by Wednesday
select set_config('t.q', api.comment_add('task', current_setting('t.t')::uuid, 'Made-up: shall we take the offer?',
  current_setting('t.peer')::uuid, p_ask_kind => 'decision', p_answer_by => '2026-10-07') ->> 'id', true);
select test.as_person(current_setting('t.peer')::uuid);
select test.eq(api.open_asks() -> 'to_me' -> 0 ->> 'ask_kind_name', 'Decision', 'the asked person sees what is asked for');
select test.eq(api.open_asks() -> 'to_me' -> 0 ->> 'answer_by', '2026-10-07', 'and by when');
select test.eq(api.open_asks() -> 'to_me' -> 0 ->> 'late', 'false', 'on time until that day has passed');
select test.as_owner();
select test.eq((select label_args ->> 'kind_ar' || ' ' || (label_args ->> 'answer_by') from notify.notification
                where person_id = current_setting('t.peer')::uuid and kind = 'asked'), 'قرار 2026-10-07', 'the notice says both');
select set_config('v2.test_now', '2026-10-08 00:30:00+03', true);
select test.as_person(current_setting('t.peer')::uuid);
select test.eq(api.open_asks() -> 'to_me' -> 0 ->> 'late', 'true', 'an open ask past its day is late');

-- the answer: Yes or No, words optional
select test.raises(format('select api.comment_answer(%L, %L)', current_setting('t.q'), 'Made-up: maybe'), 'P0001',
  'a decision is answered Yes or No', 'comment.yes_or_no');
select set_config('t.r', api.comment_answer(current_setting('t.q')::uuid, '', false) ->> 'request_id', true);
select test.eq(jsonb_array_length(api.open_asks() -> 'to_me'), 0, 'No closes it, without a word more');
select test.as_person(current_setting('t.mem')::uuid);
select test.eq(api.comments('task', current_setting('t.t')::uuid) -> 'comments' -> 0 ->> 'answer_yes', 'false', 'the asker reads the No');
select test.eq(api.comments('task', current_setting('t.t')::uuid) -> 'comments' -> 0 ->> 'late', 'false', 'an answered ask is not late');
select test.as_owner();
select test.eq((select label_args ->> 'yes' from notify.notification where person_id = current_setting('t.mem')::uuid
                and kind = 'question_answered'), 'false', 'and is told so');
select test.as_person(current_setting('t.peer')::uuid);
select api.undo(current_setting('t.r')::uuid);
select test.eq(jsonb_array_length(api.open_asks() -> 'to_me'), 1, 'Undo opens it again');
select api.comment_answer(current_setting('t.q')::uuid, 'Made-up: go', true);

-- feedback is answered in words; a stray Yes is not kept; the nearest day comes first
select test.as_person(current_setting('t.mem')::uuid);
select set_config('t.f', api.comment_add('task', current_setting('t.t')::uuid, 'Made-up: read my draft',
  current_setting('t.peer')::uuid, p_ask_kind => 'feedback') ->> 'id', true);
select set_config('t.t2', api.task_create('{"title": "Made-up second", "work_type": "internal"}') ->> 'id', true);
select api.comment_add('task', current_setting('t.t2')::uuid, 'Made-up: lend a hand', current_setting('t.peer')::uuid,
  p_ask_kind => 'help', p_answer_by => '2026-10-08');
select test.as_person(current_setting('t.peer')::uuid);
select test.eq(api.open_asks() -> 'to_me' -> 0 ->> 'ask_kind_name', 'Help', 'the ask with the nearest day comes first');
select test.raises(format('select api.comment_answer(%L, %L, true)', current_setting('t.f'), ''), 'P0001',
  'feedback needs words', 'comment.body_required');
select api.comment_answer(current_setting('t.f')::uuid, 'Made-up: reads well', true);
select test.as_owner();
select test.ok((select answer_yes is null from core.comment where id = current_setting('t.f')::uuid), 'feedback keeps no Yes');

-- the kinds are a list: an admin adds one and hides one, a question keeps the kind it was given
select test.as_person(current_setting('t.mem')::uuid);
select test.raises($$select api.list_save('ask_kind', null, '{"key": "x", "name_en": "x", "name_ar": "x"}')$$, '42501',
  'a member does not edit the kinds');
select test.as_person(current_setting('t.admin')::uuid);
select api.list_save('ask_kind', null, '{"key": "made_up_check", "name_en": "Made-up check", "name_ar": "فحص متخيل", "answered_with": "yes_no", "sort": 40}');
select api.list_save('ask_kind', (x ->> 'id')::uuid, '{"active": false}', (x ->> 'version')::int)
from jsonb_array_elements(api.list('ask_kind', true)) x where x ->> 'key' = 'feedback';
select test.as_person(current_setting('t.mem')::uuid);
select test.eq((select string_agg(k ->> 'key', ',') from jsonb_array_elements(api.comments('task', current_setting('t.t')::uuid) -> 'ask_kinds') k),
  'decision,help,made_up_check', 'the added kind is offered, the hidden one is not');
select test.eq(api.comments('task', current_setting('t.t')::uuid) -> 'comments' -> 1 ->> 'ask_kind_name', 'Feedback',
  'a question keeps the kind it was given');
