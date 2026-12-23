-- Sabotage: the-rest-of-today-ignores-the-setting
-- Breaks: sql:REST-01
-- Expect: someone who never chose follows the setting
-- Someone who never chose always reads by kind: the workspace's setting is not asked.
create or replace function my.rest_view(p_person uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select pr.my_day_view from core.person_profile pr where pr.person_id = p_person), 'kind')
$$;
