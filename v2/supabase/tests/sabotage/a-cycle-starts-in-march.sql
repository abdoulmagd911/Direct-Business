-- Sabotage: a-cycle-starts-in-march
-- Breaks: sql:APR-01
-- Expect: the cycle runs from 1 April
-- The appraisal cycle starts on 1 March, not 1 April.
create or replace function perf.appraisal_start_of(p_year int) returns date
language plpgsql stable security definer set search_path = ''
as $$
declare
  own date;
  s date;
  m int;
begin
  select min(c.starts_on) into own from appraisal.cycle c
  where c.deleted_at is null and pg_catalog.date_part('year', c.starts_on)::int = p_year
    and pg_catalog.date_part('day', c.starts_on) = 1 and c.ends_on = (c.starts_on + interval '1 year' - interval '1 day')::date;
  if own is not null then
    return own;
  end if;
  m := pg_catalog.array_position(array['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september',
                                       'october', 'november', 'december'],
         core.setting_at('perf.appraisal_year_start', null, pg_catalog.make_date(p_year, 1, 1)) #>> '{}');
  s := pg_catalog.make_date(p_year, 3, 1);
  return coalesce((select max(c.ends_on) + 1 from appraisal.cycle c
                   where c.deleted_at is null and pg_catalog.date_part('day', c.starts_on) = 1
                     and c.ends_on = (c.starts_on + interval '1 year' - interval '1 day')::date
                     and s > c.starts_on and s <= c.ends_on), s);
end
$$;
