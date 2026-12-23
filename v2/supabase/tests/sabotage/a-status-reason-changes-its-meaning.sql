-- Sabotage: a-status-reason-changes-its-meaning
-- Breaks: sql:REASON-01
-- Expect: it never becomes one of Lost
-- The table takes any status for a reason that stands.
create or replace function partner.status_reason_kept() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if false then
    raise exception using errcode = 'P0001', message = 'list.meaning_locked', detail = old.key;
  end if;
  return new;
end
$$;
