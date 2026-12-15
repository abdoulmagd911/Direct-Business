-- Sabotage: the-person-sees-the-manager-before-calibration
-- Breaks: sql:APR-02
-- Expect: the person does not see the manager column before calibration
-- The manager column is always shown.
create or replace function appraisal.get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  a appraisal.appraisal := appraisal.load(p_id);
  who text := appraisal.reader(a);
  show_manager boolean := true;
begin
  return pg_catalog.jsonb_build_object(
    'id', a.id, 'cycle_id', a.cycle_id, 'person_id', a.person_id, 'evaluator_id', a.evaluator_id, 'step', a.step,
    'reader', who, 'version', a.version,
    'cycle', (select pg_catalog.jsonb_build_object('name', c.name, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'pass_mark', c.pass_mark)
              from appraisal.cycle c where c.id = a.cycle_id),
    'self_closing_note', a.self_closing_note, 'lead_closing_note', case when show_manager then a.lead_closing_note end,
    'employee_signed_at', a.employee_signed_at, 'evaluator_signed_at', a.evaluator_signed_at,
    'locked_at', a.locked_at, 'final_pct_locked', a.final_pct_locked, 'grade_locked', a.grade_locked,
    'self', appraisal.compute(a.id, 'self'),
    'manager', case when show_manager then appraisal.compute(a.id, 'manager') end,
    'comments', (select coalesce(pg_catalog.jsonb_object_agg(s.cycle_node_id::text, pg_catalog.jsonb_build_object(
                   'self', s.self_comment, 'manager', case when show_manager then s.lead_comment end)), '{}'::jsonb)
                 from appraisal.score s where s.appraisal_id = a.id and s.deleted_at is null));
end
$$;
