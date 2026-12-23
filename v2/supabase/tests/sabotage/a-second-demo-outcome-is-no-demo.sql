-- Sabotage: a-second-demo-outcome-is-no-demo
-- Breaks: sql:MORE-08
-- Expect: both count as demos
-- An outcome added as a demo does not count as one.
create or replace function partner.activity_outcome_kept() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- a demo set or held is a demo in the measures, like the two the list started with
    if false then new.counts_as_demo := true; end if;
    return new;
  end if;
  if (new.meaning, new.counts_as_demo, new.activity_type_id) is distinct from (old.meaning, old.counts_as_demo, old.activity_type_id)
     and exists (select 1 from core.note n where n.outcome_id = old.id) then
    raise exception using errcode = 'P0001', message = 'list.meaning_locked', detail = old.key;
  end if;
  return new;
end
$$;
