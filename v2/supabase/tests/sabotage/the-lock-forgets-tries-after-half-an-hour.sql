-- Sabotage: the-lock-forgets-tries-after-half-an-hour
-- Breaks: sql:LOCK-04
-- Expect: the lock lasts the forty minutes set
-- Tries older than half an hour are never seen, so a longer lock never closes.
create or replace function core.sign_in_limited(p_email text) returns text
language sql stable security definer set search_path = ''
as $$
  with lock as (
    select (v ->> 'tries')::int as tries, (v ->> 'checks')::int as checks,
           pg_catalog.make_interval(mins => (v ->> 'minutes')::int) as minutes
    from core.setting_at('auth.sign_in_lock', null, core.riyadh_today()) v),
  since as (
    select greatest(
      core.clock() - interval '30 minutes',
      (select pg_catalog.max(a.password_set_at) from core.person_auth a
       where a.email operator(extensions.=) p_email::extensions.citext),
      (select pg_catalog.max(o.at) from core.sign_in_log o
       where o.email operator(extensions.=) p_email::extensions.citext and o.result = 'ok'
         and o.at > core.clock() - 2 * (select l.minutes from lock l))) as t),
  recent as (
    select l.at, l.result
    from core.sign_in_log l, since s
    where l.email operator(extensions.=) p_email::extensions.citext and l.at > s.t
      and l.result not in ('ok', 'signed_out')),
  tries as (select r.at from recent r
            where r.result = 'wrong_password'
               -- Landing 72: with one answer at the door, an e-mail not listed or switched off is locked like any other
               or (r.result in ('not_listed', 'switched_off') and core.sign_in_one_answer())
            order by r.at desc limit (select l.tries from lock l))
  select case
    when (select pg_catalog.count(*) from tries) = (select l.tries from lock l)
         and (select pg_catalog.max(t.at) - pg_catalog.min(t.at) from tries t) <= (select l.minutes from lock l)
         and core.clock() < (select pg_catalog.max(t.at) from tries t) + (select l.minutes from lock l) then 'locked'
    when (select pg_catalog.count(*) from recent r where r.at > core.clock() - (select l.minutes from lock l))
         >= (select l.checks from lock l)
      then 'rate_limited'
  end
$$;
