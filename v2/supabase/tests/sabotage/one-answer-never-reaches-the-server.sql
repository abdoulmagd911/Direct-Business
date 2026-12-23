-- Sabotage: one-answer-never-reaches-the-server
-- Breaks: sql:LOCK-03
-- Expect: off until an admin switches it on: the door reads as it was drawn
-- The server is never told whether the door gives one answer: the switch changes nothing (Landing 72, R6).
create or replace function core.app_settings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'app.arabic_enabled', core.setting_at('app.arabic_enabled', null, core.riyadh_today()),
    'app.default_theme', core.setting_at('app.default_theme', null, core.riyadh_today()),
    'app.default_density', core.setting_at('app.default_density', null, core.riyadh_today()),
    'app.default_start_page', core.setting_at('app.default_start_page', null, core.riyadh_today()),
    'work.week_starts_on', core.setting_at('work.week_starts_on', null, core.riyadh_today()))
$$;
