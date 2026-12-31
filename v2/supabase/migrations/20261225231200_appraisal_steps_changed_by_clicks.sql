-- The steps of an appraisal, changed by clicks (tracker row 182; V891, V892; the owner's order of 22 Dec 2026: "nothing is
-- hard-coded. Every number, weight, band, list, label, period and control must be editable … by an admin, with no code
-- change"). Forward-only (V103); no row is written by this file.
--
--   cycle_step   what an admin changed about one step of one cycle: its two names, the day it is due, whether it is
--                hidden. A step nobody changed has no row and reads as it always did (step_start).
--   the rules    a step is never added or removed. Only Draft and Acknowledged may be hidden: the scores are typed and
--                read in the four others. Names and hiding are settled once anyone of the cycle is started, the dates
--                once an appraisal of it is locked — by any road, Undo included. A date is shown and stops nothing.
--   a new cycle  takes the names and the hidden steps of the latest cycle, without its dates.
--   hidden       Draft: an appraisal starts at Self. Acknowledged: the evaluator locks from Calibration.

create table appraisal.cycle_step (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references appraisal.cycle (id),
  step text not null check (step in ('draft', 'self', 'manager_review', 'calibration', 'acknowledged', 'locked')),
  title_en text not null check (pg_catalog.btrim(title_en) <> '' and pg_catalog.length(title_en) <= 40),
  title_ar text not null check (pg_catalog.btrim(title_ar) <> '' and pg_catalog.length(title_ar) <= 40),
  due_on date,
  hidden boolean not null default false,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  constraint cycle_step_needed check (not hidden or step in ('draft', 'acknowledged'))
);
create unique index cycle_step_one on appraisal.cycle_step (cycle_id, step) where deleted_at is null;
comment on table appraisal.cycle_step is
  'What an admin changed about a step of a cycle (V891). A step with no row reads as appraisal.step_start says.';
alter table appraisal.cycle_step enable row level security;
select audit.track('appraisal.cycle_step'::regclass);
select core.index_foreign_keys('appraisal');

-- The six steps in their order, with the names they start with: the same words as the screens' own.
create function appraisal.step_start() returns table (step text, ord int, title_en text, title_ar text)
language sql immutable set search_path = ''
as $$
  values ('draft', 1, 'Draft', 'مسودة'), ('self', 2, 'Self', 'ذاتي'), ('manager_review', 3, 'Manager review', 'مراجعة المدير'),
         ('calibration', 4, 'Calibration', 'المعايرة'), ('acknowledged', 5, 'Acknowledged', 'تم الإقرار'), ('locked', 6, 'Locked', 'مقفل')
$$;

create function appraisal.step_hidden(p_cycle uuid, p_step text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from appraisal.cycle_step s
                 where s.cycle_id = p_cycle and s.step = p_step and s.hidden and s.deleted_at is null)
$$;

-- The steps of a cycle as they stand, hidden ones marked.
create function appraisal.steps_of(p_cycle uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('step', b.step,
           'title_en', coalesce(s.title_en, b.title_en), 'title_ar', coalesce(s.title_ar, b.title_ar),
           'due_on', s.due_on, 'hidden', coalesce(s.hidden, false)) order by b.ord)
  from appraisal.step_start() b
  left join appraisal.cycle_step s on s.cycle_id = p_cycle and s.step = b.step and s.deleted_at is null
$$;

-- For the log: the names an appraisal's cycle gave its steps, where an admin renamed them; nothing for any other change.
create function appraisal.step_words(p_table text, p_fields text[], p_row uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_object_agg('step:' || s.step, pg_catalog.jsonb_build_object('en', s.title_en, 'ar', s.title_ar))
  from appraisal.appraisal a
  join appraisal.cycle_step s on s.cycle_id = a.cycle_id and s.deleted_at is null
  join appraisal.step_start() b on b.step = s.step
  where p_table = 'appraisal.appraisal' and 'step' = any (p_fields) and a.id = p_row
    and (s.title_en, s.title_ar) is distinct from (b.title_en, b.title_ar)
$$;

-- The rules of a step's row, by any road: the door, an Undo of an older change, a Restore.
create function appraisal.cycle_step_frozen() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  b record;
  was_en text; was_ar text; was_hidden boolean; was_due date;
  is_en text; is_ar text; is_hidden boolean; is_due date;
begin
  select * into b from appraisal.step_start() x where x.step = new.step;
  was_en := b.title_en; was_ar := b.title_ar; was_hidden := false;
  is_en := b.title_en; is_ar := b.title_ar; is_hidden := false;
  if tg_op = 'UPDATE' then
    if (new.cycle_id, new.step) is distinct from (old.cycle_id, old.step) then
      raise exception using errcode = 'P0001', message = 'appraisal.step_row_invalid';
    end if;
    if old.deleted_at is null then
      was_en := old.title_en; was_ar := old.title_ar; was_hidden := old.hidden; was_due := old.due_on;
    end if;
  end if;
  if new.deleted_at is null then
    is_en := new.title_en; is_ar := new.title_ar; is_hidden := new.hidden; is_due := new.due_on;
  end if;
  if (is_en, is_ar, is_hidden, is_due) is not distinct from (was_en, was_ar, was_hidden, was_due) then
    return new;
  end if;
  -- held until this change is done, so that nobody is started on the steps as they stood before it
  perform 1 from appraisal.cycle c where c.id = new.cycle_id for update;
  if exists (select 1 from appraisal.appraisal a where a.cycle_id = new.cycle_id and a.deleted_at is null and a.step = 'locked') then
    raise exception using errcode = 'P0001', message = 'appraisal.steps_locked';
  end if;
  if (is_en, is_ar, is_hidden) is distinct from (was_en, was_ar, was_hidden)
     and exists (select 1 from appraisal.appraisal a where a.cycle_id = new.cycle_id and a.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'appraisal.steps_started';
  end if;
  return new;
end
$$;
create trigger frozen before insert or update on appraisal.cycle_step
  for each row execute function appraisal.cycle_step_frozen();

-- One step of a cycle, changed by an admin. `p_values` keys: title_en, title_ar, due_on (null takes the day away), hidden.
create function appraisal.cycle_step_save(p_cycle uuid, p_step text, p_values jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  b record;
  req uuid;
begin
  if exists (select 1 from pg_catalog.jsonb_object_keys(v) k where k <> all (array['title_en', 'title_ar', 'due_on', 'hidden'])) then
    raise exception using errcode = 'P0001', message = 'common.field_unknown';
  end if;
  select * into b from appraisal.step_start() x where x.step = p_step;
  if b.step is null or not exists (select 1 from appraisal.cycle c where c.id = p_cycle and c.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if (v ->> 'hidden') = 'true' and p_step not in ('draft', 'acknowledged') then
    raise exception using errcode = 'P0001', message = 'appraisal.step_needed';
  end if;
  req := audit.begin('ui', 'appraisal.cycle_step_changed', pg_catalog.jsonb_build_object('step', p_step));
  begin
    update appraisal.cycle_step s set
      title_en = case when v ? 'title_en' then pg_catalog.btrim(v ->> 'title_en') else s.title_en end,
      title_ar = case when v ? 'title_ar' then pg_catalog.btrim(v ->> 'title_ar') else s.title_ar end,
      due_on = case when v ? 'due_on' then (v ->> 'due_on')::date else s.due_on end,
      hidden = case when v ? 'hidden' then (v ->> 'hidden')::boolean else s.hidden end
    where s.cycle_id = p_cycle and s.step = p_step and s.deleted_at is null;
    if not found then
      insert into appraisal.cycle_step (cycle_id, step, title_en, title_ar, due_on, hidden)
      values (p_cycle, p_step,
              case when v ? 'title_en' then pg_catalog.btrim(v ->> 'title_en') else b.title_en end,
              case when v ? 'title_ar' then pg_catalog.btrim(v ->> 'title_ar') else b.title_ar end,
              (v ->> 'due_on')::date, coalesce((v ->> 'hidden')::boolean, false));
    end if;
  exception
    when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      raise exception using errcode = 'P0001', message = 'appraisal.step_row_invalid';
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- ================================================================ a new cycle starts with the latest one's names and hidden steps
create or replace function appraisal.cycle_open(p_template uuid, p_name text, p_starts date, p_ends date) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  cid uuid;
  req uuid;
  made int;
begin
  if not exists (select 1 from appraisal.template t where t.id = p_template and t.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  req := audit.begin('ui', 'appraisal.cycle_opened', pg_catalog.jsonb_build_object('name', p_name));
  begin
    insert into appraisal.cycle (name, starts_on, ends_on, template_id, status, pass_mark)
    values (p_name, p_starts, p_ends, p_template, 'open', (appraisal.conf('pass_mark') #>> '{}')::numeric)
    returning id into cid;
  exception
    when unique_violation then
      raise exception using errcode = '23505', message = 'appraisal.cycle_name_taken', detail = p_name;
    when check_violation or not_null_violation then
      raise exception using errcode = 'P0001', message = 'appraisal.cycle_invalid';
  end;
  made := appraisal.cycle_copy(cid, p_template);
  insert into appraisal.cycle_step (cycle_id, step, title_en, title_ar, hidden)
  select cid, s.step, s.title_en, s.title_ar, s.hidden
  from appraisal.cycle_step s join appraisal.step_start() b on b.step = s.step
  where s.deleted_at is null and (s.title_en, s.title_ar, s.hidden) is distinct from (b.title_en, b.title_ar, false)
    and s.cycle_id = (select c.id from appraisal.cycle c where c.deleted_at is null and c.id <> cid
                      order by c.starts_on desc, c.created_at desc limit 1);
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', cid, 'nodes', made, 'request_id', req);
end
$$;

-- ================================================================ an appraisal passes over a hidden step
create or replace function appraisal.start(p_cycle uuid, p_person uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  per core.person;
  aid uuid;
  req uuid;
begin
  select * into per from core.person p where p.id = p_person and p.deleted_at is null and p.active and p.kind = 'staff';
  if per.id is null or not exists (select 1 from appraisal.cycle c where c.id = p_cycle and c.deleted_at is null and c.status = 'open') then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if not (authz.is_admin() or per.manager_id = me) then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', 'appraisal', 'level', 'full')::text;
  end if;
  -- the cycle's steps do not change under the start
  perform 1 from appraisal.cycle c where c.id = p_cycle for share;
  if per.manager_id is null then
    raise exception using errcode = 'P0001', message = 'appraisal.no_evaluator';
  end if;
  req := audit.begin('ui', 'appraisal.started', pg_catalog.jsonb_build_object('person', p_person));
  begin
    insert into appraisal.appraisal (cycle_id, person_id, evaluator_id, step)
    values (p_cycle, p_person, per.manager_id, case when appraisal.step_hidden(p_cycle, 'draft') then 'self' else 'draft' end)
    returning id into aid;
  exception
    when unique_violation then
      raise exception using errcode = '23505', message = 'appraisal.exists';
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', aid, 'request_id', req);
end
$$;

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
  if a.person_id <> me or a.step <> 'calibration' or appraisal.step_hidden(a.cycle_id, 'acknowledged') then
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
  if who not in ('evaluator', 'admin')
     or not (a.step = 'acknowledged' or a.step = 'calibration' and appraisal.step_hidden(a.cycle_id, 'acknowledged')) then
    raise exception using errcode = 'P0001', message = 'appraisal.step_invalid', detail = a.step || ' > locked';
  end if;
  c := appraisal.compute(p_id, 'manager');
  if (c ->> 'missing')::int > 0 then
    raise exception using errcode = 'P0001', message = 'appraisal.unscored', detail = c ->> 'missing';
  end if;
  req := audit.begin('ui', 'appraisal.locked', pg_catalog.jsonb_build_object('final_pct', c -> 'final_pct'));
  update appraisal.appraisal x set step = 'locked', lead_closing_note = nullif(pg_catalog.btrim(p_comment), ''),
    evaluator_signed_at = pg_catalog.now(), locked_at = pg_catalog.now(),
    final_pct_locked = (c ->> 'final_pct')::numeric, grade_locked = c ->> 'grade',
    evidence_locked = appraisal.evidence_of(a),
    result_locked = pg_catalog.jsonb_build_object(
      'self', appraisal.compute(p_id, 'self'), 'manager', c, 'hr_evidence', appraisal.hr_evidence(a),
      'bands', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', b.label, 'from_pct', b.from_pct,
                  'to_pct', b.to_pct) order by b.from_pct), '[]'::jsonb) from appraisal.bands() b))
  where x.id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'step', 'locked', 'final_pct', c -> 'final_pct', 'grade', c ->> 'grade',
                                       'request_id', req);
end
$$;

create or replace function appraisal.get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  a appraisal.appraisal := appraisal.load(p_id);
  who text := appraisal.reader(a);
  mine boolean := a.person_id = me;
  leads boolean := who in ('evaluator', 'admin');
  no_ack boolean := appraisal.step_hidden(a.cycle_id, 'acknowledged');
  show_manager boolean := who in ('evaluator', 'admin') or a.step in ('calibration', 'acknowledged', 'locked');
begin
  return pg_catalog.jsonb_build_object(
    'id', a.id, 'cycle_id', a.cycle_id, 'person_id', a.person_id, 'evaluator_id', a.evaluator_id, 'step', a.step,
    'reader', who, 'mine', mine, 'version', a.version,
    'cycle', (select pg_catalog.jsonb_build_object('name', c.name, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'pass_mark', c.pass_mark)
              from appraisal.cycle c where c.id = a.cycle_id),
    'steps', appraisal.steps_of(a.cycle_id),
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
    'evidence', appraisal.evidence_of(a),
    'bands', case when a.step = 'locked' and a.result_locked ? 'bands' then a.result_locked -> 'bands' else (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', b.label, 'from_pct', b.from_pct,
                'to_pct', b.to_pct) order by b.from_pct), '[]'::jsonb)
              from appraisal.bands() b) end,
    'can', pg_catalog.jsonb_build_object(
      'self', mine and a.step = 'self',
      'manager', leads and a.step in ('manager_review', 'calibration'),
      'target', leads and a.step in ('draft', 'self', 'manager_review'),
      'next', case when a.step = 'draft' and leads then 'self'
                   when a.step = 'self' and (mine or who = 'admin') then 'manager_review'
                   when a.step = 'manager_review' and leads then 'calibration' end,
      'send_back', leads and a.step = 'calibration',
      'acknowledge', mine and a.step = 'calibration' and not no_ack,
      'lock', leads and (a.step = 'acknowledged' or a.step = 'calibration' and no_ack)));
end
$$;

create or replace function appraisal.home() returns jsonb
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
                 'steps', appraisal.steps_of(c.id),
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

create or replace function appraisal.setup()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
begin
  return pg_catalog.jsonb_build_object(
    'starting', pg_catalog.jsonb_build_object(
      'pass_mark', appraisal.conf('pass_mark'), 'item_cap_pct', appraisal.conf('item_cap_pct'),
      'section_weights', appraisal.conf('section_weights'), 'grade_bands_start', appraisal.conf('grade_bands_start'),
      'can_edit', authz.level_of(me, 'settings.performance') = 'full'),
    -- the dates a new cycle starts from: the first appraisal year, from the one that holds today, that no cycle covers
    'next_cycle', (
      select pg_catalog.jsonb_build_object('name', perf.appraisal_label(perf.appraisal_start_of(y)),
               'starts_on', perf.appraisal_start_of(y), 'ends_on', perf.appraisal_end_of(y))
      from pg_catalog.generate_series(pg_catalog.date_part('year', perf.appraisal_cycle_start(core.riyadh_today()))::int,
                                      pg_catalog.date_part('year', core.riyadh_today())::int + 50) y
      where not exists (select 1 from appraisal.cycle c where c.deleted_at is null
                        and perf.appraisal_start_of(y) between c.starts_on and c.ends_on)
      order by y limit 1),
    'bands_saved', exists (select 1 from appraisal.grade_band g where g.deleted_at is null),
    'bands', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', b.label, 'from_pct', b.from_pct,
                'to_pct', b.to_pct) order by b.from_pct), '[]'::jsonb) from appraisal.bands() b),
    'categories', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code', k.code, 'name_en', k.name_en,
                     'name_ar', k.name_ar) order by k.name_en, k.code), '[]'::jsonb) from appraisal.categories() k),
    'points_tables', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', t.id, 'key', t.key, 'name_en', t.name_en, 'name_ar', t.name_ar, 'full_marks', t.full_marks,
        'bands', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('from_pct', b.from_pct, 'points', b.points)
                           order by b.from_pct), '[]'::jsonb)
                  from appraisal.points_band b where b.table_id = t.id and b.deleted_at is null),
        'used', (select pg_catalog.count(*)::int from appraisal.template_node n
                 join appraisal.template tp on tp.id = n.template_id and tp.deleted_at is null
                 where n.points_table_id = t.id and n.deleted_at is null)
                + (select pg_catalog.count(*)::int from appraisal.cycle_node n
                   join appraisal.cycle c on c.id = n.cycle_id and c.deleted_at is null
                   where n.points_table_id = t.id and n.deleted_at is null),
        'locked', appraisal.points_table_locked(t.id)) order by t.key), '[]'::jsonb)
      from appraisal.points_table t where t.deleted_at is null),
    'templates', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', t.id, 'name', t.name, 'notes', t.notes,
        'cycles', (select pg_catalog.count(*)::int from appraisal.cycle c where c.template_id = t.id and c.deleted_at is null),
        'nodes', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'id', n.id, 'parent_id', n.parent_id, 'kind', n.kind, 'code', n.code, 'title_en', n.title_en,
                    'title_ar', n.title_ar, 'weight', n.weight, 'sort', n.sort, 'definition', n.definition, 'unit', n.unit,
                    'target', n.target, 'direction', n.direction, 'source', n.source, 'scoring', n.scoring,
                    'points_table', (select p.key from appraisal.points_table p where p.id = n.points_table_id),
                    'rating_max', n.rating_max, 'cap_pct', n.cap_pct, 'category', n.category_code, 'hidden', n.hidden) order by n.sort, n.code), '[]'::jsonb)
                  from appraisal.template_node n where n.template_id = t.id and n.deleted_at is null))
        order by t.created_at desc, t.name), '[]'::jsonb)
      from appraisal.template t where t.deleted_at is null),
    'cycles', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', c.id, 'name', c.name, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'status', c.status,
        'pass_mark', c.pass_mark, 'template_id', c.template_id, 'steps', appraisal.steps_of(c.id),
        'template_name', (select t.name from appraisal.template t where t.id = c.template_id and t.deleted_at is null),
        'appraisals', (select pg_catalog.count(*)::int from appraisal.appraisal a where a.cycle_id = c.id and a.deleted_at is null),
        'locked', (select pg_catalog.count(*)::int from appraisal.appraisal a
                   where a.cycle_id = c.id and a.deleted_at is null and a.step = 'locked'),
        'nodes', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'id', n.id, 'parent_id', n.parent_id, 'kind', n.kind, 'code', n.code, 'title_en', n.title_en,
                    'title_ar', n.title_ar, 'weight', n.weight, 'sort', n.sort, 'definition', n.definition, 'unit', n.unit,
                    'target', n.target, 'direction', n.direction, 'source', n.source, 'scoring', n.scoring,
                    'points_table', (select p.key from appraisal.points_table p where p.id = n.points_table_id),
                    'rating_max', n.rating_max, 'cap_pct', n.cap_pct, 'category', n.category_code, 'hidden', false,
                    'actual', (select ca.actual from appraisal.corporate_actual ca
                               where ca.cycle_node_id = n.id and ca.deleted_at is null)) order by n.sort, n.code), '[]'::jsonb)
                  from appraisal.cycle_node n where n.cycle_id = c.id and n.deleted_at is null))
        order by c.starts_on desc, c.name), '[]'::jsonb)
      from appraisal.cycle c where c.deleted_at is null));
end
$$;

-- Waits on me: at Calibration the person acknowledges; where that step is hidden, the evaluator locks.
create or replace function overview.waits(p_rows int default 5) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('overview', 'view');
  today date := core.riyadh_today();
begin
  return (
    with w as (
      select case a.step when 'self' then 'appraisal_self' else 'appraisal_acknowledge' end as kind,
             'appraisal' as entity, a.id, c.name as title, null::uuid as who, null::date as on_day, a.updated_at as at
      from appraisal.appraisal a join appraisal.cycle c on c.id = a.cycle_id
      where a.deleted_at is null and a.person_id = me
        and (a.step = 'self' or a.step = 'calibration' and not appraisal.step_hidden(a.cycle_id, 'acknowledged'))
        and authz.level('appraisal') >= 'view'::core.level
      union all
      select case a.step when 'draft' then 'appraisal_start' when 'manager_review' then 'appraisal_review'
                         else 'appraisal_lock' end,
             'appraisal', a.id, c.name, a.person_id, null, a.updated_at
      from appraisal.appraisal a join appraisal.cycle c on c.id = a.cycle_id
      where a.deleted_at is null and a.evaluator_id = me
        and (a.step in ('draft', 'manager_review', 'acknowledged')
             or a.step = 'calibration' and appraisal.step_hidden(a.cycle_id, 'acknowledged'))
        and authz.level('appraisal') >= 'view'::core.level
      union all
      select 'task_raised', 'task', t.id, t.title, t.escalated_by, t.due_on, t.escalated_at
      from work.task t
      where t.escalated and t.escalated_to = me and t.deleted_at is null
        and work.row_level('work.task', t.id, me) >= 'view'::core.level
      union all
      select 'question', e.key, q.entity_id, work.comment_record_label(q.entity_table, q.entity_id), q.created_by,
             core.riyadh_day(q.created_at), q.created_at
      from core.comment q join core.entity e on e.table_name = q.entity_table and e.active
      where q.asked_to = me and q.question_open and q.deleted_at is null
        and authz.can_see_as(me, q.entity_table, q.entity_id)
      union all
      select 'project_start', 'project', p.id, p.name, null, p.start_on, p.created_at
      from work.project p join work.project_status s on s.id = p.status_id
      where p.owner_id = me and p.deleted_at is null and s.category = 'planned' and p.start_on <= today
        and authz.level('projects') >= 'view'::core.level
      union all
      -- a report whose period is over, still a draft: its Responsible issues it (Landing 79)
      select 'report_issue', 'report', r.id, coalesce(k.name_en, ''), null, r.due_on, r.created_at
      from report.report r join report.kind k on k.id = r.kind_id
      where r.person_id = me and r.status = 'draft' and r.deleted_at is null and r.period_end < today
        and report.can_write()
    ), n as (
      select w.*, pg_catalog.row_number() over (order by w.on_day nulls last, w.at, w.id) as o from w
    )
    select pg_catalog.jsonb_build_object(
      'total', (select pg_catalog.count(*)::int from n),
      'rows', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'kind', n.kind, 'entity', n.entity, 'id', n.id, 'title', n.title, 'on', n.on_day,
            'who_en', p.full_name_en, 'who_ar', p.full_name_ar,
            'report', case when n.kind = 'report_issue' then report.head(n.id) end) order by n.o)
        from n left join core.person p on p.id = n.who
        where n.o <= least(greatest(coalesce(p_rows, 5), 1), 20)), '[]'::jsonb)));
end
$$;

-- ================================================================ the log names a step as its cycle does
create or replace function audit.record_history(p_entity text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  e core.entity := core.can_see_record(p_entity, p_id);
  me uuid := authz.me();
begin
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'change_id', c.id, 'request_id', q.id, 'at', c.at, 'actor_id', q.actor_id, 'kind', q.kind,
             'label_key', q.label_key, 'label_args', q.label_args, 'reason', q.reason, 'action', c.action,
             'fields', audit.shown_fields(c.table_name, c.fields), 'before', audit.shown(c.table_name, c.before),
             'after', audit.shown(c.table_name, c.after), 'undone', q.undone_by is not null,
             'undo_of', q.undo_of, 'happened_on', q.happened_on,
             'entity', coalesce(x.key, c.table_name),
             -- Landing 82 (V733): what the whole log says since Landing 69 — the changed row, the record whose page
             -- shows it, and the names of the records its changed fields point at, for this reader
             'id', c.row_id, 'home', audit.home_of(me, c.table_name, c.row_id),
             'names', case when c.action <> 'insert' then (
               select coalesce(pg_catalog.jsonb_object_agg(w.val, w.word), '{}'::jsonb)
               from (select distinct on (v.val) v.val,
                            audit.reference_word(me, c.table_name, f.field, v.val::uuid) as word
                     from pg_catalog.unnest(c.fields) f (field)
                     cross join lateral (values (c.before ->> f.field), (c.after ->> f.field)) v (val)
                     where v.val ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                     order by v.val) w
               where w.word is not null)
               -- a step of an appraisal by the name its cycle gave it (V891)
               || coalesce(appraisal.step_words(c.table_name, c.fields, c.row_id), '{}'::jsonb) end) order by c.id desc)
    from audit.change c
    join audit.request q on q.id = c.request_id
    left join core.entity x on x.table_name = c.table_name
    where c.id in (
      -- the record's own changes
      select a.id from audit.change a where a.table_name = e.table_name and a.row_id = p_id
      union all
      -- a task's helpers, added and taken off
      select a.id from audit.change a join work.task_helper h on h.id = a.row_id
      where e.table_name = 'work.task' and a.table_name = 'work.task_helper' and h.task_id = p_id
      union all
      -- the record's timeline notes, added and changed — the flag note among them, with its text
      select a.id from audit.change a join core.note n on n.id = a.row_id
      where a.table_name = 'core.note' and n.entity_table = e.table_name and n.entity_id = p_id
      union all
      -- the reader's own follow-ups on the record: their reminders, never anyone else's
      select a.id from audit.change a
      join core.reminder r on r.id = a.row_id
      join my.note n on n.id = r.note_id
      where a.table_name = 'core.reminder' and r.person_id = me
        and n.about_table = e.table_name and n.about_id = p_id)), '[]'::jsonb);
end
$$;

create or replace function audit.activity(p_actor uuid default null, p_entity text default null,
                               p_since timestamptz default null, p_before timestamptz default null,
                               p_limit int default 50, p_entities text[] default null,
                               p_before_id uuid default null, p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('activity', 'view');
  page uuid[] := audit.newest_seen(me, greatest(1, least(coalesce(p_limit, 50), 501)), p_actor,
                                   audit.asked_tables(p_entity, p_entities), p_since, p_before, p_before_id,
                                   audit.search_needle(p_q));
begin
  return coalesce((
    with c as materialized (
      select c.* from audit.change c where c.request_id = any(page)),
    seen as materialized (
      select t.table_name, x.row_id
      from (select c.table_name, pg_catalog.array_agg(distinct c.row_id) as ids from c group by c.table_name) t
      cross join lateral pg_catalog.unnest(authz.can_see_among(me, t.table_name, t.ids)) x (row_id)),
    shown as materialized (
      select c.* from c join seen using (table_name, row_id)),
    changes as (
      select c.request_id,
             pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'entity', coalesce(e.key, c.table_name), 'id', c.row_id, 'action', c.action,
               'fields', audit.shown_fields(c.table_name, c.fields),
               'before', audit.shown(c.table_name, c.before), 'after', audit.shown(c.table_name, c.after)) order by c.id) as list
      from shown c left join core.entity e on e.table_name = c.table_name
      group by c.request_id),
    -- Landing 69 (F-21): the record whose page shows the request's first change
    home as (
      select f.request_id, audit.home_of(me, f.table_name, f.row_id) as home
      from (select distinct on (c.request_id) c.request_id, c.table_name, c.row_id from shown c order by c.request_id, c.id) f),
    -- Landing 69 (F-22): the names of the records its changed fields point at, by id; each asked once for the page
    points as materialized (
      select distinct on (c.request_id, v.val) c.request_id, c.table_name, f.field, v.val
      from shown c
      cross join lateral pg_catalog.unnest(c.fields) with ordinality f (field, n)
      cross join lateral (values (1, c.before ->> f.field), (2, c.after ->> f.field)) v (n, val)
      where c.action <> 'insert'
        and v.val ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      order by c.request_id, v.val, c.id, f.n, v.n),
    words as materialized (
      select d.table_name, d.field, d.val, audit.reference_word(me, d.table_name, d.field, d.val::uuid) as word
      from (select distinct p.table_name, p.field, p.val from points p) d),
    -- V891: a step of an appraisal by the name its cycle gave it
    steps as (
      select d.request_id, d.list
      from (select distinct on (c.request_id) c.request_id, appraisal.step_words(c.table_name, c.fields, c.row_id) as list
            from shown c where c.table_name = 'appraisal.appraisal' and c.action <> 'insert' and 'step' = any (c.fields)
            order by c.request_id, c.id) d
      where d.list is not null),
    names as (
      select p.request_id, pg_catalog.jsonb_object_agg(p.val, w.word) as list
      from points p join words w using (table_name, field, val)
      where w.word is not null
      group by p.request_id)
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'request_id', q.id, 'at', q.at, 'happened_on', q.happened_on, 'actor_id', q.actor_id, 'kind', q.kind,
             'label_key', q.label_key, 'label_args', q.label_args, 'reason', q.reason, 'undone_by', q.undone_by,
             'undo_of', q.undo_of, 'changes', changes.list, 'home', home.home, 'names', case when steps.list is null then names.list else coalesce(names.list, '{}'::jsonb) || steps.list end)
             order by q.at desc, q.id)
    from audit.request q
    left join changes on changes.request_id = q.id
    left join home on home.request_id = q.id
    left join names on names.request_id = q.id
    left join steps on steps.request_id = q.id
    where q.id = any(page)), '[]'::jsonb);
end
$$;

-- ================================================================ the door
create function api.appraisal_cycle_step_save(p_cycle uuid, p_step text, p_values jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.cycle_step_save(p_cycle, p_step, p_values) $$;

revoke all on function appraisal.step_start(), appraisal.step_hidden(uuid, text), appraisal.steps_of(uuid),
  appraisal.step_words(text, text[], uuid), appraisal.cycle_step_frozen(), appraisal.cycle_step_save(uuid, text, jsonb),
  api.appraisal_cycle_step_save(uuid, text, jsonb) from public;
grant execute on function appraisal.cycle_step_save(uuid, text, jsonb), api.appraisal_cycle_step_save(uuid, text, jsonb)
  to authenticated;
