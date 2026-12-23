-- Sabotage: the-next-working-day-ignores-the-setting
-- Breaks: sql:DAYS-01
-- Expect: after a Thursday now comes Friday
-- Carry and Tomorrow still jump over Friday and Saturday.
create or replace function core.next_working_day(p_day date) returns date
language plpgsql stable set search_path = ''
as $$
declare
  d date := p_day + 1;
begin
  -- the weekend always leaves a working day, so one is met within the week; the bound only stops a loop
  while pg_catalog.date_part('dow', d) in (5, 6) and d < p_day + 14 loop
    d := d + 1;
  end loop;
  return d;
end
$$;
