-- Sabotage: a-sign-in-leaves-its-try-a-wrong-password
-- Breaks: sql:LOCK-02
-- Expect: four wrong, then the right one: its own try does not lock it out
-- The try that signed in stays a wrong password: the right password after four wrong ones is locked out (Landing 72, R7).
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
