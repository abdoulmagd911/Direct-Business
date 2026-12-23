-- Landing 72 (the November review, R6 and R7): the door counts a try before it is checked, and may give one answer.
-- Forward-only (V103): each function is the statement the database held, with the marked lines changed; no signature
-- or grant changes, so the grants snapshot and the generated types are untouched but for api.app_settings' comment.
--
-- (1) R7 — tries made at the same moment slipped past the lock. The password door asked "may this e-mail try now?"
--     (core.sign_in_password_check), then Supabase checked the password, and only then was a wrong one written down
--     (core.sign_in_password_refused). Twenty tries sent together were all asked before any was written, so all twenty
--     were checked: the lock after five wrong passwords (V172) held only for tries made one after the other. Now a try
--     is written down the moment it is allowed — as a wrong password still waiting for its answer — and one e-mail's
--     checks are taken one at a time (its answers too, so two answers never settle the same try), so the sixth try
--     made at the same moment is refused before any password is checked. When the answer comes the waiting line is settled: a wrong password stays as one (with Supabase's own
--     reason), a failure that is no wrong password is logged as the failure it was, and a sign-in takes the line away.
--     A try whose answer never came (the server stopped in between) stays a wrong password: the safe side.
--     The numbers are V172's, unchanged and still fixed here, as the sign-in page says them: five wrong passwords
--     within fifteen minutes, fifteen minutes locked, twenty checks in fifteen minutes.
--
-- (2) R6 — the door said which e-mails exist: "not on the team list" and "switched off" before any password was
--     checked, "that email and password don't match" only for a listed one. A new setting, auth.sign_in_one_answer
--     (Settings › People & access; off, so the door reads as it was drawn, V213), makes the server answer all
--     three alike. For that answer to be the same in every way that can be counted, an e-mail that is not listed or is
--     switched off is then locked after five tries like any other (it was only stopped at twenty). The real reason is
--     still written in the sign-in log, where an admin reads it. The setting rides to the server on
--     core.app_settings(), the read it already makes before anyone has signed in.
-- Tests: LOCK-02, LOCK-03; LOCK-01 unchanged.

-- ================================================================ the setting, read
create function core.sign_in_one_answer() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((core.setting_at('auth.sign_in_one_answer', null, core.riyadh_today()) #>> '{}')::boolean, false)
$$;
comment on function core.sign_in_one_answer() is
  'Landing 72: whether the door gives one answer for a wrong password, an e-mail not listed and one switched off.';
revoke all on function core.sign_in_one_answer() from public;

-- ================================================================ too many tries (V172)
-- core.sign_in_limited as 20260929094000 wrote it, with one clause added to what counts as a try.
create or replace function core.sign_in_limited(p_email text) returns text
language sql stable security definer set search_path = ''
as $$
  with since as (
    select greatest(
      core.clock() - interval '30 minutes',
      (select pg_catalog.max(a.password_set_at) from core.person_auth a
       where a.email operator(extensions.=) p_email::extensions.citext),
      (select pg_catalog.max(o.at) from core.sign_in_log o
       where o.email operator(extensions.=) p_email::extensions.citext and o.result = 'ok'
         and o.at > core.clock() - interval '30 minutes')) as t),
  recent as (
    select l.at, l.result
    from core.sign_in_log l, since s
    where l.email operator(extensions.=) p_email::extensions.citext and l.at > s.t
      and l.result not in ('ok', 'signed_out')),
  tries as (select r.at from recent r
            where r.result = 'wrong_password'
               -- Landing 72: with one answer at the door, an e-mail not listed or switched off is locked like any other
               or (r.result in ('not_listed', 'switched_off') and core.sign_in_one_answer())
            order by r.at desc limit 5)
  select case
    when (select pg_catalog.count(*) from tries) = 5
         and (select pg_catalog.max(t.at) - pg_catalog.min(t.at) from tries t) <= interval '15 minutes'
         and core.clock() < (select pg_catalog.max(t.at) from tries t) + interval '15 minutes' then 'locked'
    when (select pg_catalog.count(*) from recent r where r.at > core.clock() - interval '15 minutes') >= 20
      then 'rate_limited'
  end
$$;

-- ================================================================ a try waiting for its answer
-- The oldest try of an e-mail still waiting for its answer, taken out of the log (a sign-in) — or null.
create function core.sign_in_try_take(p_email text) returns uuid
language sql volatile security definer set search_path = ''
as $$
  delete from core.sign_in_log l
  where l.id = (select w.id from core.sign_in_log w
                where w.email operator(extensions.=) p_email::extensions.citext
                  and w.result = 'wrong_password' and w.method = 'password' and w.detail = 'waiting'
                order by w.at, w.id limit 1)
  returning l.id
$$;
comment on function core.sign_in_try_take(text) is
  'Landing 72: takes away the oldest try of an e-mail still waiting for its answer — the password was right.';
revoke all on function core.sign_in_try_take(text) from public;

-- The password door's pre-check as 20260929094000 wrote it, with the marked lines: one e-mail's checks are taken one
-- at a time, and an allowed try is written down at once.
create or replace function core.sign_in_password_check(p_email text, p_user_agent text default null) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  st text;
begin
  -- Landing 72: one e-mail's checks one at a time (until this request ends), so tries sent together are counted
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('core.sign_in:' || pg_catalog.lower(p_email), 0));
  st := coalesce(core.sign_in_limited(p_email), core.sign_in_state(p_email));
  if st <> 'allowed' then
    insert into core.sign_in_log (person_id, email, provider, result, user_agent, method)
    values ((select e.person_id from core.person_email e
             where e.email operator(extensions.=) p_email::extensions.citext and e.deleted_at is null),
            lower(p_email), 'email', st, p_user_agent, 'password');
  else
    -- Landing 72: the try is written down before the password is checked — a wrong password until the answer says not
    insert into core.sign_in_log (person_id, email, provider, result, detail, user_agent, method)
    values ((select e.person_id from core.person_email e
             where e.email operator(extensions.=) p_email::extensions.citext and e.deleted_at is null),
            lower(p_email), 'email', 'wrong_password', 'waiting', p_user_agent, 'password');
  end if;
  return st;
end
$$;

-- Auth refused the password (or the service failed), as 20260929094000 wrote it, with the marked lines: the try that
-- was waiting for this answer is settled instead of a second line being written.
create or replace function core.sign_in_password_refused(p_email text, p_detail text, p_user_agent text default null) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  wrong boolean := coalesce(p_detail in ('invalid_credentials', 'invalid_grant', 'Invalid login credentials'), false);
  waiting uuid;
begin
  -- Landing 72: one e-mail's answers one at a time, as its checks are: two answers never settle the same try
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('core.sign_in:' || pg_catalog.lower(p_email), 0));
  -- the oldest try of this e-mail still waiting for its answer, if the door wrote one
  select w.id into waiting from core.sign_in_log w
  where w.email operator(extensions.=) p_email::extensions.citext
    and w.result = 'wrong_password' and w.method = 'password' and w.detail = 'waiting'
  order by w.at, w.id limit 1
  for update;
  if waiting is not null then
    update core.sign_in_log set result = case when wrong then 'wrong_password' else 'provider_error' end,
                                detail = pg_catalog.left(p_detail, 200),
                                user_agent = coalesce(p_user_agent, user_agent)
    where id = waiting;
  else
    insert into core.sign_in_log (person_id, email, provider, result, detail, user_agent, method)
    values ((select e.person_id from core.person_email e
             where e.email operator(extensions.=) p_email::extensions.citext and e.deleted_at is null),
            lower(p_email), 'email', case when wrong then 'wrong_password' else 'provider_error' end,
            pg_catalog.left(p_detail, 200), p_user_agent, 'password');
  end if;
  if not wrong then
    return 'provider_error';
  end if;
  return case when core.sign_in_limited(p_email) = 'locked' then 'locked' else 'wrong_password' end;
end
$$;

-- api.sign_in_complete as 20260929094000 wrote it, with the marked line: the try that was waiting for this sign-in is
-- taken away before the lock is asked — the password was right, so it was never a wrong one.
create or replace function core.sign_in_complete(p_provider text default 'email', p_device_label text default null,
                                                 p_user_agent text default null) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  sid uuid := core.jwt_session_id();
  m text := core.jwt_method();
  a core.person_auth;
  st text;
begin
  if uid is null or sid is null then
    raise exception using errcode = '42501', message = 'auth.not_signed_in';
  end if;
  if p_provider is distinct from 'email' then
    raise exception using errcode = 'P0001', message = 'sign_in.unknown_provider', detail = p_provider;
  end if;
  select * into a from core.person_auth where auth_user_id = uid;
  if m = 'code' and not core.code_door_on() then
    insert into core.sign_in_log (person_id, auth_user_id, auth_session_id, email, provider, result, detail, user_agent,
                                  method)
    values (a.person_id, uid, sid, a.email, p_provider, 'provider_error', 'code_door_off', p_user_agent, m);
    return 'code_off';
  end if;
  -- Landing 72: this sign-in's own try is no wrong password
  if a.id is not null and m is distinct from 'code' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('core.sign_in:' || pg_catalog.lower(a.email::text), 0));
    perform core.sign_in_try_take(a.email::text);
  end if;
  if a.id is not null and core.sign_in_limited(a.email::text) = 'locked' then
    insert into core.sign_in_log (person_id, auth_user_id, auth_session_id, email, provider, result, user_agent, method)
    values (a.person_id, uid, sid, a.email, p_provider, 'locked', p_user_agent, m);
    return 'locked';
  end if;
  st := case when a.id is null then 'not_listed' else core.sign_in_state(a.email::text) end;
  insert into core.sign_in_log (person_id, auth_user_id, auth_session_id, email, provider, result, user_agent, method)
  values (a.person_id, uid, sid, a.email, p_provider, case st when 'allowed' then 'ok' else st end, p_user_agent, m);
  if st <> 'allowed' then
    return st;
  end if;
  insert into core.device_session (person_id, auth_user_id, auth_session_id, device_label, user_agent,
                                   signed_in_at, last_seen_at)
  values (a.person_id, uid, sid, p_device_label, p_user_agent, core.clock(), core.clock())
  on conflict (auth_session_id) do nothing;
  if not (p_provider = any (a.providers)) then
    update core.person_auth set providers = providers || p_provider where id = a.id;
  end if;
  return case when a.must_change_password then 'must_change_password' else 'ok' end;
end
$$;

-- ================================================================ the setting reaches the server
-- core.app_settings() as Landing 71 left it, with the one marked line: the server reads the setting with its secret
-- key before anyone has signed in, as it reads whether Arabic is on.
create or replace function core.app_settings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'app.arabic_enabled', core.setting_at('app.arabic_enabled', null, core.riyadh_today()),
    'app.default_theme', core.setting_at('app.default_theme', null, core.riyadh_today()),
    'app.default_density', core.setting_at('app.default_density', null, core.riyadh_today()),
    'app.default_start_page', core.setting_at('app.default_start_page', null, core.riyadh_today()),
    'work.week_starts_on', core.setting_at('work.week_starts_on', null, core.riyadh_today()),
    -- Landing 72: whether the door gives one answer
    'auth.sign_in_one_answer', core.sign_in_one_answer())
$$;
comment on function core.app_settings() is
  'The app-wide settings every screen needs (V214, V182; Landings 71 and 72): Arabic on, the default theme, density and start page, the first day of the week, and whether the door gives one answer.';
