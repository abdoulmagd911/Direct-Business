-- Sabotage: the-rest-of-today-forgets-the-persons-choice
-- Breaks: sql:REST-01
-- Expect: a person's own choice is the one My day answers
-- My day answers the workspace's setting to everyone, whatever each person chose.
create or replace function my.rest_view(p_person uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select v from (select core.setting_at('my_day.rest_view', null, core.riyadh_today()) #>> '{}' as v) s
     where s.v in ('kind', 'priority')),
    'kind')
$$;
