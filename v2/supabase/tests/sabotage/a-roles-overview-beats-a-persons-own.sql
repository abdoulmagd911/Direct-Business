-- Sabotage: a-roles-overview-beats-a-persons-own
-- Breaks: sql:OVW-01
-- Expect: a person's own order and hidden blocks hold
-- A person's own arrangement is never looked for (V711).
create or replace function overview.scope_for(p_person uuid, p_role uuid, p_view text) returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select 1 from overview.block b where false and b.view = p_view and b.deleted_at is null)
      then 'person'
    when exists (select 1 from overview.block b where b.role_id = p_role and b.view = p_view and b.deleted_at is null)
      then 'role'
    when exists (select 1 from overview.block b where b.person_id is null and b.role_id is null and b.view = p_view
                 and b.deleted_at is null) then 'everyone' end
$$;
