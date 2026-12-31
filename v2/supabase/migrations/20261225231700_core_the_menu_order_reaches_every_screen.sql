-- V894 (tracker row 183): an admin puts the menu in another order by clicks, one order for everyone. The order is a
-- setting (app.menu_order: page keys, empty for the starting order; its definition comes with the registry sync after
-- this), and every page reads it with the other app-wide settings. It decides places only: who sees a page stays with
-- authz.level_of. Nothing else in the function changes. Forward only (V103).

create or replace function core.app_settings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'app.arabic_enabled', core.setting_at('app.arabic_enabled', null, core.riyadh_today()),
    'app.default_theme', core.setting_at('app.default_theme', null, core.riyadh_today()),
    'app.default_density', core.setting_at('app.default_density', null, core.riyadh_today()),
    'app.default_start_page', core.setting_at('app.default_start_page', null, core.riyadh_today()),
    -- Landing 71: the first day of the week, for the calendars and the weekly review's door
    'work.week_starts_on', core.setting_at('work.week_starts_on', null, core.riyadh_today()),
    -- Landing 83: the days off and the review day, for the screens that name a day; how long a locked e-mail waits, for
    -- the sign-in page's own words (the other numbers of the lock stay with the admins)
    'work.weekend_days', core.setting_at('work.weekend_days', null, core.riyadh_today()),
    'work.review_day', core.setting_at('work.review_day', null, core.riyadh_today()),
    'auth.sign_in_lock_minutes', core.setting_at('auth.sign_in_lock', null, core.riyadh_today()) -> 'minutes',
    -- Landing 84: the values the screens count with, one source each
    'work.todays_three_each', core.setting_at('work.todays_three_each', null, core.riyadh_today()),
    'work.urgent_within_days', core.setting_at('work.urgent_within_days', null, core.riyadh_today()),
    'work.achievement_nudge', core.setting_at('work.achievement_nudge', null, core.riyadh_today()),
    'work.quick_times', core.setting_at('work.quick_times', null, core.riyadh_today()),
    'notify.snooze', core.setting_at('notify.snooze', null, core.riyadh_today()),
    'overview.first_year', core.setting_at('overview.first_year', null, core.riyadh_today()),
    'finance.payments_stale_days', core.setting_at('finance.payments_stale_days', null, core.riyadh_today()),
    'perf.appraisal_start', perf.appraisal_cycle_start(core.riyadh_today()),
    -- Landing 72: whether the door gives one answer
    'auth.sign_in_one_answer', core.sign_in_one_answer(),
    -- Landing 80: the modes and accents offered
    'app.look', core.setting_at('app.look', null, core.riyadh_today()),
    -- V894: the menu's order an admin chose; empty is the starting order
    'app.menu_order', core.setting_at('app.menu_order', null, core.riyadh_today()))
$$;
