-- Sabotage: the-lock-is-changed-with-a-number-missing
-- Breaks: sql:LOCK-04
-- Expect: the table refuses
-- With a number missing the count compares with nothing and never locks.
create or replace function core.fixed_numbers_check() returns trigger
language plpgsql set search_path = ''
as $$
declare
  days text[] := array['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  n int;
  r record;
begin
  -- one value for everyone: nobody's department is known at the door, and the team works one week
  if new.department_id is not null then
    raise exception using errcode = 'P0001', message = 'setting.for_everyone', detail = new.key;
  end if;
  if new.key = 'work.weekend_days' then
    if pg_catalog.jsonb_typeof(new.value) is distinct from 'array' then
      raise exception using errcode = 'P0001', message = 'setting.invalid_value', detail = new.key;
    end if;
    select pg_catalog.count(distinct d) into n
    from pg_catalog.jsonb_array_elements_text(new.value) d where d = any (days);
    -- at least one day off and at least one working day, each a day of the week, none twice
    if n <> pg_catalog.jsonb_array_length(new.value) or n not between 1 and 6 then
      raise exception using errcode = 'P0001', message = 'setting.invalid_value', detail = new.key;
    end if;
  elsif new.key = 'work.review_day' then
    if (new.value #>> '{}') is null or not (new.value #>> '{}') = any (days) then
      raise exception using errcode = 'P0001', message = 'setting.invalid_value', detail = new.key;
    end if;
  elsif new.key = 'auth.sign_in_lock' then
    for r in select * from (values ('tries', 3, 10), ('minutes', 10, 60), ('checks', 10, 40)) as b (name, low, high) loop
      if (case when pg_catalog.jsonb_typeof(new.value -> r.name) = 'null' then true
               else (new.value ->> r.name)::numeric not between r.low and r.high
                    or (new.value ->> r.name)::numeric % 1 <> 0 end) then
        raise exception using errcode = 'P0001', message = 'setting.invalid_value',
          detail = r.name || ': ' || r.low || ' – ' || r.high;
      end if;
    end loop;
  end if;
  return new;
end
$$;
