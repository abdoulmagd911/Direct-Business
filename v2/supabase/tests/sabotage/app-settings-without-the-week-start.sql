-- Sabotage: app-settings-without-the-week-start
-- Breaks: sql:WEEK-01
-- Expect: until an admin sets one, the week starts on Sunday
-- The week start never reaches the screens: the read leaves it out, and the calendars count from Sunday whatever the
-- setting says (Landing 71, R31).
create or replace function core.app_settings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'app.arabic_enabled', core.setting_at('app.arabic_enabled', null, core.riyadh_today()),
    'app.default_theme', core.setting_at('app.default_theme', null, core.riyadh_today()),
    'app.default_density', core.setting_at('app.default_density', null, core.riyadh_today()),
    'app.default_start_page', core.setting_at('app.default_start_page', null, core.riyadh_today()))
$$;
