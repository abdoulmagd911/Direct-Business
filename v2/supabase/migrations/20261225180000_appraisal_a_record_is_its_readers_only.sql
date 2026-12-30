-- Landing 93 — an appraisal's records are seen by the people its page opens for, everywhere a record is read (V754;
-- V96, V667). The page always asked who the reader is; the record types themselves carried no rule of their own. They
-- are now private with this rule (src/modules/appraisal/module.ts, the registry sync beside this file), which Activity,
-- a record's history, its search, its notices and Undo all ask through authz.can_see_as.
-- Forward-only (V103); no row is written by this file.

-- The person, or the one who evaluates them, while they hold Own on Appraisal; admins are let in by can_see_as.
create function appraisal.appraisal_visible(p_id uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select authz.level_of(p_person, 'appraisal') >= 'own'
     and exists (select 1 from appraisal.appraisal a where a.id = p_id and p_person in (a.person_id, a.evaluator_id))
$$;

create function appraisal.item_param_visible(p_id uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from appraisal.item_param x where x.id = p_id and appraisal.appraisal_visible(x.appraisal_id, p_person))
$$;

-- One score row holds both sides' values. The person reads its changes while the manager has never written on it, and
-- otherwise from calibration on, as on the page (V667).
create function appraisal.score_visible(p_id uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from appraisal.score s join appraisal.appraisal a on a.id = s.appraisal_id
    where s.id = p_id and appraisal.appraisal_visible(a.id, p_person)
      and (a.evaluator_id = p_person
           or a.step in ('calibration', 'acknowledged', 'locked')
           or not exists (select 1 from audit.change c
                          where c.table_name = 'appraisal.score' and c.row_id = s.id
                            and coalesce(c.after ->> 'manager_value', c.after ->> 'lead_comment',
                                         c.before ->> 'manager_value', c.before ->> 'lead_comment') is not null)))
$$;

revoke all on function appraisal.appraisal_visible(uuid, uuid), appraisal.item_param_visible(uuid, uuid),
  appraisal.score_visible(uuid, uuid) from public;
