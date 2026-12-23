-- REST-01 — Landing 68 (the review of 2 Dec, B2): "The rest of today" on My day opens the way each PERSON chose — by
-- kind, or by priority (the four boxes) — on every device: the choice is one field of their profile, written by
-- api.my_day_view_set and answered with My day (`rest_view`). Someone who never chose reads the workspace's choice,
-- the setting my_day.rest_view, which an admin changes in Settings; a person's own choice wins over it and is theirs
-- alone. A choice that is not one of the two is refused; choosing again what is already kept writes nothing. One
-- Undo takes a changed choice back. Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-rest-of-today-forgets-the-persons-choice.sql,
--            supabase/tests/sabotage/the-rest-of-today-ignores-the-setting.sql.
select set_config('t.one', test.person('Test Rest View One', 'member')::text, true);
select set_config('t.two', test.person('Test Rest View Two', 'member')::text, true);
select set_config('t.admin', test.person('Test Rest View Admin', 'admin')::text, true);

select test.eq((select count(*)::int from core.setting_def where key = 'my_day.rest_view' and active
                and group_page = 'settings.work'), 1, 'the workspace''s choice is a setting, on Settings › Work');

select test.as_person(current_setting('t.one')::uuid);
select test.eq(api.my_day('me') ->> 'rest_view', 'kind', 'someone who never chose reads the setting: by kind as it ships');

-- the person chooses the four boxes: kept on their profile, answered with My day
select set_config('t.r', api.my_day_view_set('priority')::text, true);
select test.eq(api.my_day('me') ->> 'rest_view', 'priority', 'a person''s own choice is the one My day answers');
select test.as_owner();
select test.eq((select my_day_view from core.person_profile where person_id = current_setting('t.one')::uuid),
  'priority', 'it is kept on the person''s profile, not in a browser');
select test.as_person(current_setting('t.one')::uuid);
select test.eq(api.my_day_view_set('priority') -> 'request_id', 'null'::jsonb,
  'choosing again what is already kept writes nothing');
select test.raises($$select api.my_day_view_set('boxes')$$, 'P0001', 'a choice that is not one of the two is refused',
  'my_day.view_invalid');

-- it is theirs alone
select test.as_person(current_setting('t.two')::uuid);
select test.eq(api.my_day('me') ->> 'rest_view', 'kind', 'another person still reads the setting');

-- an admin changes the workspace's choice in Settings: it reaches whoever has not chosen, and nobody who has
select test.as_person(current_setting('t.admin')::uuid);
select api.setting_set('my_day.rest_view', null, '"priority"', null, 'made up: the team prefers the four boxes');
select test.as_person(current_setting('t.two')::uuid);
select test.eq(api.my_day('me') ->> 'rest_view', 'priority', 'someone who never chose follows the setting');
select api.my_day_view_set('kind');
select test.eq(api.my_day('me') ->> 'rest_view', 'kind', 'and their own choice wins over the setting');

-- one Undo takes a changed choice back
select test.as_person(current_setting('t.one')::uuid);
select set_config('t.r2', api.my_day_view_set('kind')::text, true);
select test.eq(api.my_day('me') ->> 'rest_view', 'kind', 'the person changes their mind');
select api.undo((current_setting('t.r2')::jsonb ->> 'request_id')::uuid);
select test.eq(api.my_day('me') ->> 'rest_view', 'priority', 'undoing the change brings the choice before it back');
