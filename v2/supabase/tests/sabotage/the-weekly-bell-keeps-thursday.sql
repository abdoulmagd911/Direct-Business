-- Sabotage: the-weekly-bell-keeps-thursday
-- Breaks: sql:RVDAY-01
-- Expect: Thursday rings nothing any more
-- The bell rings on the old day.
create or replace function notify.alert_weekly_unlogged() returns SETOF notify.alert
language sql stable security definer set search_path = ''
as $$
  select p.id,
         'weekly_unlogged:' || core.riyadh_today(),
         null::text, null::uuid,
         'alert.weekly_unlogged',
         pg_catalog.jsonb_build_object(
           'count', (select pg_catalog.count(*)::int from work.weekly_unlogged_list(p.id)))
  from core.person p
  where p.kind = 'staff' and p.active and p.can_sign_in and p.deleted_at is null
    and pg_catalog.date_part('dow', core.riyadh_today()) = 4
    and pg_catalog.date_part('hour', core.clock() at time zone 'Asia/Riyadh')
        = pg_catalog.split_part(coalesce(core.setting_at('nudge.weekly_time', null, core.riyadh_today()) #>> '{}',
                                         '11:00'), ':', 1)::int
    and exists (select 1 from work.weekly_unlogged_list(p.id))
$$;
