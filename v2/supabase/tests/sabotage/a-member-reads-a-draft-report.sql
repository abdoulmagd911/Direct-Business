-- Sabotage: a-member-reads-a-draft-report
-- Breaks: sql:RPT-01
-- Expect: a member does not read a draft
-- A draft is read by everyone with Reports (V718).
create or replace function report.sees(p_id uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select authz.level_of(p_person, 'reports') >= 'view'::core.level and perf.sees_department(p_person, r.department_id)
           and true
    from report.report r where r.id = p_id), false)
$$;
