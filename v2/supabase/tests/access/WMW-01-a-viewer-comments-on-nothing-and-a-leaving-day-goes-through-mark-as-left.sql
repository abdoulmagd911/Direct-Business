-- WMW-01 — Landing 65 (V671), who may write. (1) F-02: a comment on a partner takes Own or more on the record — a
-- Viewer by role, and a member an admin set to View on Clients, read the comments and write none: no comment, no
-- question, no decision; the owner and a colleague at Own write as before; a note shared with the team keeps its own
-- rule (the people it is shared with comment, whatever their role). (2) R4: a leaving day of today or earlier, written
-- on the record of someone who has not left, is refused — that is Mark as left's; a day still to come is accepted, and
-- so is correcting or clearing the day of someone who has already left. (3) R10: a signed-in person cannot call the
-- unlogged-tasks list for somebody else; their own count still reads. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-viewer-comments-on-a-partner.sql,
--            a-leaving-day-skips-mark-as-left.sql, a-leaving-day-cannot-be-corrected.sql,
--            anyone-reads-anyones-unlogged-tasks.sql.
select set_config('v2.test_now', '2026-12-23 09:00:00+03', true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_wmw', 'Test Who May Write Desk', 'فريق من يكتب');
select set_config('t.admin', test.person('Test Wmw Admin', 'admin')::text, true);
select set_config('t.own', test.person('Test Wmw Owner', 'member')::text, true);
select set_config('t.peer', test.person('Test Wmw Peer', 'member')::text, true);
select set_config('t.low', test.person('Test Wmw Lowered', 'member')::text, true);
select set_config('t.view', test.person('Test Wmw Viewer', 'viewer')::text, true);
select set_config('t.gone', test.person('Test Wmw Leaver', 'member')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_wmw')
where id in (current_setting('t.own')::uuid, current_setting('t.peer')::uuid, current_setting('t.low')::uuid,
             current_setting('t.view')::uuid, current_setting('t.gone')::uuid);
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.low')::uuid, 'clients', 'view', 'made up: reads clients only');

-- ------------------------------------------------------------------ (1) a comment on a partner
select test.as_person(current_setting('t.own')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Wmw Traders',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate',
                                                'owner_id', current_setting('t.own'))))) ->> 'id', true);
select set_config('t.s', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Wmw Supplies',
  'sides', jsonb_build_array(jsonb_build_object('side', 'supplier_partner', 'type', 'supplier',
                                                'owner_id', current_setting('t.own'))))) ->> 'id', true);
select test.eq((api.comments('partner', current_setting('t.p')::uuid) ->> 'can_write')::boolean, true,
  'the owner of a partner may comment on it');
select set_config('t.c', api.comment_add('partner', current_setting('t.p')::uuid, 'Made-up: first word') ->> 'id', true);

select test.as_person(current_setting('t.peer')::uuid);
select test.eq((api.comments('partner', current_setting('t.p')::uuid) ->> 'can_write')::boolean, true,
  'a colleague at Own on Clients may comment on a partner they do not own');
select test.runs(format('select api.comment_add(%L, %L, %L)', 'partner', current_setting('t.p'), 'Made-up: a colleague''s word'),
  'and does');

select test.as_person(current_setting('t.view')::uuid);
select test.eq(jsonb_array_length(api.comments('partner', current_setting('t.p')::uuid) -> 'comments'), 2,
  'a Viewer reads a partner''s comments');
select test.eq((api.comments('partner', current_setting('t.p')::uuid) ->> 'can_write')::boolean, false,
  'a Viewer is not offered the comment box on a partner');
select test.eq((api.comments('partner', current_setting('t.p')::uuid) ->> 'can_decide')::boolean, false,
  'nor the decision mark');
select test.raises(format('select api.comment_add(%L, %L, %L)', 'partner', current_setting('t.p'), 'Made up'),
  '42501', 'a Viewer comments on no client', 'access.needs_level');
select test.raises(format('select api.comment_add(%L, %L, %L)', 'partner', current_setting('t.s'), 'Made up'),
  '42501', 'and on no supplier', 'access.needs_level');
select test.raises(format('select api.comment_add(%L, %L, %L, %L)', 'partner', current_setting('t.p'), 'Made up?',
  current_setting('t.own')), '42501', 'a Viewer asks no question on a partner', 'access.needs_level');
select test.raises(format('select api.comment_decide(%L, true)', current_setting('t.c')),
  '42501', 'and marks no decision', 'access.needs_level');

select test.as_person(current_setting('t.low')::uuid);
select test.eq((api.comments('partner', current_setting('t.p')::uuid) ->> 'can_write')::boolean, false,
  'a member an admin set to View on Clients is not offered the box either');
select test.raises(format('select api.comment_add(%L, %L, %L)', 'partner', current_setting('t.p'), 'Made up'),
  '42501', 'and comments on no client', 'access.needs_level');

select test.as_owner();
select test.eq((select count(*)::int from core.comment where entity_id in (current_setting('t.p')::uuid,
  current_setting('t.s')::uuid) and deleted_at is null), 2, 'nothing a reader tried was kept');

-- a note shared with the team keeps its own rule: the people it is shared with comment, a Viewer among them
select test.as_person(current_setting('t.own')::uuid);
select set_config('t.n', api.note_capture('sticky', jsonb_build_object('title', 'Made-up shared thought',
  'visibility', 'team')) ->> 'id', true);
select test.as_person(current_setting('t.view')::uuid);
select test.eq((api.comments('my_note', current_setting('t.n')::uuid) ->> 'can_write')::boolean, true,
  'a teammate who is a Viewer may still comment on a note shared with the team');
select test.runs(format('select api.comment_add(%L, %L, %L)', 'my_note', current_setting('t.n'), 'Made-up reply'),
  'and does');

-- ------------------------------------------------------------------ (2) a leaving day goes through Mark as left
select test.as_owner();
select set_config('t.v', (select version from core.person where id = current_setting('t.gone')::uuid)::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(format('select api.person_update(%L, %L::jsonb, %s, %L)', current_setting('t.gone'),
  jsonb_build_object('left_on', core.riyadh_today()), current_setting('t.v'), 'made up: left'),
  'P0001', 'a leaving day of today on the record of someone who has not left is refused', 'person.leave_by_marking_left');
select test.raises(format('select api.person_update(%L, %L::jsonb, %s, %L)', current_setting('t.gone'),
  jsonb_build_object('left_on', core.riyadh_today() - 1), current_setting('t.v'), 'made up: left'),
  'P0001', 'so is a day before today', 'person.leave_by_marking_left');
select test.as_owner();
select test.eq((select left_on is null and can_sign_in from core.person where id = current_setting('t.gone')::uuid), true,
  'and nothing was written: no leaving day, sign-in as it was');
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.v', (api.person_update(current_setting('t.gone')::uuid,
  jsonb_build_object('left_on', core.riyadh_today() + 14), current_setting('t.v')::int, 'made up: resigned')
  ->> 'version'), true);
select test.as_owner();
select test.eq((select left_on from core.person where id = current_setting('t.gone')::uuid), core.riyadh_today() + 14,
  'a leaving day still to come is written on the record');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(format('select api.person_update(%L, %L::jsonb, %s, %L)', current_setting('t.gone'),
  jsonb_build_object('left_on', core.riyadh_today()), current_setting('t.v'), 'made up: sooner'),
  'P0001', 'bringing that day forward to today is Mark as left''s too', 'person.leave_by_marking_left');
select test.runs(format('select api.person_leave(%L, %L, %L)', current_setting('t.gone'), 'made up: left today',
  core.riyadh_today()), 'Mark as left takes today');
select test.as_owner();
select test.eq((select left_on = core.riyadh_today() and not can_sign_in from core.person
  where id = current_setting('t.gone')::uuid), true, 'the day is on the record and sign-in is off');
select set_config('t.v', (select version from core.person where id = current_setting('t.gone')::uuid)::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select test.runs(format('select api.person_update(%L, %L::jsonb, %s, %L)', current_setting('t.gone'),
  jsonb_build_object('left_on', core.riyadh_today() - 2), current_setting('t.v'), 'made up: the day was wrong'),
  'the day of someone who has already left can be corrected');
select test.as_owner();
select test.eq((select left_on from core.person where id = current_setting('t.gone')::uuid), core.riyadh_today() - 2,
  'and the corrected day is on the record');
select set_config('t.v', (select version from core.person where id = current_setting('t.gone')::uuid)::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select test.runs(format('select api.person_update(%L, %L::jsonb, %s, %L)', current_setting('t.gone'),
  jsonb_build_object('left_on', null), current_setting('t.v'), 'made up: came back'),
  'and cleared when they come back');

-- ------------------------------------------------------------------ (3) the unlogged list
select test.as_person(current_setting('t.peer')::uuid);
select test.raises(format('select count(*) from work.weekly_unlogged_list(%L)', current_setting('t.own')),
  '42501', 'a signed-in person cannot call the unlogged list for somebody else', '%permission denied%');
select test.eq((api.weekly_unlogged() ->> 'total')::int, 0, 'their own count still reads');
