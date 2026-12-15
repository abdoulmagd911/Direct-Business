-- Sabotage: a-personal-category-carries-a-target
-- Breaks: sql:PCE-04
-- Expect: a personal category cannot carry a department target
-- A personal category takes a department target.
create or replace function perf.target_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  yr int;
begin
  if tg_op = 'INSERT' or new.category_id is distinct from old.category_id
     or new.plan_id is distinct from old.plan_id or new.month is distinct from old.month then
    select p.year into yr from perf.plan p where p.id = new.plan_id and p.deleted_at is null;
    if yr is null or pg_catalog.date_part('year', new.month)::int <> yr then
      raise exception using errcode = 'P0001', message = 'target.invalid', detail = new.month::text;
    end if;
    if not exists (select 1 from perf.achievement_category c
                   where c.id = new.category_id and c.plan_id = new.plan_id and c.deleted_at is null) then
      raise exception using errcode = 'P0001', message = 'target.category_invalid';
    end if;
    if false then
      raise exception using errcode = 'P0001', message = 'target.category_personal';
    end if;
  end if;
  return new;
end
$$;
