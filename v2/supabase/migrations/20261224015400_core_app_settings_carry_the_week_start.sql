-- Landing 71 (the November review, R31): "Week starts on" reaches the screens.
--
-- The setting work.week_starts_on (Settings › Work) was read by the database's own week — my.week_start (the weekly
-- review), measure.week_start (the weekly measures), my.next_week_day (Wrap up's Next week) — and by no screen: the
-- Tasks calendar, the date box's calendar, the Next week choice and the weekly review's door on My day always counted
-- from Sunday. After an admin moved the week start, the review listed one week and the calendars drew another.
--
-- core.app_settings() is the one read every page makes of the app-wide settings (V182, V214); it now carries the week
-- start beside the four it had, as it stands today in Riyadh. Nothing else changes: the same callers (a signed-in
-- person, the server with its secret key; nobody who is not signed in), the same four keys with the same values, no
-- signature or grant change — so the grants snapshot and the generated types are untouched. The statement is
-- 20260930170038's, with the one marked line added. Forward-only (V103). Test: SETS-05; sabotage
-- app-settings-without-the-week-start.
create or replace function core.app_settings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'app.arabic_enabled', core.setting_at('app.arabic_enabled', null, core.riyadh_today()),
    'app.default_theme', core.setting_at('app.default_theme', null, core.riyadh_today()),
    'app.default_density', core.setting_at('app.default_density', null, core.riyadh_today()),
    'app.default_start_page', core.setting_at('app.default_start_page', null, core.riyadh_today()),
    -- Landing 71: the first day of the week, for the calendars and the weekly review's door
    'work.week_starts_on', core.setting_at('work.week_starts_on', null, core.riyadh_today()))
$$;
comment on function core.app_settings() is
  'The app-wide settings every screen needs (V214, V182; Landing 71): Arabic on, the default theme, density and start page, and the first day of the week.';
comment on function api.app_settings() is
  'The app-wide settings (V182; Landing 71 adds the week start): a signed-in person, or the server before sign-in (its secret key). Not anon.';
