-- MORE-07 — Landing 84 (V748): which activity types count as a call or a meeting is on the list of types, Call and
-- Meeting to start with. A type an admin adds as a call is counted in the calls and offered to a note of My day; what a
-- type counts as is fixed once an activity uses it, so what was measured stays measured; the last call or meeting type
-- stays on offer. Every value is made up.
-- Sabotages: supabase/tests/sabotage/calls-are-found-by-their-key.sql, a-used-type-changes-what-it-counts-as.sql,
-- the-last-call-type-is-hidden.sql, a-note-becomes-only-a-call-or-a-meeting-by-key.sql, the-meeting-notes-are-found-by-key.sql,
-- the-weekly-calls-are-found-by-key.sql, a-meeting-is-finished-by-key.sql.
select set_config('v2.test_now', '2026-11-18 10:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.am', test.person('Test Account Manager', 'manager')::text, true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_counts', 'Test Counts Desk', 'فريق العدّ');
update core.person set team_id = (select id from core.team where code = 'test_counts') where id = current_setting('t.am')::uuid;
create function pg_temp.type(p text) returns jsonb language sql as
$$ select x from jsonb_array_elements(api.list('activity_type', true)) x where x ->> 'key' = p $$;
grant execute on function pg_temp.type(text) to public;

select test.as_person(current_setting('t.admin')::uuid);
select test.eq((select string_agg(x ->> 'key', ',' order by x ->> 'key') from jsonb_array_elements(api.list('activity_type')) x
                where x ->> 'counts_as' is not null), 'call,meeting', 'Call and Meeting, to start with');
select api.list_save('activity_type', null, '{"key": "video_call", "name_en": "Video call", "name_ar": "مكالمة مرئية", "sort": 15, "counts_as": "call"}');
select api.list_save('activity_type', null, '{"key": "site_meeting", "name_en": "Site meeting", "name_ar": "اجتماع ميداني", "sort": 5, "counts_as": "meeting"}');
select test.raises($$select api.list_save('activity_type', null, '{"key": "x", "name_en": "x", "name_ar": "x", "counts_as": "party"}')$$,
  'P0001', 'a call, a meeting or neither', 'list.invalid');
select test.as_person(current_setting('t.am')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Counts Co', 'sides',
  jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate', 'owner_id', current_setting('t.am'))))) ->> 'id', true);
select api.activity_log(current_setting('t.p')::uuid, 'video_call', null, '2026-11-09', 'made up');
select api.activity_log(current_setting('t.p')::uuid, 'site_meeting', null, '2026-11-10', 'made up');
select test.as_owner();
select test.eq(measure.partner_calls(null, 'person', current_setting('t.am')::uuid, date '2026-11-01', date '2026-11-18')::text,
  '(1,t,1)', 'the video call is a call; the site meeting is not');
select test.eq((select count(*)::int from measure.work_meeting_notes_on_time_items(null, 'person', current_setting('t.am')::uuid,
  date '2026-11-01', date '2026-11-18')), 1, 'the site meeting is a meeting');
select test.eq((select i.counted from measure.work_pipeline_updates_items('{"weekly_target": 1}', 'person', current_setting('t.am')::uuid,
  date '2026-11-08', date '2026-11-12') i), true, 'and the video call is the week''s update');

-- a note of My day becomes any type that counts as one
select test.as_person(current_setting('t.am')::uuid);
select set_config('t.n', api.note_capture('sticky', '{"title": "Made-up notes"}') ->> 'id', true);
select test.eq(api.note_turn_into(current_setting('t.n')::uuid, 'activity', jsonb_build_object('partner_id', current_setting('t.p'),
  'type', 'video_call')) ->> 'type', 'video_call', 'a note is logged as a video call');
select test.raises(format('select api.note_turn_into(%L, %L, %L)', current_setting('t.n'), 'activity',
  jsonb_build_object('partner_id', current_setting('t.p'), 'type', 'decision')), 'P0001', 'never as a type that counts as neither',
  'note.turn_into_type_invalid');
-- a finished meeting takes the first meeting type on offer
select set_config('t.m', api.note_capture('meeting', jsonb_build_object('title', 'Made-up meeting', 'meeting_partner_id', current_setting('t.p'))) ->> 'id', true);
select set_config('t.f', api.note_finish_meeting(current_setting('t.m')::uuid, '{}') ->> 'activity_id', true);
select test.as_owner();
select test.eq((select ty.key from core.note n join partner.activity_type ty on ty.id = n.activity_type_id
                where n.id = current_setting('t.f')::uuid), 'site_meeting', 'a finished meeting is the first meeting type');

-- fixed once used; the last of a kind stays
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(format('select api.list_save(%L, %L, %L, %s)', 'activity_type', pg_temp.type('video_call') ->> 'id', '{"counts_as": null}', pg_temp.type('video_call') ->> 'version'),
  'P0001', 'an old call stays a call', 'list.counts_as_fixed');
select test.runs(format('select api.list_save(%L, %L, %L, %s)', 'activity_type', pg_temp.type('visit') ->> 'id', '{"counts_as": "meeting"}', pg_temp.type('visit') ->> 'version'),
  'a type nobody has used may still change');
select test.runs(format('select api.list_save(%L, %L, %L, %s)', 'activity_type', pg_temp.type('video_call') ->> 'id', '{"active": false}', pg_temp.type('video_call') ->> 'version'),
  'a used type is hidden');
select test.raises(format('select api.list_save(%L, %L, %L, %s)', 'activity_type', pg_temp.type('call') ->> 'id', '{"active": false}', pg_temp.type('call') ->> 'version'),
  'P0001', 'but the last call type stays on offer', 'list.last_counts_as');
select test.as_owner();
select test.eq(measure.partner_calls(null, 'person', current_setting('t.am')::uuid, date '2026-11-01', date '2026-11-10')::text,
  '(1,t,1)', 'hidden, its old calls are still calls');
