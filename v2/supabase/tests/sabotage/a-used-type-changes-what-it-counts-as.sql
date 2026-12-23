-- Sabotage: a-used-type-changes-what-it-counts-as
-- Breaks: sql:MORE-07
-- Expect: an old call stays a call
-- What a used type counts as may change, and the old calls with it.
create or replace function partner.activity_type_kept() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if false and new.counts_as is distinct from old.counts_as
     and exists (select 1 from core.note n where n.activity_type_id = old.id) then
    raise exception using errcode = 'P0001', message = 'list.counts_as_fixed', detail = old.key;
  end if;
  -- My day logs a note as a call or a meeting: one type of each stays on offer
  if old.counts_as is not null and old.active and old.deleted_at is null
     and not (new.active and new.deleted_at is null and new.counts_as is not distinct from old.counts_as)
     and not exists (select 1 from partner.activity_type x where x.id <> old.id and x.counts_as = old.counts_as
                     and x.active and x.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'list.last_counts_as', detail = old.counts_as;
  end if;
  return new;
end
$$;
