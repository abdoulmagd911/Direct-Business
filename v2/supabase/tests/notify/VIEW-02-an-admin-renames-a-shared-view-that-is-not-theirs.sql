-- VIEW-02 — Landing 68 (the review of 2 Dec, B6): an admin renames a shared saved view that is not theirs. The
-- screen has offered Rename to an admin on every shared view, and the database refused it (view.not_yours), so the
-- box stayed open after Save. An admin already removes such a view; now an admin changes one too, and the view
-- keeps its owner. Anyone else is refused as before, and nobody changes another person's private view.
-- Every value is made up.
-- Sabotage: supabase/tests/sabotage/an-admin-cannot-rename-a-shared-view.sql,
--           supabase/tests/sabotage/anyone-renames-anyones-view.sql.
select set_config('t.head', test.person('Test View Head', 'head')::text, true);
select set_config('t.mem', test.person('Test View Member', 'member')::text, true);
select set_config('t.admin', test.person('Test View Admin', 'admin')::text, true);

select test.as_person(current_setting('t.head')::uuid);
select set_config('t.shared', api.view_save(null, 'tasks', 'Made-up shared view', '{"status": "open"}'::jsonb, true)::text, true);
select set_config('t.own', api.view_save(null, 'tasks', 'Made-up private view', '{"status": "done"}'::jsonb, false)::text, true);

-- a colleague is refused, as before
select test.as_person(current_setting('t.mem')::uuid);
select test.raises(format('select api.view_save(%L, %L, %L, %L::jsonb, true, 0, 1)',
  current_setting('t.shared')::jsonb ->> 'id', 'tasks', 'Made-up renamed by a colleague', '{"status": "open"}'),
  '42501', 'a colleague does not rename a view that is not theirs', 'view.not_yours');

-- an admin renames the shared view; it keeps its owner
select test.as_person(current_setting('t.admin')::uuid);
select test.runs(format('select api.view_save(%L, %L, %L, %L::jsonb, true, 0, 1)',
  current_setting('t.shared')::jsonb ->> 'id', 'tasks', 'Made-up renamed by the admin', '{"status": "open"}'),
  'an admin renames a shared view that is not theirs');
select test.as_owner();
select test.eq((select name from core.saved_view where id = (current_setting('t.shared')::jsonb ->> 'id')::uuid),
  'Made-up renamed by the admin', 'the view has its new name');
select test.eq((select owner_id from core.saved_view where id = (current_setting('t.shared')::jsonb ->> 'id')::uuid),
  current_setting('t.head')::uuid, 'and keeps its owner');

-- nobody changes another person's private view, an admin included
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(format('select api.view_save(%L, %L, %L, %L::jsonb, false, 0, 1)',
  current_setting('t.own')::jsonb ->> 'id', 'tasks', 'Made-up renamed private', '{"status": "done"}'),
  '42501', 'a private view is its owner''s to change, an admin included', 'view.not_yours');
