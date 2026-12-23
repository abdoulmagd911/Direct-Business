-- Sabotage: next-week-ignores-the-weekend-set
-- Breaks: sql:DAYS-01
-- Expect: next week starts on the Sunday, which is off now
-- Next week lands on a day off.
create or replace function my.next_week_day(p_day date) returns date
language plpgsql stable security definer set search_path = ''
as $$
declare
  nxt date := core.next_working_day(p_day);
  ws int := case coalesce(core.setting_at('work.week_starts_on', null, nxt) #>> '{}', 'sunday')
              when 'saturday' then 6 when 'monday' then 1 else 0 end;
  d date := nxt + (7 - ((pg_catalog.date_part('dow', nxt)::int - ws + 7) % 7));
begin
  while pg_catalog.date_part('dow', d) in (5, 6) loop
    d := d + 1;
  end loop;
  return d;
end
$$;
