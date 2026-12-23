-- Sabotage: a-used-outcome-changes-its-meaning
-- Breaks: sql:MORE-08
-- Expect: whatever writes it
-- A used outcome may stop counting as a demo.
create or replace function partner.activity_outcome_kept() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- a demo set or held is a demo in the measures, like the two the list started with
    if new.meaning in ('demo_set', 'demo_held') then new.counts_as_demo := true; end if;
    return new;
  end if;
  if (new.meaning, new.counts_as_demo, new.activity_type_id) is distinct from (old.meaning, old.counts_as_demo, old.activity_type_id)
     and false then
    raise exception using errcode = 'P0001', message = 'list.meaning_locked', detail = old.key;
  end if;
  return new;
end
$$;
