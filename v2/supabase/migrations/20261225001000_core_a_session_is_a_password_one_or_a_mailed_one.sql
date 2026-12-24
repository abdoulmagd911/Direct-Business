-- V564: a session's door is one of two, the password's or the mailbox's (V59, V166).
-- core.jwt_method() named three of the ways Supabase can report and answered nothing for the rest. Now a session made
-- with a password reads "password", whatever else stands beside it, and one made any other way reads "code", so the
-- setting of the e-mailed-code door (auth.code_door_enabled) speaks for all of them. A forgotten password is unchanged:
-- the new password, set by an admin or through Supabase's own mail, signs in as a password. Forward-only (V103).
create or replace function core.jwt_method() returns text
language sql stable set search_path = ''
as $$
  select case when pg_catalog.bool_or(m ->> 'method' = 'password') then 'password'
              when pg_catalog.count(*) > 0 then 'code' end
  from pg_catalog.jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) m
$$;
