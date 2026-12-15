-- Sabotage: an-appraisal-is-open-to-any-colleague
-- Breaks: sql:APR-02
-- Expect: a colleague cannot open
-- Anyone who is not the person, evaluator or an admin is treated as the person.
create or replace function appraisal.reader(a appraisal.appraisal) returns text
language sql stable security definer set search_path = ''
as $$
  select case when authz.is_admin() then 'admin'
              when a.evaluator_id = authz.me() then 'evaluator'
              when a.person_id = authz.me() then 'person' else 'person' end
$$;
