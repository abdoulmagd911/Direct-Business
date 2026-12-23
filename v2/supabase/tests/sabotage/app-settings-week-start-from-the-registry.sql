-- Sabotage: app-settings-week-start-from-the-registry
-- Breaks: sql:WEEK-01
-- Expect: a member's screens read the admin's week start
-- The screens are told the registry's default, never the day the admin set (Landing 71, R31).
create or replace function core.app_settings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'app.arabic_enabled', core.setting_at('app.arabic_enabled', null, core.riyadh_today()),
    'app.default_theme', core.setting_at('app.default_theme', null, core.riyadh_today()),
    'app.default_density', core.setting_at('app.default_density', null, core.riyadh_today()),
    'app.default_start_page', core.setting_at('app.default_start_page', null, core.riyadh_today()),
    'work.week_starts_on', (select d.default_value from core.setting_def d where d.key = 'work.week_starts_on'))
$$;
