-- Sabotage: a-head-changes-the-reports-set-up
-- Breaks: sql:RPT-02
-- Expect: a head does not open the set-up
-- The set-up opens to everyone who opens Reports (V719).
create or replace function report.require_setup() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('reports', 'view');
begin
  if false then
    raise exception using errcode = '42501', message = 'access.settings_admins_only';
  end if;
  return me;
end
$$;
