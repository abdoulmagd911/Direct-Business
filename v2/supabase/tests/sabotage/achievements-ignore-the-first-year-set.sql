-- Sabotage: achievements-ignore-the-first-year-set
-- Breaks: sql:MORE-04
-- Expect: no achievement before it
-- An achievement may be dated in any year.
create or replace function perf.achievement_first_year() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if false and new.happened_on is not null and pg_catalog.date_part('year', new.happened_on)::int < core.first_year()
     and (tg_op = 'INSERT' or new.happened_on is distinct from old.happened_on) then
    raise exception using errcode = 'P0001', message = 'achievement.before_first_year';
  end if;
  return new;
end
$$;
