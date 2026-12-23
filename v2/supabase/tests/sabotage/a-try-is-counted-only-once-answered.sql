-- Sabotage: a-try-is-counted-only-once-answered
-- Breaks: sql:LOCK-02
-- Expect: each is written down the moment it is allowed, waiting for its answer
-- The door writes a try down only once Supabase has answered: tries sent together are all checked (Landing 72, R7).
create or replace function core.sign_in_password_check(p_email text, p_user_agent text default null) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  st text := coalesce(core.sign_in_limited(p_email), core.sign_in_state(p_email));
begin
  if st <> 'allowed' then
    insert into core.sign_in_log (person_id, email, provider, result, user_agent, method)
    values ((select e.person_id from core.person_email e
             where e.email operator(extensions.=) p_email::extensions.citext and e.deleted_at is null),
            lower(p_email), 'email', st, p_user_agent, 'password');
  end if;
  return st;
end
$$;
