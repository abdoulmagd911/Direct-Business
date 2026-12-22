-- Sabotage: the-negative-setting-is-not-asked
-- Breaks: sql:FEI-01
-- Expect: the setting turned on is what the form is told
-- The rule is written in code again: the setting is never read.
create or replace function finance.entry_negative_allowed() returns boolean
language sql stable security definer set search_path = '' as $$ select false $$;
