-- Sabotage: a-snooze-ignores-the-longest-set
-- Breaks: sql:MORE-02
-- Expect: forty now
-- A notice sleeps thirty days at most whatever the admin set.
create or replace function notify.snooze(p_ids uuid[], p_until timestamp with time zone)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  n int;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if p_until is null or p_until <= core.clock() then
    raise exception using errcode = 'P0001', message = 'notify.snooze_in_the_past';
  end if;
  if p_until > core.clock() + pg_catalog.make_interval(days =>
       30) then
    raise exception using errcode = 'P0001', message = 'notify.snooze_too_far';
  end if;
  update notify.notification set snoozed_until = p_until where person_id = me and id = any (p_ids);
  get diagnostics n = row_count;
  return n;
end
$$;
