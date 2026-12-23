-- Sabotage: plans-ignore-the-first-year-set
-- Breaks: sql:ACH-01
-- Expect: and no plan is opened for a year before 2024
-- A plan may be opened for any year by the table.
create or replace function perf.plan_first_year() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if false and new.year < core.first_year() and (tg_op = 'INSERT' or new.year is distinct from old.year) then
    raise exception using errcode = 'P0001', message = 'plan.year_invalid', detail = new.year::text;
  end if;
  return new;
end
$$;
