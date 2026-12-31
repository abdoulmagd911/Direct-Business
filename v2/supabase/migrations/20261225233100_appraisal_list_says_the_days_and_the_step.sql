-- A person's page lists their appraisals (tracker row 196; V900): the list also says each cycle's days and the step by the
-- name its cycle gave it (V891). Who reads what is unchanged: appraisal.reader decides. Forward-only (V103).

create or replace function appraisal.list(p_cycle uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
begin
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', a.id, 'cycle_id', a.cycle_id, 'cycle', c.name, 'starts_on', c.starts_on, 'ends_on', c.ends_on,
      'person_id', a.person_id, 'step', a.step, 'step_name', appraisal.step_name(a.cycle_id, a.step),
      'person_en', p.full_name_en, 'person_ar', p.full_name_ar, 'evaluator_id', a.evaluator_id,
      'final_pct_locked', a.final_pct_locked, 'grade_locked', a.grade_locked) order by c.starts_on desc, p.full_name_en)
    from appraisal.appraisal a
    join appraisal.cycle c on c.id = a.cycle_id and c.deleted_at is null
    join core.person p on p.id = a.person_id
    where a.deleted_at is null and (p_cycle is null or a.cycle_id = p_cycle) and appraisal.reader(a) is not null), '[]'::jsonb);
end
$$;
