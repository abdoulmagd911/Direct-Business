-- Sabotage: a-new-first-year-freezes-old-records
-- Breaks: sql:MORE-04
-- Expect: an achievement that stands before it is still edited
-- A record before the new first year cannot be saved again.
create or replace function perf.achievement_first_year() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.happened_on is not null and pg_catalog.date_part('year', new.happened_on)::int < core.first_year() then
    raise exception using errcode = 'P0001', message = 'achievement.before_first_year';
  end if;
  return new;
end
$$;
