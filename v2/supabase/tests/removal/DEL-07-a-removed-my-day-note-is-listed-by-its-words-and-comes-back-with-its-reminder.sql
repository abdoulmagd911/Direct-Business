-- DEL-07 — Landing 64 (the review of 2 Dec, B16, marked as blocking work): a My day note its author removes is in
-- their Recently deleted, whatever its kind and whoever it was shared with, with Restore — and it is named by the
-- words My day shows for it: its title, else the first line of its words, else its first checklist line. Before, a
-- note with no title was a bare "My day note" that could be neither recognised nor found by the search. A note
-- removed together with its reminder comes back with that reminder. Nobody else is listed a removed note, an admin
-- included (V454). Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-removed-note-without-a-title-has-no-name.sql,
--            supabase/tests/sabotage/a-restored-note-comes-back-without-its-reminder.sql,
--            supabase/tests/sabotage/a-removed-note-still-opens-for-its-author.sql.
select set_config('v2.test_now', '2026-12-22 09:00:00+03', true);
insert into core.team (department_id, code, name_en, name_ar)
values (test.department('commercial'), 'test_bin_notes', 'Test Note Bin Desk', 'فريق سلة الملاحظات');
select set_config('t.mem', test.person('Test Note Bin Member', 'member')::text, true);
select set_config('t.admin', test.person('Test Note Bin Admin', 'admin')::text, true);
update core.person set team_id = (select id from core.team where code = 'test_bin_notes')
where id = current_setting('t.mem')::uuid;

select test.as_person(current_setting('t.mem')::uuid);
select set_config('t.plain', api.note_capture('sticky', jsonb_build_object('title', 'Made-up note with a title')) ->> 'id', true);
select set_config('t.body', api.note_capture('sticky', jsonb_build_object(
  'body', E'\n  Made-up words on the first line\nand more below')) ->> 'id', true);
select set_config('t.idea', api.note_capture('idea', jsonb_build_object('title', 'Made-up idea')) ->> 'id', true);
select set_config('t.team', api.note_capture('sticky', jsonb_build_object('title', 'Made-up team note',
  'visibility', 'team')) ->> 'id', true);
select set_config('t.all', api.note_capture('sticky', jsonb_build_object('title', 'Made-up workspace note',
  'visibility', 'workspace')) ->> 'id', true);
select set_config('t.meet', api.note_capture('meeting', jsonb_build_object('title', 'Made-up meeting')) ->> 'id', true);
select set_config('t.list', api.note_capture('checklist', jsonb_build_object('title', 'Made-up checklist',
  'items', jsonb_build_array(jsonb_build_object('text', 'Made-up first line', 'done', false)))) ->> 'id', true);
-- a checklist whose title was taken away afterwards: only its lines are left
select api.note_update(current_setting('t.list')::uuid, jsonb_build_object('title', null),
  (api.my_note(current_setting('t.list')::uuid) ->> 'version')::int);
select set_config('t.rem', api.note_capture('reminder', jsonb_build_object('title', 'Made-up reminder',
  'remind_at', '2026-12-24 09:00:00+03')) ->> 'id', true);

select api.my_notes_remove(array[current_setting('t.plain')::uuid, current_setting('t.body')::uuid,
  current_setting('t.idea')::uuid, current_setting('t.team')::uuid, current_setting('t.all')::uuid,
  current_setting('t.meet')::uuid, current_setting('t.list')::uuid], 'made up: cleared');
-- the reminder note goes with its reminder (the box "also delete its reminder" ticked)
select api.my_notes_remove(array[current_setting('t.rem')::uuid], 'made up: cleared', true);

create function pg_temp.notes() returns text language sql as $$
  select coalesce(string_agg(x ->> 'label', ' | ' order by x ->> 'label'), 'nothing')
  from jsonb_array_elements(api.recently_deleted(200)) x
  where x ->> 'entity' = 'my_note'
$$;
select test.eq(pg_temp.notes(),
  'Made-up first line | Made-up idea | Made-up meeting | Made-up note with a title | Made-up reminder | Made-up team note'
  || ' | Made-up words on the first line | Made-up workspace note',
  'every kind of note its author removed is listed, each by the words My day shows for it');
select test.eq((select count(*)::int from jsonb_array_elements(api.recently_deleted(200)) x
                where x ->> 'entity' = 'my_note' and (x ->> 'can_restore')::boolean), 8,
  'each with Restore');
select test.eq((select x ->> 'reason' from jsonb_array_elements(api.recently_deleted(200)) x
                where x ->> 'id' = current_setting('t.body')), 'made up: cleared', 'and why it was removed');
-- at its own address a removed note reads as not there, to its author too (the page then offers Recently deleted)
select test.raises(format('select api.my_note(%L)', current_setting('t.body')), 'P0002',
  'a removed note is not there at its own address, for its author too', 'common.not_found');

-- nobody else is listed them: a removed note is its author's alone, an admin included
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(pg_temp.notes(), 'nothing', 'an admin is listed none of another person''s removed notes');

-- Restore brings the note back, and the reminder that was removed with it
select test.as_person(current_setting('t.mem')::uuid);
select test.eq(jsonb_array_length(api.my_day('me') -> 'reminders'), 0, 'the reminder is gone with its note');
select api.restore('my_note', current_setting('t.rem')::uuid, 'made up: back');
select test.eq(api.my_note(current_setting('t.rem')::uuid) ->> 'title', 'Made-up reminder', 'the restored note opens again');
select test.eq(api.my_day('me') -> 'reminders' -> 0 ->> 'text', 'Made-up reminder',
  'and its reminder is waiting again');
select api.restore('my_note', current_setting('t.body')::uuid, 'made up: back');
select test.ok(not exists (select 1 from jsonb_array_elements(api.recently_deleted(200)) x
                           where x ->> 'id' = current_setting('t.body')),
  'a restored note leaves Recently deleted');
