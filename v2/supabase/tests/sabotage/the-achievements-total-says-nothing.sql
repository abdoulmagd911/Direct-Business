-- Sabotage: the-achievements-total-says-nothing
-- Breaks: sql:ACH-16
-- Expect: counts their team
-- The list answers its total without saying whose it is, as it did before Landing 82.
create or replace function api.achievements(p_filter jsonb default null, p_limit int default 50, p_offset int default 0) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select perf.achievement_list(p_filter, p_limit, p_offset) $$;
