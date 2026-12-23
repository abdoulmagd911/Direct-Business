-- Landing 77 — Projects that open (V706–V709; design boards 34–39). Forward-only (V103). The projects themselves, their
-- numbers, their health and their doors are Landing 3's (20261002010000); this adds what the boards need on top:
--
--   layout        the list's columns (work.project_column) and a project's page sections (work.project_section) are rows:
--                 renamed, ordered, hidden, and added to by an admin — a column holds text, a number, a date, a person, a
--                 list or a link; an added section holds what is written in it on each project. The project statuses are
--                 changed in the same place, on their five locked meanings (V706, V707).
--   people        work.project_member — who works on a project besides its responsible (V708).
--   who sees      a setting (projects.member_sees): with Own on Projects a person sees the projects they are on — its
--                 responsible, its maker, its people, and whoever has a task in it — or, set to 'department', all of
--                 their department's, as before (V96, V708).
--   one page      a project's page answers its tasks, its people, its Pipeline card and its activity in one read (V709).

-- ================================================================ the list's columns and the page's sections
create table work.project_column (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]*$'),
  name_en text not null check (pg_catalog.btrim(name_en) <> '' and pg_catalog.length(name_en) <= 60),
  name_ar text not null check (pg_catalog.btrim(name_ar) <> '' and pg_catalog.length(name_ar) <= 60),
  kind text not null check (kind in ('text', 'number', 'date', 'person', 'list', 'link')),
  built_in boolean not null default false,
  options jsonb not null default '[]'::jsonb check (pg_catalog.jsonb_typeof(options) = 'array'),
  shown boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  constraint project_column_list_has_options check (kind <> 'list' or built_in or pg_catalog.jsonb_array_length(options) > 0),
  constraint project_column_name_stays check (key <> 'name' or shown)
);
comment on table work.project_column is
  'The columns of the Projects list (V706): the built-in ones and the ones an admin adds, each of which every project can fill.';

create table work.project_section (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]*$'),
  name_en text not null check (pg_catalog.btrim(name_en) <> '' and pg_catalog.length(name_en) <= 60),
  name_ar text not null check (pg_catalog.btrim(name_ar) <> '' and pg_catalog.length(name_ar) <= 60),
  built_in boolean not null default false,
  shown boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
comment on table work.project_section is
  'The sections of a project''s page (V706), in their order; one an admin adds holds what is written in it on each project.';

-- ================================================================ a project: its value, its card, its own values
alter table work.project
  add column value_sar numeric(16, 2) constraint project_value_check check (value_sar is null or value_sar >= 0),
  add column card_table text constraint project_card_table_check
    check (card_table in ('pipeline.tender', 'pipeline.opportunity', 'pipeline.deal')),
  add column card_id uuid,
  add column column_values jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(column_values) = 'object'),
  add column section_texts jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(section_texts) = 'object'),
  add constraint project_card_whole check ((card_table is null) = (card_id is null));

create table work.project_member (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references work.project (id),
  person_id uuid not null references core.person (id),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create unique index project_member_live on work.project_member (project_id, person_id) where deleted_at is null;
create trigger person before insert or update on work.project_member for each row execute function work.person_guard();
comment on table work.project_member is 'Who works on a project besides its responsible (V708): they see it, its responsible changes it.';

do $$
declare
  t text;
begin
  foreach t in array array['work.project_column', 'work.project_section', 'work.project_member'] loop
    execute pg_catalog.format('alter table %s enable row level security', t);
    perform audit.track(t::regclass);
  end loop;
end $$;
select core.index_foreign_keys('work');

-- A column keeps its key, its kind and whether it is built in; a section its key and whether it is built in.
create function work.project_layout_fixed() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (new.key, new.built_in) is distinct from (old.key, old.built_in)
     or (pg_catalog.to_jsonb(new) ->> 'kind') is distinct from (pg_catalog.to_jsonb(old) ->> 'kind') then
    raise exception using errcode = 'P0001', message = 'list.meaning_locked';
  end if;
  return new;
end
$$;
create trigger fixed before update on work.project_column for each row execute function work.project_layout_fixed();
create trigger fixed before update on work.project_section for each row execute function work.project_layout_fixed();

-- ================================================================ the seeds: starting values, changed on screen
select audit.begin('system', 'list.seeded', null, 'Landing 77: the Projects list''s columns and the project page''s sections');
insert into work.project_column (key, name_en, name_ar, kind, built_in, shown, sort) values
  ('number', 'No.', 'الرقم', 'text', true, true, 10),
  ('name', 'Project', 'المشروع', 'text', true, true, 20),
  ('partner', 'Partner', 'الشريك', 'link', true, true, 30),
  ('owner', 'Responsible', 'المسؤول', 'person', true, true, 40),
  ('status', 'Status', 'الحالة', 'list', true, true, 50),
  ('dates', 'Dates', 'التواريخ', 'date', true, true, 60),
  ('progress', 'Progress', 'التقدم', 'number', true, true, 70),
  ('type', 'Type', 'النوع', 'list', true, false, 80),
  ('value', 'Value (SAR)', 'القيمة (ريال)', 'number', true, false, 90);
insert into work.project_section (key, name_en, name_ar, built_in, shown, sort) values
  ('progress', 'Progress', 'التقدم', true, true, 10),
  ('tasks', 'Tasks', 'المهام', true, true, 20),
  ('partner', 'Partner', 'الشريك', true, true, 30),
  ('people', 'People', 'الأشخاص', true, true, 40),
  ('files', 'Files', 'الملفات', true, true, 50),
  ('updates', 'Updates', 'المستجدات', true, true, 60),
  ('activity', 'Activity', 'النشاط', true, true, 70),
  ('budget', 'Budget', 'الميزانية', false, false, 80);
select audit.end();

-- ================================================================ who sees and who changes
CREATE OR REPLACE FUNCTION work.row_of(p_table text, p_id uuid, OUT task_id uuid, OUT project_id uuid, OUT department_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  case p_table
    when 'work.task' then task_id := p_id;
    when 'work.task_helper' then select x.task_id into task_id from work.task_helper x where x.id = p_id;
    when 'work.action_item' then select x.task_id into task_id from work.action_item x where x.id = p_id;
    when 'work.action_item_helper' then
      select a.task_id into task_id from work.action_item_helper x join work.action_item a on a.id = x.action_item_id
      where x.id = p_id;
    when 'work.task_ref' then select x.task_id into task_id from work.task_ref x where x.id = p_id;
    when 'work.task_contact' then select x.task_id into task_id from work.task_contact x where x.id = p_id;
    when 'work.task_status_change' then select x.task_id into task_id from work.task_status_change x where x.id = p_id;
    when 'work.task_comment' then select x.task_id into task_id from work.task_comment x where x.id = p_id;
    when 'work.project' then project_id := p_id;
    when 'work.project_member' then select x.project_id into project_id from work.project_member x where x.id = p_id;
    when 'work.project_health' then select x.project_id into project_id from work.project_health x where x.id = p_id;
    else null;
  end case;
  department_id := coalesce((select x.department_id from work.task x where x.id = task_id),
                            (select x.department_id from work.project x where x.id = project_id));
end
$function$;

-- The people on a project: its responsible, its maker, the people added to it, and whoever has a live task in it.
create function work.project_people(p_id uuid) returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select p.owner_id from work.project p where p.id = p_id
  union select p.created_by from work.project p where p.id = p_id
  union select m.person_id from work.project_member m where m.project_id = p_id and m.deleted_at is null
  union select t.owner_id from work.task t where t.project_id = p_id and t.deleted_at is null and t.owner_id is not null
$$;
create function work.project_member_owners(p_id uuid) returns setof uuid
language sql stable security definer set search_path = ''
as $$ select p.owner_id from work.project_member m join work.project p on p.id = m.project_id where m.id = p_id $$;

-- V708: with Own on Projects a person sees the projects they are on, unless the setting opens the department's to the
-- whole team; "Edit someone else's work" sees them too. A task keeps the rule it had (V96).
CREATE OR REPLACE FUNCTION work.row_level(p_table text, p_id uuid, p_person uuid)
 RETURNS core.level
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o record;
  lvl core.level;
begin
  select * into o from work.row_of(p_table, p_id);
  if o.department_id is null or not work.sees_department(p_person, o.department_id) then
    return 'none';
  end if;
  if o.project_id is null then
    return authz.level_of(p_person, 'tasks');
  end if;
  lvl := authz.level_of(p_person, 'projects');
  if lvl = 'own'
     and coalesce(core.setting_at('projects.member_sees', null, core.riyadh_today()) #>> '{}', 'own') <> 'department'
     and not (p_person in (select work.project_people(o.project_id)))
     and not core.extra_access(p_person, 'records.edit_others') then
    return 'none';
  end if;
  return lvl;
end
$function$;

-- Whether a person may change a project: Full, or Own on one they are responsible for or made (or anyone's, where allowed).
create function work.project_may_edit(p work.project, p_person uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case work.row_level('work.project', p.id, p_person)
    when 'full' then true
    when 'own' then p_person in (p.owner_id, p.created_by) or core.extra_access(p_person, 'records.edit_others')
    else false end
$$;

-- The project of a write, locked, or why it cannot be changed.
create function work.project_editable(p_id uuid) returns work.project
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  p work.project;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  select * into p from work.project where id = p_id and deleted_at is null;
  if p.id is null or work.row_level('work.project', p_id, me) < 'view' then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if not work.project_may_edit(p, me) then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', 'projects', 'level', 'own')::text;
  end if;
  return p;
end
$$;

-- ================================================================ a project's own values
-- The values given for the added columns, checked against each column's kind; null takes one away.
create function work.project_clean_values(p_values jsonb) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  k text;
  x text;
  f work.project_column;
  r jsonb := '{}'::jsonb;
begin
  if p_values is null or pg_catalog.jsonb_typeof(p_values) <> 'object' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  for k, x in select * from pg_catalog.jsonb_each_text(p_values) loop
    select * into f from work.project_column y where y.key = k and y.deleted_at is null and not y.built_in;
    if f.id is null then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = k;
    end if;
    x := nullif(pg_catalog.btrim(x), '');
    begin
      if x is not null and f.kind = 'number' then
        x := (x::numeric(18, 2))::text;
      elsif x is not null and f.kind = 'date' then
        x := (x::date)::text;
      elsif x is not null and f.kind = 'person' then
        perform work.require_person(x::uuid);
      end if;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
      raise exception using errcode = 'P0001', message = 'project.column_value_invalid', detail = k;
    end;
    if x is not null and (pg_catalog.length(x) > 500 or (f.kind = 'link' and x !~ '^https?://[^\s]+$')
       or (f.kind = 'list' and not exists (select 1 from pg_catalog.jsonb_array_elements(f.options) o where o ->> 'key' = x))) then
      raise exception using errcode = 'P0001', message = 'project.column_value_invalid', detail = k;
    end if;
    r := r || pg_catalog.jsonb_build_object(k, x);
  end loop;
  return r;
end
$$;

-- What is written in the added sections, each a live one of an admin's.
create function work.project_clean_texts(p_texts jsonb) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  k text;
  x text;
  r jsonb := '{}'::jsonb;
begin
  if p_texts is null or pg_catalog.jsonb_typeof(p_texts) <> 'object' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  for k, x in select * from pg_catalog.jsonb_each_text(p_texts) loop
    if not exists (select 1 from work.project_section y where y.key = k and y.deleted_at is null and not y.built_in)
       or pg_catalog.length(x) > 20000 then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = k;
    end if;
    r := r || pg_catalog.jsonb_build_object(k, nullif(pg_catalog.btrim(x), ''));
  end loop;
  return r;
end
$$;

-- The Pipeline card a project comes from: one of the project's partner's that the person sees. Given as entity:id.
create function work.project_card_of(p_card text, p_partner uuid, p_person uuid, out card_table text, out card_id uuid)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if nullif(p_card, '') is null then
    return;
  end if;
  card_table := pipeline.table_of(pg_catalog.split_part(p_card, ':', 1));
  begin
    card_id := pg_catalog.split_part(p_card, ':', 2)::uuid;
  exception when invalid_text_representation then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'card';
  end;
  if card_table is null or pipeline.row_level(card_table, card_id, p_person) < 'view'
     or not exists (select 1 from pipeline.tender c where card_table = 'pipeline.tender' and c.id = card_id and c.deleted_at is null and c.partner_id = p_partner
                    union all select 1 from pipeline.opportunity c where card_table = 'pipeline.opportunity' and c.id = card_id and c.deleted_at is null and c.partner_id = p_partner
                    union all select 1 from pipeline.deal c where card_table = 'pipeline.deal' and c.id = card_id and c.deleted_at is null and c.partner_id = p_partner) then
    raise exception using errcode = 'P0001', message = 'project.card_of_other_partner';
  end if;
end
$$;

-- ================================================================ saving a project: as before, with its value, its card and its own values
CREATE OR REPLACE FUNCTION work.project_save(p_id uuid, p_values jsonb, p_version integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.me();
  v jsonb := coalesce(p_values, '{}'::jsonb);
  k text;
  p work.project;
  pid uuid;
  req uuid;
  what text;
  dept uuid;
  own_values jsonb;
  own_texts jsonb;
  c_table text;
  c_id uuid;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if pg_catalog.jsonb_typeof(v) <> 'object' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  for k in select pg_catalog.jsonb_object_keys(v) loop
    if k not in ('name', 'description', 'work_type', 'partner_id', 'owner_id', 'status', 'start_on', 'due_on',
                 'segment_id', 'happened_on', 'value_sar', 'card', 'columns', 'sections') then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = k;
    end if;
  end loop;
  if nullif(v ->> 'partner_id', '') is not null
     and not authz.can_see_as(me, 'partner.partner', (v ->> 'partner_id')::uuid) then
    raise exception using errcode = 'P0002', message = 'common.not_found', detail = 'partner.partner';
  end if;
  own_values := case when v ? 'columns' then work.project_clean_values(v -> 'columns') end;
  own_texts := case when v ? 'sections' then work.project_clean_texts(v -> 'sections') end;
  if p_id is null then
    perform authz.require('projects', 'own');
    if nullif(v ->> 'owner_id', '') is not null and (v ->> 'owner_id')::uuid <> me and not authz.can('tasks.assign') then
      raise exception using errcode = '42501', message = 'access.needs_capability', detail = 'tasks.assign';
    end if;
    select x.department_id into dept from core.person x
    where x.id = coalesce(nullif(v ->> 'owner_id', '')::uuid, me);
    if dept is null then
      raise exception using errcode = 'P0001', message = 'project.owner_has_no_department';
    end if;
    select x.card_table, x.card_id into c_table, c_id from work.project_card_of(v ->> 'card', nullif(v ->> 'partner_id', '')::uuid, me) x;
    req := audit.begin('ui', 'project.created', null);
    perform audit.happened(nullif(v ->> 'happened_on', '')::date);
    begin
      insert into work.project (number, name, description, work_type, partner_id, owner_id, department_id, status_id,
                                start_on, due_on, segment_id, happened_on, value_sar, card_table, card_id,
                                column_values, section_texts)
      values (core.format_number('PRJ', pg_catalog.date_part('year', core.riyadh_today())::int,
                                 core.next_number('project', pg_catalog.date_part('year', core.riyadh_today())::int), 3),
              pg_catalog.btrim(v ->> 'name'), nullif(pg_catalog.btrim(v ->> 'description'), ''),
              coalesce(nullif(v ->> 'work_type', ''), 'client'), nullif(v ->> 'partner_id', '')::uuid,
              coalesce(nullif(v ->> 'owner_id', '')::uuid, me), dept,
              -- the starting status is the first one switched on that counts as active (else as planned): the list is an admin's
              coalesce(work.list_id('work.project_status', v ->> 'status'),
                (select y.id from work.project_status y where y.active and y.deleted_at is null and y.category in ('active', 'planned')
                 order by y.category, y.sort, y.key limit 1)),
              nullif(v ->> 'start_on', '')::date, nullif(v ->> 'due_on', '')::date,
              work.segment_of(v ->> 'segment_id'),
              coalesce(nullif(v ->> 'happened_on', '')::date, core.riyadh_today()),
              nullif(v ->> 'value_sar', '')::numeric, c_table, c_id,
              coalesce(pg_catalog.jsonb_strip_nulls(own_values), '{}'::jsonb), coalesce(pg_catalog.jsonb_strip_nulls(own_texts), '{}'::jsonb))
      returning id into pid;
    exception when check_violation then
      get stacked diagnostics what = constraint_name;
      raise exception using errcode = 'P0001',
        message = case when what = 'project_value_check' then 'project.value_invalid' else work.task_refused(what) end;
    end;
  else
    p := work.project_editable(p_id);
    if v ? 'owner_id' and (v ->> 'owner_id')::uuid is distinct from p.owner_id and not authz.can('tasks.assign') then
      raise exception using errcode = '42501', message = 'access.needs_capability', detail = 'tasks.assign';
    end if;
    perform core.check_version('work.project', p_id, p_version, array(
      select case y when 'columns' then 'column_values' when 'sections' then 'section_texts' when 'status' then 'status_id'
                    when 'card' then 'card_id' else y end from pg_catalog.jsonb_object_keys(v) y));
    if v ? 'card' then
      select x.card_table, x.card_id into c_table, c_id from work.project_card_of(v ->> 'card',
        case when v ? 'partner_id' then nullif(v ->> 'partner_id', '')::uuid else p.partner_id end, me) x;
    elsif v ? 'partner_id' and nullif(v ->> 'partner_id', '')::uuid is distinct from p.partner_id then
      c_table := null;                                     -- another partner's project is not from this one's card
      c_id := null;
    else
      c_table := p.card_table;
      c_id := p.card_id;
    end if;
    req := audit.begin('ui', 'project.changed', null);
    begin
      update work.project set
        name = case when v ? 'name' then pg_catalog.btrim(v ->> 'name') else name end,
        description = case when v ? 'description' then nullif(pg_catalog.btrim(v ->> 'description'), '') else description end,
        work_type = case when v ? 'work_type' then coalesce(nullif(v ->> 'work_type', ''), work_type) else work_type end,
        partner_id = case when v ? 'partner_id' then nullif(v ->> 'partner_id', '')::uuid else partner_id end,
        owner_id = case when v ? 'owner_id' then coalesce(nullif(v ->> 'owner_id', '')::uuid, owner_id) else owner_id end,
        status_id = case when v ? 'status' then work.list_id('work.project_status', v ->> 'status') else status_id end,
        start_on = case when v ? 'start_on' then nullif(v ->> 'start_on', '')::date else start_on end,
        due_on = case when v ? 'due_on' then nullif(v ->> 'due_on', '')::date else due_on end,
        segment_id = case when v ? 'segment_id' then work.segment_of(v ->> 'segment_id') else segment_id end,
        value_sar = case when v ? 'value_sar' then nullif(v ->> 'value_sar', '')::numeric else value_sar end,
        card_table = c_table, card_id = c_id,
        column_values = case when own_values is null then column_values
                             else pg_catalog.jsonb_strip_nulls(column_values || own_values) end,
        section_texts = case when own_texts is null then section_texts
                             else pg_catalog.jsonb_strip_nulls(section_texts || own_texts) end,
        happened_on = case when v ? 'happened_on' then coalesce(nullif(v ->> 'happened_on', '')::date, happened_on)
                           else happened_on end
      where id = p_id;
      update work.project x set closed_at = case when s.category in ('done', 'cancelled')
                                                 then coalesce(x.closed_at, core.clock()) end
      from work.project_status s where s.id = x.status_id and x.id = p_id;
    exception when check_violation then
      get stacked diagnostics what = constraint_name;
      raise exception using errcode = 'P0001',
        message = case when what = 'project_value_check' then 'project.value_invalid' else work.task_refused(what) end;
    end;
    pid := p_id;
  end if;
  if p_id is null or (v ? 'owner_id' and (v ->> 'owner_id')::uuid is distinct from p.owner_id) then
    perform notify.push_assigned((select x.owner_id from work.project x where x.id = pid), 'assigned', 'work.project', pid,
                                 pg_catalog.jsonb_build_object('what', 'project'));
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', pid, 'request_id', req,
    'number', (select x.number from work.project x where x.id = pid),
    'version', (select x.version from work.project x where x.id = pid));
end
$function$;

-- ================================================================ the people on it
-- Puts a person on a project or takes them off: someone who sees the project's department (the responsible is changed on
-- the project itself).
create function work.project_member_set(p_project uuid, p_person uuid, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  p work.project := work.project_editable(p_project);
  req uuid;
begin
  if p_on and not work.sees_department(p_person, p.department_id) then
    raise exception using errcode = 'P0001', message = 'project.person_elsewhere';
  end if;
  req := audit.begin('ui', case when p_on then 'project.person_added' else 'project.person_removed' end,
                     pg_catalog.jsonb_build_object('number', p.number));
  if p_on then
    insert into work.project_member (project_id, person_id) values (p_project, p_person)
    on conflict (project_id, person_id) where deleted_at is null do nothing;
  else
    update work.project_member set deleted_at = core.clock(), deleted_by = me
    where project_id = p_project and person_id = p_person and deleted_at is null;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- ================================================================ reading: the list and one project
CREATE OR REPLACE FUNCTION work.project_row(p work.project, p_reader uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select pg_catalog.jsonb_build_object(
    'id', p.id, 'number', p.number, 'name', p.name, 'description', p.description, 'work_type', p.work_type,
    'partner_id', p.partner_id, 'owner_id', p.owner_id, 'department_id', p.department_id,
    'status', s.key, 'status_en', s.name_en, 'status_ar', s.name_ar, 'category', s.category,
    'start_on', p.start_on, 'due_on', p.due_on, 'closed_at', p.closed_at, 'segment_id', p.segment_id,
    'happened_on', p.happened_on, 'version', p.version, 'value_sar', p.value_sar, 'columns', p.column_values,
    'partner_en', (select x.trade_name_en from partner.partner x where x.id = p.partner_id),
    'partner_ar', (select x.trade_name_ar from partner.partner x where x.id = p.partner_id),
    'may_edit', work.project_may_edit(p, p_reader),
    -- V709: a project's progress is its tasks done of its tasks, the cancelled ones left out
    'tasks_done', (select pg_catalog.count(*)::int from work.task t join work.task_status ts on ts.id = t.status_id
                   where t.project_id = p.id and t.deleted_at is null and ts.meaning = 'done'),
    'tasks_total', (select pg_catalog.count(*)::int from work.task t join work.task_status ts on ts.id = t.status_id
                    where t.project_id = p.id and t.deleted_at is null and ts.meaning <> 'cancelled'),
    'health', (select pg_catalog.jsonb_build_object('health', h.health, 'line', h.line, 'happened_on', h.happened_on,
                                                    'by', h.created_by)
               from work.project_health h where h.project_id = p.id and h.deleted_at is null
               order by h.happened_on desc, h.logged_at desc limit 1),
    'open_tasks', (select pg_catalog.count(*)::int from work.task t join work.task_status ts on ts.id = t.status_id
                   where t.project_id = p.id and t.deleted_at is null and ts.meaning not in ('done', 'cancelled')))
  from work.project_status s where s.id = p.status_id
$function$;

-- The statuses, the columns and the sections as an admin left them, each status with how many live projects stand at it.
create function work.project_layout() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'statuses', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'key', s.key, 'name_en', s.name_en,
        'name_ar', s.name_ar, 'category', s.category, 'shown', s.active, 'version', s.version,
        'projects', (select pg_catalog.count(*)::int from work.project p where p.status_id = s.id and p.deleted_at is null))
        order by s.sort, s.key), '[]'::jsonb) from work.project_status s where s.deleted_at is null),
    'columns', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c.id, 'key', c.key, 'name_en', c.name_en,
        'name_ar', c.name_ar, 'kind', c.kind, 'built_in', c.built_in, 'options', c.options, 'shown', c.shown, 'version', c.version)
        order by c.sort, c.key), '[]'::jsonb) from work.project_column c where c.deleted_at is null),
    'sections', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c.id, 'key', c.key, 'name_en', c.name_en,
        'name_ar', c.name_ar, 'built_in', c.built_in, 'shown', c.shown, 'version', c.version)
        order by c.sort, c.key), '[]'::jsonb) from work.project_section c where c.deleted_at is null))
$$;

create function work.project_can(p_person uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('add', authz.level_of(p_person, 'projects') >= 'own',
    'edit_layout', authz.level_of(p_person, 'settings.work') = 'full', 'assign', authz.can('tasks.assign'))
$$;

-- The Projects page: every project the reader sees, and how the list is set up.
create function work.projects_screen() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('projects', 'view');
begin
  return pg_catalog.jsonb_build_object('layout', work.project_layout(), 'can', work.project_can(me),
    'projects', (select coalesce(pg_catalog.jsonb_agg(work.project_row(p, me) order by p.number desc), '[]'::jsonb)
                 from work.project p where p.deleted_at is null and work.row_level('work.project', p.id, me) >= 'view'));
end
$$;

-- The Pipeline cards a project of this partner's can come from, as the reader sees them.
create function work.project_cards(p_partner uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$ select pipeline.partner_cards(p_partner) $$;

-- What happened on a project, newest first: made, moved to a status, changed, its people, its updates, its tasks done.
-- Its files are read through their own door, which says who sees which.
create function work.project_activity(p work.project, p_reader uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', x.kind, 'at', x.at, 'by', x.by, 'what_en', x.en, 'what_ar', x.ar)
                                       order by x.at desc, x.kind), '[]'::jsonb)
  from (
    select 'created' as kind, p.created_at as at, p.created_by as by, null::text as en, null::text as ar
    union all
    select case when 'status_id' = any (c.fields) then 'status' else 'changed' end, c.at, q.actor_id, s.name_en, s.name_ar
    from audit.change c join audit.request q on q.id = c.request_id
    left join work.project_status s on 'status_id' = any (c.fields) and s.id = (c.after ->> 'status_id')::uuid
    where c.table_name = 'work.project' and c.row_id = p.id and c.action = 'update' and q.undone_by is null and q.undo_of is null
    union all
    select 'person', m.created_at, m.created_by, coalesce(pr.display_name_en, y.nickname_en, y.full_name_en),
           coalesce(pr.display_name_ar, y.nickname_ar, y.full_name_ar, pr.display_name_en, y.nickname_en, y.full_name_en)
    from work.project_member m join core.person y on y.id = m.person_id left join core.person_profile pr on pr.person_id = y.id
    where m.project_id = p.id and m.deleted_at is null
    union all
    select 'update', h.logged_at, h.created_by, h.line, h.line from work.project_health h where h.project_id = p.id and h.deleted_at is null
    union all
    select 'task_done', t.closed_at, coalesce(t.closed_by, t.owner_id), t.title, t.title
    from work.task t join work.task_status ts on ts.id = t.status_id
    where t.project_id = p.id and t.deleted_at is null and ts.meaning = 'done' and t.closed_at is not null
      and work.row_level('work.task', t.id, p_reader) >= 'view') x
$$;

CREATE OR REPLACE FUNCTION work.project_get(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.me();
  p work.project;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  select * into p from work.project where id = p_id and deleted_at is null;
  if p.id is null or work.row_level('work.project', p_id, me) < 'view' then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return work.project_row(p, me) || pg_catalog.jsonb_build_object(
    'layout', work.project_layout(), 'can', work.project_can(me), 'sections', p.section_texts,
    'people', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'part', x.part)
                                                    order by x.part = 'responsible' desc, x.part, x.at), '[]'::jsonb)
      from (select p.owner_id as id, 'responsible' as part, p.created_at as at
            union all
            select m.person_id, 'member', m.created_at from work.project_member m
            where m.project_id = p_id and m.deleted_at is null and m.person_id <> p.owner_id) x),
    'card', (select pg_catalog.jsonb_build_object('entity', y.entity, 'id', y.r ->> 'id', 'number', y.r ->> 'number', 'title', y.r ->> 'title')
             from (select case p.card_table when 'pipeline.tender' then 'tender' when 'pipeline.opportunity' then 'opportunity' else 'deal' end as entity,
                          pipeline.card_row(p.card_table, p.card_id, me) as r
                   where p.card_id is not null and pipeline.row_level(p.card_table, p.card_id, me) >= 'view') y),
    'tasks', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', t.id, 'number', t.number, 'title', t.title,
                'owner_id', t.owner_id, 'due_on', t.due_on, 'version', t.version, 'status', ts.key, 'meaning', ts.meaning,
                'blocked_reason', t.blocked_reason,
                'open_action_items', (select pg_catalog.count(*)::int from work.action_item a
                                      where a.task_id = t.id and a.deleted_at is null and a.done_on is null),
                'may_act', authz.level_of(me, 'tasks') = 'full'
                           or (authz.level_of(me, 'tasks') = 'own' and (me in (select work.task_owners(t.id))
                                                                        or core.extra_access(me, 'records.edit_others'))))
                order by ts.meaning = 'done' desc, t.due_on nulls last, t.number), '[]'::jsonb)
              from work.task t join work.task_status ts on ts.id = t.status_id
              where t.project_id = p_id and t.deleted_at is null and ts.meaning <> 'cancelled'
                and work.row_level('work.task', t.id, me) >= 'view'),
    'activity', work.project_activity(p, me),
    'health_history', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'health', h.health, 'line', h.line, 'happened_on', h.happened_on, 'by', h.created_by)
        order by h.happened_on desc, h.logged_at desc)
      from work.project_health h where h.project_id = p_id and h.deleted_at is null), '[]'::jsonb));
end
$function$;

-- The names a file kept on a project can carry.
create function work.project_file_tokens(p_id uuid, p_locale text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when p.partner_id is null then '{}'::jsonb else partner.partner_file_tokens(p.partner_id, p_locale) end
    || pg_catalog.jsonb_build_object('number', p.number, 'title', p.name, 'record', p.number || ' · ' || p.name)
  from work.project p where p.id = p_id
$$;

-- ================================================================ the statuses, the columns and the sections, by clicks
-- Saves what Edit projects holds, in one request with one Undo. Each list is given whole, in its order: a row without an
-- id is new, one left out is removed. A status keeps what it counts as; one with projects, a built-in column or section,
-- and the last status switched on that counts as active or as done stay.
create function work.project_layout_save(p_values jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.work', 'full');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  part text;
  tbl text;
  x jsonb;
  old jsonb;
  k text;
  i int;
  on_now boolean;
  rid uuid;
  kept uuid[];
  gone record;
  req uuid;
  what text;
begin
  if pg_catalog.jsonb_typeof(v) <> 'object' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  for k in select pg_catalog.jsonb_object_keys(v) loop
    if k not in ('statuses', 'columns', 'sections') or pg_catalog.jsonb_typeof(v -> k) <> 'array' then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = k;
    end if;
  end loop;
  k := core.banned_word(v::text);
  if k is not null then
    raise exception using errcode = 'P0001', message = 'list.banned_word', detail = k;
  end if;
  req := audit.begin('ui', 'project.layout_changed', null);
  begin
    foreach part in array array['statuses', 'columns', 'sections'] loop
      continue when not (v ? part);
      tbl := case part when 'statuses' then 'work.project_status' when 'columns' then 'work.project_column' else 'work.project_section' end;
      kept := '{}';
      i := 0;
      for x in select * from pg_catalog.jsonb_array_elements(v -> part) loop
        i := i + 1;
        on_now := coalesce((x ->> 'shown')::boolean, true);
        if nullif(x ->> 'id', '') is not null then
          execute pg_catalog.format('select pg_catalog.to_jsonb(t) from %s t where t.id = $1 and t.deleted_at is null', tbl::regclass)
            into old using (x ->> 'id')::uuid;
          if old is null then
            raise exception using errcode = 'P0002', message = 'common.not_found', detail = x ->> 'name_en';
          end if;
          rid := (x ->> 'id')::uuid;
          if (old ->> 'name_en', old ->> 'name_ar', coalesce(old ->> 'shown', old ->> 'active')::boolean) is distinct from
             (pg_catalog.btrim(x ->> 'name_en'), pg_catalog.btrim(x ->> 'name_ar'), on_now) then
            perform core.check_version(tbl, rid, (x ->> 'version')::int, array['name_en', 'name_ar', 'shown', 'active', 'options', 'deleted_at']);
          end if;
          execute pg_catalog.format('update %s t set name_en = $2, name_ar = $3, %I = $4, sort = $5
              where t.id = $1 and (t.name_en, t.name_ar, t.%I, t.sort) is distinct from ($2, $3, $4, $5)',
              tbl::regclass, case part when 'statuses' then 'active' else 'shown' end, case part when 'statuses' then 'active' else 'shown' end)
            using rid, pg_catalog.btrim(x ->> 'name_en'), pg_catalog.btrim(x ->> 'name_ar'), on_now, i * 10;
          if part = 'columns' and x ? 'options' and old ->> 'kind' = 'list' and not (old ->> 'built_in')::boolean then
            update work.project_column t set options = pipeline.clean_options(x -> 'options')
            where t.id = rid and t.options is distinct from pipeline.clean_options(x -> 'options');
          end if;
        else
          -- a key is never used twice, even one that was removed: values are kept by it
          execute pg_catalog.format('select pipeline.fresh_key($1, array(select t.key from %s t))', tbl::regclass) into k using x ->> 'name_en';
          if part = 'statuses' then
            insert into work.project_status (key, name_en, name_ar, category, active, sort)
            values (k, pg_catalog.btrim(x ->> 'name_en'), pg_catalog.btrim(x ->> 'name_ar'), coalesce(x ->> 'category', 'active'), on_now, i * 10)
            returning id into rid;
          elsif part = 'columns' then
            insert into work.project_column (key, name_en, name_ar, kind, options, shown, sort)
            values (k, pg_catalog.btrim(x ->> 'name_en'), pg_catalog.btrim(x ->> 'name_ar'), coalesce(x ->> 'kind', 'text'),
                    case when x ->> 'kind' = 'list' then pipeline.clean_options(x -> 'options') else '[]'::jsonb end, on_now, i * 10)
            returning id into rid;
          else
            insert into work.project_section (key, name_en, name_ar, shown, sort)
            values (k, pg_catalog.btrim(x ->> 'name_en'), pg_catalog.btrim(x ->> 'name_ar'), on_now, i * 10)
            returning id into rid;
          end if;
        end if;
        kept := kept || rid;
      end loop;
      for gone in execute pg_catalog.format('select t.id, t.name_en, pg_catalog.to_jsonb(t) ->> ''built_in'' = ''true'' as built_in
          from %s t where t.deleted_at is null and not (t.id = any ($1))', tbl::regclass) using kept loop
        if gone.built_in then
          raise exception using errcode = 'P0001', message = 'project.part_locked', detail = gone.name_en;
        end if;
        if part = 'statuses' and exists (select 1 from work.project p where p.status_id = gone.id and p.deleted_at is null) then
          raise exception using errcode = 'P0001', message = 'project.status_has_projects', detail = gone.name_en;
        end if;
        execute pg_catalog.format('update %s set deleted_at = core.clock(), deleted_by = $2 where id = $1', tbl::regclass) using gone.id, me;
      end loop;
    end loop;
    if v ? 'statuses' and (select pg_catalog.count(distinct y.category) from work.project_status y
                           where y.active and y.deleted_at is null and y.category in ('active', 'done')) < 2 then
      raise exception using errcode = 'P0001', message = 'project.status_last';
    end if;
  exception
    when check_violation then
      get stacked diagnostics what = constraint_name;
      raise exception using errcode = 'P0001', message = case what when 'project_column_list_has_options' then 'project.options_required'
        when 'project_column_name_stays' then 'project.name_column_stays'
        when 'project_status_category_check' then 'common.invalid' when 'project_column_kind_check' then 'common.invalid'
        else 'project.part_name_required' end;
    when not_null_violation then
      raise exception using errcode = 'P0001', message = 'project.part_name_required';
    when invalid_text_representation then
      raise exception using errcode = 'P0001', message = 'common.invalid', detail = sqlerrm;
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- ================================================================ the doors (V124)
revoke all on function work.project_layout_fixed(), work.project_people(uuid), work.project_member_owners(uuid),
  work.project_may_edit(work.project, uuid), work.project_editable(uuid), work.project_clean_values(jsonb),
  work.project_clean_texts(jsonb), work.project_card_of(text, uuid, uuid), work.project_member_set(uuid, uuid, boolean),
  work.project_layout(), work.project_can(uuid), work.projects_screen(), work.project_activity(work.project, uuid),
  work.project_file_tokens(uuid, text), work.project_layout_save(jsonb), work.project_cards(uuid) from public;
grant execute on function work.project_member_set(uuid, uuid, boolean), work.projects_screen(),
  work.project_layout_save(jsonb), work.project_cards(uuid) to authenticated;

create function api.projects_screen() returns jsonb
language sql stable security invoker set search_path = '' as $$ select work.projects_screen() $$;
create function api.project_member_set(p_project uuid, p_person uuid, p_on boolean) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select work.project_member_set(p_project, p_person, p_on) $$;
create function api.project_layout_save(p_values jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select work.project_layout_save(p_values) $$;
create function api.project_cards(p_partner uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select work.project_cards(p_partner) $$;
grant execute on function api.project_cards(uuid), api.projects_screen(), api.project_member_set(uuid, uuid, boolean), api.project_layout_save(jsonb)
  to authenticated;
