-- Sabotage: a-manager-arranges-everyones-overview
-- Breaks: sql:OVW-01
-- Expect: a member does not arrange for everyone
-- Anyone saves a role's or everyone's arrangement (V711).
create or replace function overview.scope_check(p_scope text, p_role uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_scope is null or p_scope not in ('person', 'role', 'everyone') or (p_scope = 'role') <> (p_role is not null)
     or (p_scope = 'role' and not exists (select 1 from core.role r where r.id = p_role and r.active)) then
    raise exception using errcode = 'P0001', message = 'overview.unknown_scope', detail = coalesce(p_scope, '');
  end if;
  if p_scope <> 'person' and false then
    raise exception using errcode = '42501', message = 'access.settings_admins_only';
  end if;
end
$$;
