-- LOOK-01 — the look (Landing 80; V674, V675): an accent that would not read at 4.5 to 1 on a button and as words, in
-- Light and in Dark, is refused whatever door it comes by; an admin says which modes and accents are offered, what new
-- people start with and what each person may change; a person's own mode and accent are theirs. Made-up people.
-- Sabotages: supabase/tests/sabotage/the-look-….sql.

-- one table of answers for the database and the screen (tests/unit/look holds src/core/prefs/look.ts to the same)
select test.eq(core.accent_problem(c.color), c.said, 'the answer for ' || c.color)
from (values ('#C8460C', null), ('#0F766E', null), ('#1D5FD1', null), ('#127A3D', null), ('#323E48', null),
             ('#7A3E8E', null), ('#B4235A', null), ('#767676', null),
             ('#777777', 'look.accent_too_light'), ('#FBAE16', 'look.accent_too_light'), ('#FFFFFF', 'look.accent_too_light'),
             ('#000000', 'look.accent_too_dark'), ('#0A1020', 'look.accent_too_dark'), ('teal', 'look.accent_not_a_colour')) c(color, said);
select test.eq(pg_catalog.round(core.hex_contrast('#ffffff', '#c8460c')::numeric, 2)::text, '4.84', 'white on the orange is 4.84 to 1');
select test.eq(core.hex_mix('#0f766e', '#ffffff', 45), '#7bb4af', 'a colour is mixed as the screen mixes it');

select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.mem', test.person('Test Member', 'member')::text, true);
select set_config('t.look', core.setting_at('app.look', null, core.riyadh_today())::text, true);

create function pg_temp.look() returns jsonb language sql as $$ select current_setting('t.look')::jsonb $$;
-- the look with one accent more
create function pg_temp.with_accent(k text, n text, c text) returns jsonb language sql as $$
  select jsonb_set(pg_temp.look(), '{accents}', (pg_temp.look() -> 'accents')
    || jsonb_build_object('key', k, 'name_en', n, 'name_ar', n, 'color', c, 'shown', true)) $$;

grant execute on function pg_temp.look(), pg_temp.with_accent(text, text, text) to public;

select test.as_person(current_setting('t.admin')::uuid);
select test.eq(jsonb_array_length(pg_temp.look() -> 'accents'), 7, 'the starting look holds seven accents');
select test.raises($$select api.look_save(pg_temp.with_accent('sun', 'Sun', '#FBAE16'), 'light', 'made up')$$,
  'P0001', 'a colour too light for white words is refused', 'look.accent_too_light');
select test.raises($$select api.look_save(pg_temp.with_accent('ink', 'Ink', '#000000'), 'light', 'made up')$$,
  'P0001', 'a colour too dark to read in Dark is refused', 'look.accent_too_dark');
select test.raises($$select api.setting_set('app.look', null, pg_temp.with_accent('sun', 'Sun', '#FBAE16'), null, 'made up')$$,
  'P0001', 'the plain settings door refuses it too', 'look.accent_too_light');
select test.raises($$select api.look_save(pg_temp.with_accent('teal2', 'Teal', '#0F766E'), 'light', 'made up')$$,
  'P0001', 'two accents of one name are refused', 'look.accent_twice');
select test.raises($$select api.look_save(pg_temp.with_accent('teal', 'Sea', '#0F766E'), 'light', 'made up')$$,
  'P0001', 'two accents of one key are refused', 'look.accent_twice');
select test.raises($$select api.look_save(pg_temp.with_accent('blank', ' ', '#0F766E'), 'light', 'made up')$$,
  'P0001', 'an accent needs a name', 'look.accent_no_name');
select test.raises($$select api.look_save(jsonb_set(pg_temp.look(), '{default_accent}', '"rose"'), 'light', 'made up')$$,
  'P0001', 'a hidden accent is not what new people start with', 'look.default_accent_not_offered');
select test.raises($$select api.look_save(jsonb_set(pg_temp.look(), '{modes}', '[]'), 'light', 'made up')$$,
  'P0001', 'one mode at least stays', 'look.no_mode');
select test.raises($$select api.look_save(jsonb_set(pg_temp.look(), '{modes}', '["light"]'), 'dark', 'made up')$$,
  'P0001', 'new people start with a mode that shows', 'look.default_mode_not_offered');

-- a person's own
select test.as_person(current_setting('t.mem')::uuid);
select test.runs($$select api.profile_update('{"theme":"dark","accent":"teal"}'::jsonb)$$, 'a person picks a mode and an accent');
select test.eq(api.me() -> 'profile' ->> 'accent', 'teal', 'their profile holds the accent');
select test.eq(api.me() -> 'profile' ->> 'theme', 'dark', 'and the mode');
select test.raises($$select api.profile_update('{"accent":"rose"}'::jsonb, 1)$$,
  'P0001', 'a hidden accent cannot be picked', 'profile.look_not_offered');
select test.raises($$select api.look_save(pg_temp.look(), 'dark', 'made up')$$, '42501', 'a member does not change the look');
select test.as_person(current_setting('t.head')::uuid);
select test.eq(api.me() -> 'profile' ->> 'accent', null::text, 'someone else''s profile is untouched');
select test.raises($$select api.look_save(pg_temp.look(), 'dark', 'made up')$$, '42501', 'nor does a head');

-- the admin's: one Save writes the look and the starting mode in one request
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.req', api.look_save(
  jsonb_set(jsonb_set(pg_temp.with_accent('sea', 'Sea', '#0B7285'), '{may_change}', '"mode"'), '{modes}', '["light","dark"]'),
  'dark', 'made up: a new accent') ->> 'request_id', true);
select test.eq(api.app_settings() -> 'app.look' ->> 'may_change', 'mode', 'every screen reads the new look');
select test.eq(api.app_settings() ->> 'app.default_theme', 'dark', 'and the new starting mode');
select test.as_person(current_setting('t.mem')::uuid);
select test.raises($$select api.profile_update('{"accent":"sea"}'::jsonb, 1)$$,
  'P0001', 'with Mode only, an accent is not picked', 'profile.look_is_set_for_all');
select test.raises($$select api.profile_update('{"theme":"direct"}'::jsonb, 1)$$,
  'P0001', 'a mode that is off is not picked', 'profile.look_not_offered');
select test.runs($$select api.profile_update('{"theme":"light"}'::jsonb, 1)$$, 'the mode still is');
select test.runs($$select api.profile_update('{"accent":null}'::jsonb, 2)$$, 'going back to the default is always allowed');
select test.as_person(current_setting('t.admin')::uuid);
select test.runs($$select api.look_save(jsonb_set(api.app_settings() -> 'app.look', '{may_change}', '"none"'), 'dark', 'made up')$$,
  'an admin sets one look for everyone');
select test.as_person(current_setting('t.mem')::uuid);
select test.raises($$select api.profile_update('{"theme":"dark"}'::jsonb, 3)$$,
  'P0001', 'then nothing is picked', 'profile.look_is_set_for_all');
select test.as_owner();
