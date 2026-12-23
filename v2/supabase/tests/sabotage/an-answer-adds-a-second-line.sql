-- Sabotage: an-answer-adds-a-second-line
-- Breaks: sql:LOCK-02
-- Expect: five tries are five lines: an answer settles its line, it adds none
-- The answer to a try is written as a second line, so every wrong password counts twice (Landing 72, R7).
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
  if false then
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
