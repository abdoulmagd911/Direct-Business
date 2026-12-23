-- Sabotage: the-screens-are-not-told-the-weekend
-- Breaks: sql:DAYS-01
-- Expect: until an admin sets them, the weekend is Friday and Saturday
-- The screens count from the start value for ever.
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
    'work.review_day', core.setting_at('work.review_day', null, core.riyadh_today()),
    'auth.sign_in_lock_minutes', core.setting_at('auth.sign_in_lock', null, core.riyadh_today()) -> 'minutes',
    -- Landing 72: whether the door gives one answer
    'auth.sign_in_one_answer', core.sign_in_one_answer(),
    -- Landing 80: the modes and accents offered
    'app.look', core.setting_at('app.look', null, core.riyadh_today()))
$$;
