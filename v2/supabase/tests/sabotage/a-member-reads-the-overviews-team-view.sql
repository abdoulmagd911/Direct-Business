-- Sabotage: a-member-reads-the-overviews-team-view
-- Breaks: sql:OVW-01
-- Expect: a member has no Team view
-- The Team view opens at the pages level, without its capability (V710).
create or replace function overview.can_team() returns boolean
language sql stable security definer set search_path = ''
as $$ select authz.level('overview') >= 'view'::core.level $$;
