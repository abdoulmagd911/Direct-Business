-- Sabotage: the-test-removal-forgets-the-name
-- Breaks: sql:TESTUSERS-10
-- Expect: the preview counts the six and the two added
-- Only the mark counts: somebody named TEST and never marked is not on the list.
create or replace function core.test_people() returns table (id uuid, name text, marked boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name_en, p.is_test
  from core.person p
  where p.kind = 'staff' and p.deleted_at is null and p.is_test
    and not exists (select 1 from core.test_switch_holder h where h.person_id = p.id)
$$;
