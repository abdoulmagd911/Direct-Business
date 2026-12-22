-- Landing 62c — what the appraisal's screens read, and three things the screens showed were missing (V668; the owner's
-- order of 22 Dec 2026: "the appraisal screens under V667: self, manager review, calibration, acknowledge, lock, the HR
-- export"). Forward-only (V103); no row is written by this file.
--
--   home      one read for the page's Scoring tab: the cycles, every appraisal the reader may open (their own, their
--             direct reports', all of them for an admin) with each side's score where the reader may see it, and who
--             the reader may start an appraisal for;
--   get       the same read as before, with what a screen needs to draw it: the names, how each item is scored, and
--             what this reader may do now — decided here, so a screen never offers a button the database will refuse;
--   self      a person who is also an admin scores their own self column in the self step (62b named an admin
--             'admin' first, so the one person who may write the self column could not when they held that role);
--   freeze    a locked appraisal and its scores do not change again, by any road — an Undo included.
--   lock      refuses while an item has no manager score (the owner, 22 Dec: "Lock refuses while items are unscored"):
--             the final % would otherwise count the gap as nothing, and a locked appraisal cannot be put right.

-- ================================================================ a locked appraisal is frozen
create function appraisal.frozen() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'appraisal' then
    if old.step = 'locked' then
      raise exception using errcode = 'P0001', message = 'appraisal.locked';
    end if;
    return new;
  end if;
  if exists (select 1 from appraisal.appraisal a where a.id = new.appraisal_id and a.step = 'locked') then
    raise exception using errcode = 'P0001', message = 'appraisal.locked';
  end if;
  return new;
end
$$;
revoke all on function appraisal.frozen() from public;

create trigger frozen before update on appraisal.appraisal for each row execute function appraisal.frozen();
create trigger frozen before insert or update on appraisal.score for each row execute function appraisal.frozen();
create trigger frozen before insert or update on appraisal.item_param for each row execute function appraisal.frozen();

-- ================================================================ the self column is the person's, whatever their role
create or replace function appraisal.score_set(p_id uuid, p_node uuid, p_values jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  a appraisal.appraisal := appraisal.load(p_id);
  who text := appraisal.reader(a);
  v jsonb := coalesce(p_values, '{}'::jsonb);
  cn appraisal.cycle_node;
  req uuid;
begin
  if exists (select 1 from pg_catalog.jsonb_object_keys(v) k where k <> all (array['self_value', 'self_comment', 'manager_value', 'manager_comment', 'target'])) then
    raise exception using errcode = 'P0001', message = 'common.field_unknown';
  end if;
  select * into cn from appraisal.cycle_node c where c.id = p_node and c.cycle_id = a.cycle_id and c.deleted_at is null;
  if cn.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if cn.kind <> 'item' or cn.source = 'corporate' then
    raise exception using errcode = 'P0001', message = 'appraisal.not_scorable';
  end if;
  if (v ? 'self_value' or v ? 'self_comment') and not (a.person_id = me and a.step = 'self') then
    raise exception using errcode = 'P0001', message = 'appraisal.step_invalid', detail = 'self';
  end if;
  if (v ? 'manager_value' or v ? 'manager_comment') and not (who in ('evaluator', 'admin') and a.step in ('manager_review', 'calibration')) then
    raise exception using errcode = 'P0001', message = 'appraisal.step_invalid', detail = 'manager';
  end if;
  if v ? 'target' and not (who in ('evaluator', 'admin') and a.step in ('draft', 'self', 'manager_review')) then
    raise exception using errcode = 'P0001', message = 'appraisal.step_invalid', detail = 'target';
  end if;
  req := audit.begin('ui', 'appraisal.score_set', pg_catalog.jsonb_build_object('code', cn.code));
  if v ? 'target' then
    insert into appraisal.item_param (appraisal_id, cycle_node_id, target) values (p_id, p_node, (v ->> 'target')::numeric)
    on conflict (appraisal_id, cycle_node_id) where deleted_at is null do update set target = excluded.target;
  end if;
  if v ?| array['self_value', 'self_comment', 'manager_value', 'manager_comment'] then
    insert into appraisal.score (appraisal_id, cycle_node_id, self_value, self_comment, manager_value, lead_comment)
    values (p_id, p_node, (v ->> 'self_value')::numeric, v ->> 'self_comment', (v ->> 'manager_value')::numeric, v ->> 'manager_comment')
    on conflict (appraisal_id, cycle_node_id) where deleted_at is null do update set
      self_value = case when v ? 'self_value' then excluded.self_value else appraisal.score.self_value end,
      self_comment = case when v ? 'self_comment' then excluded.self_comment else appraisal.score.self_comment end,
      manager_value = case when v ? 'manager_value' then excluded.manager_value else appraisal.score.manager_value end,
      lead_comment = case when v ? 'manager_comment' then excluded.lead_comment else appraisal.score.lead_comment end;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
exception
  when invalid_text_representation or numeric_value_out_of_range then
    raise exception using errcode = 'P0001', message = 'appraisal.value_invalid';
end
$$;

-- ================================================================ no lock while an item is unscored
-- The person acknowledges a whole score, never a part of one: an appraisal that is acknowledged can no longer be scored,
-- so one with a gap would be stuck — neither lockable nor fixable. Both doors say how many items are missing.
create or replace function appraisal.acknowledge(p_id uuid, p_comment text default null, p_version int default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  a appraisal.appraisal := appraisal.load(p_id);
  missing int;
  req uuid;
begin
  perform core.check_version('appraisal.appraisal', p_id, p_version, array['step']);
  if a.person_id <> me or a.step <> 'calibration' then
    raise exception using errcode = 'P0001', message = 'appraisal.step_invalid', detail = a.step || ' > acknowledged';
  end if;
  missing := (appraisal.compute(p_id, 'manager') ->> 'missing')::int;
  if missing > 0 then
    raise exception using errcode = 'P0001', message = 'appraisal.unscored', detail = missing::text;
  end if;
  req := audit.begin('ui', 'appraisal.acknowledged', '{}'::jsonb);
  update appraisal.appraisal x set step = 'acknowledged', self_closing_note = nullif(pg_catalog.btrim(p_comment), ''),
    employee_signed_at = pg_catalog.now() where x.id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'step', 'acknowledged', 'request_id', req);
end
$$;

create or replace function appraisal.lock(p_id uuid, p_comment text default null, p_version int default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  a appraisal.appraisal := appraisal.load(p_id);
  who text := appraisal.reader(a);
  c jsonb;
  req uuid;
begin
  perform core.check_version('appraisal.appraisal', p_id, p_version, array['step']);
  if a.step <> 'acknowledged' or who not in ('evaluator', 'admin') then
    raise exception using errcode = 'P0001', message = 'appraisal.step_invalid', detail = a.step || ' > locked';
  end if;
  c := appraisal.compute(p_id, 'manager');
  if (c ->> 'missing')::int > 0 then
    raise exception using errcode = 'P0001', message = 'appraisal.unscored', detail = c ->> 'missing';
  end if;
  req := audit.begin('ui', 'appraisal.locked', pg_catalog.jsonb_build_object('final_pct', c -> 'final_pct'));
  update appraisal.appraisal x set step = 'locked', lead_closing_note = nullif(pg_catalog.btrim(p_comment), ''),
    evaluator_signed_at = pg_catalog.now(), locked_at = pg_catalog.now(),
    final_pct_locked = (c ->> 'final_pct')::numeric, grade_locked = c ->> 'grade' where x.id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'step', 'locked', 'final_pct', c -> 'final_pct', 'grade', c ->> 'grade',
                                       'request_id', req);
end
$$;

-- ================================================================ one appraisal, with what a screen needs to draw it
-- As before (V667), and: `person` and `evaluator` by name; `meta` — for each item, how it is scored (so the screen asks
-- for a number, a rating out of N, or met / not met), its unit, its definition, and whether it is a corporate figure;
-- `bands` — the grade bands in force, lowest first; `can` — what this reader may do now. The same rules the write doors
-- enforce, read from one place.
create or replace function appraisal.get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  a appraisal.appraisal := appraisal.load(p_id);
  who text := appraisal.reader(a);
  mine boolean := a.person_id = me;
  leads boolean := who in ('evaluator', 'admin');
  show_manager boolean := who in ('evaluator', 'admin') or a.step in ('calibration', 'acknowledged', 'locked');
begin
  return pg_catalog.jsonb_build_object(
    'id', a.id, 'cycle_id', a.cycle_id, 'person_id', a.person_id, 'evaluator_id', a.evaluator_id, 'step', a.step,
    'reader', who, 'mine', mine, 'version', a.version,
    'cycle', (select pg_catalog.jsonb_build_object('name', c.name, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'pass_mark', c.pass_mark)
              from appraisal.cycle c where c.id = a.cycle_id),
    'person', (select pg_catalog.jsonb_build_object('full_name_en', p.full_name_en, 'full_name_ar', p.full_name_ar,
                 'job_title_en', p.job_title_en, 'job_title_ar', p.job_title_ar) from core.person p where p.id = a.person_id),
    'evaluator', (select pg_catalog.jsonb_build_object('full_name_en', p.full_name_en, 'full_name_ar', p.full_name_ar)
                  from core.person p where p.id = a.evaluator_id),
    'self_closing_note', a.self_closing_note, 'lead_closing_note', case when show_manager then a.lead_closing_note end,
    'employee_signed_at', a.employee_signed_at, 'evaluator_signed_at', a.evaluator_signed_at,
    'locked_at', a.locked_at, 'final_pct_locked', a.final_pct_locked, 'grade_locked', a.grade_locked,
    'self', appraisal.compute(a.id, 'self'),
    'manager', case when show_manager then appraisal.compute(a.id, 'manager') end,
    'comments', (select coalesce(pg_catalog.jsonb_object_agg(s.cycle_node_id::text, pg_catalog.jsonb_build_object(
                   'self', s.self_comment, 'manager', case when show_manager then s.lead_comment end)), '{}'::jsonb)
                 from appraisal.score s where s.appraisal_id = a.id and s.deleted_at is null),
    'meta', (select coalesce(pg_catalog.jsonb_object_agg(c.id::text, pg_catalog.jsonb_build_object(
               'scoring', c.scoring, 'unit', c.unit, 'definition', c.definition, 'source', c.source,
               'direction', c.direction, 'rating_max', c.rating_max, 'cap_pct', c.cap_pct)), '{}'::jsonb)
             from appraisal.cycle_node c where c.cycle_id = a.cycle_id and c.deleted_at is null and c.kind = 'item'),
    'bands', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', b.label, 'from_pct', b.from_pct,
                'to_pct', b.to_pct) order by b.from_pct), '[]'::jsonb)
              from appraisal.grade_band b where b.deleted_at is null),
    'can', pg_catalog.jsonb_build_object(
      'self', mine and a.step = 'self',
      'manager', leads and a.step in ('manager_review', 'calibration'),
      'target', leads and a.step in ('draft', 'self', 'manager_review'),
      'next', case when a.step = 'draft' and leads then 'self'
                   when a.step = 'self' and (mine or who = 'admin') then 'manager_review'
                   when a.step = 'manager_review' and leads then 'calibration' end,
      'send_back', leads and a.step = 'calibration',
      'acknowledge', mine and a.step = 'calibration',
      'lock', leads and a.step = 'acknowledged'));
end
$$;

-- ================================================================ the Scoring tab's one read
-- The cycles; the appraisals this reader may open, each with the self score and — where the reader may see it (V667:
-- the evaluator and an admin always, the person from calibration on) — the manager's score and grade; each cycle's
-- sections with their weights; and the people with no appraisal yet in an open cycle that the reader leads: their direct
-- reports, or everyone for an admin. A person with no manager is listed too, marked: they cannot be started until a
-- manager is set (`appraisal.no_evaluator`), and the screen says so in plain words instead of hiding them.
create function appraisal.home() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  adm boolean := authz.is_admin();
begin
  return pg_catalog.jsonb_build_object(
    'me', me, 'admin', adm,
    'me_has_manager', (select p.manager_id is not null from core.person p where p.id = me),
    'cycles', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c.id, 'name', c.name,
                 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'status', c.status, 'pass_mark', c.pass_mark,
                 'sections', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code', n.code,
                                'title_en', n.title_en, 'title_ar', n.title_ar, 'weight', n.weight) order by n.sort, n.code), '[]'::jsonb)
                              from appraisal.cycle_node n
                              where n.cycle_id = c.id and n.parent_id is null and n.deleted_at is null))
                 order by c.starts_on desc, c.name), '[]'::jsonb)
               from appraisal.cycle c where c.deleted_at is null),
    'appraisals', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', x.id, 'cycle_id', x.cycle_id, 'person_id', x.person_id, 'evaluator_id', x.evaluator_id, 'step', x.step,
        'reader', x.who, 'mine', x.person_id = me,
        'person_en', p.full_name_en, 'person_ar', p.full_name_ar,
        'evaluator_en', e.full_name_en, 'evaluator_ar', e.full_name_ar,
        'self_pct', x.self -> 'final_pct', 'self_missing', x.self -> 'missing',
        'manager_pct', case when x.shown then x.lead -> 'final_pct' end,
        'manager_missing', case when x.shown then x.lead -> 'missing' end,
        'grade', case when x.shown then x.lead ->> 'grade' end,
        'final_pct_locked', x.final_pct_locked, 'grade_locked', x.grade_locked, 'locked_at', x.locked_at)
        order by c.starts_on desc, p.full_name_en), '[]'::jsonb)
      from (select a.*, appraisal.reader(a) as who,
                   appraisal.reader(a) in ('evaluator', 'admin') or a.step in ('calibration', 'acknowledged', 'locked') as shown,
                   appraisal.compute(a.id, 'self') as self, appraisal.compute(a.id, 'manager') as lead
            from appraisal.appraisal a where a.deleted_at is null and appraisal.reader(a) is not null) x
      join appraisal.cycle c on c.id = x.cycle_id and c.deleted_at is null
      join core.person p on p.id = x.person_id
      join core.person e on e.id = x.evaluator_id),
    'startable', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('cycle_id', c.id, 'person_id', p.id,
               'person_en', p.full_name_en, 'person_ar', p.full_name_ar, 'has_manager', p.manager_id is not null)
               order by p.full_name_en), '[]'::jsonb)
      from appraisal.cycle c
      join core.person p on p.deleted_at is null and p.active and p.kind = 'staff' and (adm or p.manager_id = me)
      where c.deleted_at is null and c.status = 'open'
        and not exists (select 1 from appraisal.appraisal a
                        where a.cycle_id = c.id and a.person_id = p.id and a.deleted_at is null)));
end
$$;

create function api.appraisal_home() returns jsonb
language sql stable security invoker set search_path = '' as $$ select appraisal.home() $$;

grant execute on function appraisal.home() to authenticated;
grant execute on function api.appraisal_home() to authenticated;
