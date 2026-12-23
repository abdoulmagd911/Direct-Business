-- Sabotage: a-session-of-another-kind-has-no-door
-- Breaks: sql:SIGN-13
-- Expect: every other kind follows the code door, which is off
-- Only three of the ways a session can be made are named again; the rest answer nothing.
create or replace function core.jwt_method() returns text
language sql stable set search_path = ''
as $$
  select case m ->> 'method' when 'password' then 'password' when 'otp' then 'code' when 'magiclink' then 'code' end
  from pg_catalog.jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) m
  limit 1
$$;
