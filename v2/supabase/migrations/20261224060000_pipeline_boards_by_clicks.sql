-- Landing 76 — the Pipeline by clicks (V700–V704; design boards 27–33; the owner's order of 22 Dec 2026: "nothing is
-- hard-coded … editable, addable, removable and hideable by clicks"). Forward-only (V103).
--
--   boards        a board is a row (pipeline.board): its names, what its funnel shows, which number is
--                 a card's value and which stage counts as won. Tenders and Partnerships are the two boards there were;
--                 Corporate deals is new, and an admin adds more like it. A board's key is its stages' `kind`.
--   stages        added, renamed, reordered, hidden and removed on the board. The locked meanings (V99, V457, V503) stay:
--                 what happens at Submitted, Awarded, Signed, Handed to Product, Onboarded and Lost happens as before, so
--                 such a stage is renamed or hidden, never removed; nor is a stage that has cards.
--   card fields   each board's own list (pipeline.field): the built-in ones are renamed, reordered and taken off the
--                 card; an admin adds text, number, date, person, list and link fields.
--   deals         pipeline.deal — the cards of the boards that are neither tenders nor partnerships.
--   who sees      a setting (pipeline.member_sees): with Own on the Pipeline a person sees the cards they are
--                 responsible for or made, or — set to 'department' — all of their department's, as before (V96).
--   tasks         a card's own tasks (pipeline.card_task): made from the card, kept in Tasks.
-- The measures (V400) still count tenders and partnerships only. Every seeded name is a starting value.

-- ================================================================ boards
create table pipeline.board (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]*$'),
  base text not null check (base in ('deal', 'tender', 'partnership')),
  name_en text not null check (pg_catalog.btrim(name_en) <> '' and pg_catalog.length(name_en) <= 60),
  name_ar text not null check (pg_catalog.btrim(name_ar) <> '' and pg_catalog.length(name_ar) <= 60),
  prefix text not null check (prefix ~ '^[A-Z]{2,5}$'),
  sort int not null default 0,
  funnel_count boolean not null default true,
  funnel_value boolean not null default true,
  funnel_conversion boolean not null default true,
  value_field text not null default 'value',
  won_stage_id uuid references pipeline.stage (id),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  constraint board_key_of_its_base check (case base when 'deal' then key not in ('tender', 'partnership') else key = base end)
);
comment on table pipeline.board is
  'The Pipeline''s boards (V700): their names, their funnel and which stage counts as won; base says what kind of card a board holds and never changes.';

alter table pipeline.stage add column shown boolean not null default true;
comment on column pipeline.stage.shown is 'Off: the stage keeps its cards and its history, and its column is left off the board (V701).';
alter table pipeline.stage drop constraint stage_kind_check;
alter table pipeline.lost_reason drop constraint lost_reason_kind_check;
alter table pipeline.stage drop constraint stage_meaning_of_its_kind;
alter table pipeline.stage add constraint stage_meaning_of_its_kind check (case kind
  when 'tender' then meaning in ('open', 'identified', 'preparing', 'submitted', 'clarifying', 'awarded', 'signed', 'lost',
                                 'cancelled')
  when 'partnership' then meaning in ('open', 'signed', 'handed_over', 'onboarded', 'lost')
  else meaning in ('open', 'won', 'lost') end);

-- ================================================================ a board's card fields
create table pipeline.field (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references pipeline.board (id),
  key text not null check (key ~ '^[a-z][a-z0-9_]*$'),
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
  unique (board_id, key),
  constraint field_list_has_options check (kind <> 'list' or built_in or pg_catalog.jsonb_array_length(options) > 0)
);
comment on table pipeline.field is
  'What a board''s card holds (V702): the built-in fields and the ones an admin adds; shown = on the card in its column.';

-- ================================================================ deals
create table pipeline.deal (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  board_id uuid not null references pipeline.board (id),
  title text not null constraint deal_title_check check (pg_catalog.btrim(title) <> '' and pg_catalog.length(title) <= 200),
  partner_id uuid not null references partner.partner (id),
  stage_id uuid not null references pipeline.stage (id),
  owner_id uuid not null references core.person (id),
  department_id uuid not null references core.department (id),
  source_id uuid not null references pipeline.source (id),
  value_sar numeric(16, 2) check (value_sar is null or value_sar >= 0),
  due_on date,
  next_step text check (next_step is null or (pg_catalog.btrim(next_step) <> '' and pg_catalog.length(next_step) <= 500)),
  won_on date,
  lost_reason_id uuid references pipeline.lost_reason (id),
  notes text check (notes is null or pg_catalog.length(notes) <= 20000),
  field_values jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(field_values) = 'object'),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create index deal_department on pipeline.deal (department_id) where deleted_at is null;
comment on table pipeline.deal is 'A card of a board that is neither the tenders'' nor the partnerships'' (V700).';

alter table pipeline.tender add column next_step text
  check (next_step is null or (pg_catalog.btrim(next_step) <> '' and pg_catalog.length(next_step) <= 500));
alter table pipeline.tender add column field_values jsonb not null default '{}'::jsonb
  check (pg_catalog.jsonb_typeof(field_values) = 'object');
alter table pipeline.opportunity add column field_values jsonb not null default '{}'::jsonb
  check (pg_catalog.jsonb_typeof(field_values) = 'object');
alter table pipeline.stage_change drop constraint stage_change_entity_table_check;
alter table pipeline.stage_change add constraint stage_change_entity_table_check
  check (entity_table in ('pipeline.tender', 'pipeline.opportunity', 'pipeline.deal'));

-- ================================================================ a card's tasks
create table pipeline.card_task (
  id uuid primary key default gen_random_uuid(),
  entity_table text not null check (entity_table in ('pipeline.tender', 'pipeline.opportunity', 'pipeline.deal')),
  entity_id uuid not null,
  task_id uuid not null references work.task (id),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create index card_task_entity on pipeline.card_task (entity_table, entity_id) where deleted_at is null;
create unique index card_task_once on pipeline.card_task (entity_table, entity_id, task_id) where deleted_at is null;
comment on table pipeline.card_task is 'The tasks made from a card (V704): each is an ordinary task, kept in Tasks.';

do $$
declare
  t text;
begin
  foreach t in array array['pipeline.board', 'pipeline.field', 'pipeline.deal', 'pipeline.card_task'] loop
    execute pg_catalog.format('alter table %s enable row level security', t);
    perform audit.track(t::regclass);
  end loop;
end $$;
select core.index_foreign_keys('pipeline');

-- A board keeps its key and its base; a field its board, its key, its kind and whether it is built in.
create function pipeline.board_fixed() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'board' then
    if (new.key, new.base) is distinct from (old.key, old.base) then
      raise exception using errcode = 'P0001', message = 'list.meaning_locked';
    end if;
  elsif (new.board_id, new.key, new.kind, new.built_in) is distinct from (old.board_id, old.key, old.kind, old.built_in) then
    raise exception using errcode = 'P0001', message = 'list.meaning_locked';
  end if;
  return new;
end
$$;
create trigger fixed before update on pipeline.board for each row execute function pipeline.board_fixed();
create trigger fixed before update on pipeline.field for each row execute function pipeline.board_fixed();

-- ================================================================ the seeds: starting values, changed on screen
select audit.begin('system', 'list.seeded', null, 'Landing 76: the Pipeline''s boards, stages and card fields');
insert into pipeline.board (key, base, name_en, name_ar, prefix, sort) values
  ('corporate', 'deal', 'Corporate deals', 'صفقات الشركات', 'CRD', 10),
  ('tender', 'tender', 'Tenders', 'المنافسات', 'TND', 20),
  ('partnership', 'partnership', 'Partnerships', 'الشراكات', 'OPP', 30);
insert into pipeline.stage (kind, key, name_en, name_ar, meaning, sort, shown) values
  ('corporate', 'lead', 'Lead', 'فرصة أولية', 'open', 10, true),
  ('corporate', 'contacted', 'Contacted', 'تم التواصل', 'open', 20, true),
  ('corporate', 'proposal', 'Proposal', 'عرض مقدّم', 'open', 30, true),
  ('corporate', 'negotiation', 'Negotiation', 'تفاوض', 'open', 40, true),
  ('corporate', 'won', 'Won', 'تم الفوز', 'won', 50, true),
  ('corporate', 'lost', 'Lost', 'خاسرة', 'lost', 90, false);
insert into pipeline.lost_reason (kind, key, name_en, name_ar, sort)
select 'corporate', r.key, r.name_en, r.name_ar, r.sort from pipeline.lost_reason r
where r.kind = 'partnership' and r.deleted_at is null and r.active;
insert into pipeline.field (board_id, key, name_en, name_ar, kind, built_in, shown, sort)
select b.id, f.key, f.name_en, f.name_ar, f.kind, true, f.shown, f.sort
from pipeline.board b
join (values
  ('all', 'partner', 'Partner', 'الشريك', 'link', true, 10),
  ('all', 'owner', 'Responsible', 'المسؤول', 'person', true, 20),
  ('all', 'value', 'Value', 'القيمة', 'number', true, 30),
  ('all', 'due', 'Due date', 'تاريخ الاستحقاق', 'date', true, 40),
  ('all', 'next_step', 'Next step', 'الخطوة التالية', 'text', false, 50),
  ('all', 'source', 'Source', 'المصدر', 'list', false, 55),
  ('tender', 'awarded_value', 'Awarded value', 'قيمة الترسية', 'number', false, 60),
  ('tender', 'etimad_ref', 'Etimad reference', 'مرجع اعتماد', 'text', false, 70),
  ('tender', 'tender_no', 'Tender number', 'رقم المنافسة', 'text', false, 80),
  ('partnership', 'ticket_ref', 'Direct ticket', 'تذكرة دايركت', 'text', false, 60)
) f(base, key, name_en, name_ar, kind, shown, sort) on f.base in ('all', b.base);
select audit.end();

-- Every stage and lost reason is one of a board's.
alter table pipeline.stage add constraint stage_of_a_board foreign key (kind) references pipeline.board (key);
alter table pipeline.lost_reason add constraint lost_reason_of_a_board foreign key (kind) references pipeline.board (key);
select core.index_foreign_keys('pipeline');

-- ================================================================ who sees and who changes
create function pipeline.table_of(p_entity text) returns text
language sql immutable set search_path = ''
as $$ select case p_entity when 'tender' then 'pipeline.tender' when 'opportunity' then 'pipeline.opportunity'
                           when 'deal' then 'pipeline.deal' end $$;
create function pipeline.entity_of(p_base text) returns text
language sql immutable set search_path = ''
as $$ select case p_base when 'partnership' then 'opportunity' else p_base end $$;

-- The board a card is on.
create function pipeline.board_of(p_table text, p_id uuid) returns pipeline.board
language sql stable security definer set search_path = ''
as $$
  select b from pipeline.board b
  where b.key = case p_table when 'pipeline.tender' then 'tender' when 'pipeline.opportunity' then 'partnership'
                else (select x.key from pipeline.deal d join pipeline.board x on x.id = d.board_id where d.id = p_id) end
$$;

create or replace function pipeline.row_of(p_table text, p_id uuid, out card_table text, out card_id uuid, out department_id uuid)
language plpgsql stable security definer set search_path = ''
as $$
begin
  case p_table
    when 'pipeline.tender', 'pipeline.opportunity', 'pipeline.deal' then card_table := p_table; card_id := p_id;
    when 'pipeline.stage_change' then select x.entity_table, x.entity_id into card_table, card_id
                                      from pipeline.stage_change x where x.id = p_id;
    when 'pipeline.card_task' then select x.entity_table, x.entity_id into card_table, card_id
                                   from pipeline.card_task x where x.id = p_id;
    else null;
  end case;
  department_id := case card_table
    when 'pipeline.tender' then (select x.department_id from pipeline.tender x where x.id = card_id)
    when 'pipeline.opportunity' then (select x.department_id from pipeline.opportunity x where x.id = card_id)
    when 'pipeline.deal' then (select x.department_id from pipeline.deal x where x.id = card_id) end;
end
$$;

create or replace function pipeline.card_owners(p_table text, p_id uuid) returns setof uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_table = 'pipeline.tender' then
    return query select x.owner_id from pipeline.tender x where x.id = p_id union select x.created_by from pipeline.tender x where x.id = p_id;
  elsif p_table = 'pipeline.opportunity' then
    return query select x.owner_id from pipeline.opportunity x where x.id = p_id
                 union select x.created_by from pipeline.opportunity x where x.id = p_id;
  elsif p_table = 'pipeline.deal' then
    return query select x.owner_id from pipeline.deal x where x.id = p_id
                 union select x.created_by from pipeline.deal x where x.id = p_id;
  end if;
end
$$;
create function pipeline.deal_owners(p_id uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$ select pipeline.card_owners('pipeline.deal', p_id) $$;
create function pipeline.card_task_owners(p_id uuid) returns setof uuid
language sql stable security definer set search_path = ''
as $$ select pipeline.card_owners(x.entity_table, x.entity_id) from pipeline.card_task x where x.id = p_id $$;

-- V703: with Own on the Pipeline, a card is seen by the people on it — its responsible and its maker — unless the
-- setting opens the department's cards to the whole team; "Edit someone else's work" (V-extra access) sees them too.
create or replace function pipeline.row_level(p_table text, p_id uuid, p_person uuid) returns core.level
language plpgsql stable security definer set search_path = ''
as $$
declare
  o record;
  lvl core.level;
begin
  select * into o from pipeline.row_of(p_table, p_id);
  if o.department_id is null or not work.sees_department(p_person, o.department_id) then
    return 'none';
  end if;
  lvl := authz.level_of(p_person, 'pipeline');
  if lvl = 'own'
     and coalesce(core.setting_at('pipeline.member_sees', null, core.riyadh_today()) #>> '{}', 'own') <> 'department'
     and not (p_person in (select pipeline.card_owners(o.card_table, o.card_id)))
     and not core.extra_access(p_person, 'records.edit_others') then
    return 'none';
  end if;
  return lvl;
end
$$;

create or replace function pipeline.card_editable(p_table text, p_id uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  lvl core.level;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  lvl := pipeline.row_level(p_table, p_id, me);
  if lvl < 'view'
     or (p_table = 'pipeline.tender' and not exists (select 1 from pipeline.tender x where x.id = p_id and x.deleted_at is null))
     or (p_table = 'pipeline.opportunity'
         and not exists (select 1 from pipeline.opportunity x where x.id = p_id and x.deleted_at is null))
     or (p_table = 'pipeline.deal' and not exists (select 1 from pipeline.deal x where x.id = p_id and x.deleted_at is null)) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if not (lvl = 'full' or (lvl = 'own' and (me in (select pipeline.card_owners(p_table, p_id))
                                        or core.extra_access(me, 'records.edit_others')))) then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', 'pipeline', 'level', 'own')::text;
  end if;
end
$$;

create or replace function pipeline.card_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  j jsonb := pg_catalog.to_jsonb(new);
  v_kind text := case tg_table_name when 'tender' then 'tender' when 'opportunity' then 'partnership'
                 else (select b.key from pipeline.board b where b.id = (j ->> 'board_id')::uuid and b.base = 'deal') end;
begin
  if tg_table_name = 'deal' and tg_op = 'UPDATE'
     and (j ->> 'board_id') is distinct from (pg_catalog.to_jsonb(old) ->> 'board_id') then
    raise exception using errcode = 'P0001', message = 'pipeline.stage_of_other_board';
  end if;
  if not exists (select 1 from pipeline.stage s where s.id = new.stage_id and s.kind = v_kind) then
    raise exception using errcode = 'P0001', message = 'pipeline.stage_of_other_board';
  end if;
  if new.lost_reason_id is not null
     and not exists (select 1 from pipeline.lost_reason r where r.id = new.lost_reason_id and r.kind = v_kind) then
    raise exception using errcode = 'P0001', message = 'pipeline.reason_of_other_board';
  end if;
  if tg_table_name = 'opportunity'
     and not exists (select 1 from partner.side_type t where t.id = (j ->> 'type_id')::uuid and t.side = j ->> 'side') then
    raise exception using errcode = 'P0001', message = 'opportunity.type_of_other_side';
  end if;
  if tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id then
    perform work.require_person(new.owner_id);
  end if;
  return new;
end
$$;
create trigger guard before insert or update on pipeline.deal for each row execute function pipeline.card_guard();

create function pipeline.deal_file_tokens(p_id uuid, p_locale text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select partner.partner_file_tokens(d.partner_id, p_locale) || pg_catalog.jsonb_build_object(
    'number', d.number, 'title', d.title, 'record', d.number || ' · ' || d.title)
  from pipeline.deal d where d.id = p_id
$$;

-- ================================================================ a card's own field values
-- The values given for a board's added fields, checked against each field's kind; null takes one away.
create function pipeline.clean_values(p_board uuid, p_values jsonb) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  k text;
  x text;
  f pipeline.field;
  r jsonb := '{}'::jsonb;
begin
  if p_values is null or pg_catalog.jsonb_typeof(p_values) <> 'object' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  for k, x in select * from pg_catalog.jsonb_each_text(p_values) loop
    select * into f from pipeline.field y where y.board_id = p_board and y.key = k and y.deleted_at is null and not y.built_in;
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
      raise exception using errcode = 'P0001', message = 'pipeline.field_value_invalid', detail = k;
    end;
    if x is not null and (pg_catalog.length(x) > 500 or (f.kind = 'link' and x !~ '^https?://[^\s]+$')
       or (f.kind = 'list' and not exists (select 1 from pg_catalog.jsonb_array_elements(f.options) o where o ->> 'key' = x))) then
      raise exception using errcode = 'P0001', message = 'pipeline.field_value_invalid', detail = k;
    end if;
    r := r || pg_catalog.jsonb_build_object(k, x);
  end loop;
  return r;
end
$$;

-- ================================================================ a deal: create and change
create function pipeline.deal_save(p_board text, p_id uuid, p_values jsonb, p_version int default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  v jsonb := coalesce(p_values, '{}'::jsonb);
  k text;
  b pipeline.board;
  t pipeline.deal;
  v_partner uuid;
  v_owner uuid;
  dept uuid;
  first_stage pipeline.stage;
  v_id uuid;
  req uuid;
  what text;
  yr int := pg_catalog.date_part('year', core.riyadh_today())::int;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  for k in select pg_catalog.jsonb_object_keys(v) loop
    if k not in ('title', 'partner_id', 'owner_id', 'source', 'value_sar', 'due_on', 'next_step', 'notes') then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = k;
    end if;
  end loop;
  if p_id is not null then
    perform pipeline.card_editable('pipeline.deal', p_id);
    select * into t from pipeline.deal where id = p_id;
  else
    perform authz.require('pipeline', 'own');
    select * into b from pipeline.board x where x.key = p_board and x.base = 'deal' and x.deleted_at is null;
    if b.id is null then
      raise exception using errcode = 'P0001', message = 'pipeline.unknown_board', detail = p_board;
    end if;
  end if;
  v_partner := coalesce(nullif(v ->> 'partner_id', '')::uuid, t.partner_id);
  if v_partner is null then
    raise exception using errcode = 'P0001', message = 'pipeline.partner_required';
  end if;
  if v_partner is distinct from t.partner_id and not authz.can_see_as(me, 'partner.partner', v_partner) then
    raise exception using errcode = 'P0002', message = 'common.not_found', detail = 'partner.partner';
  end if;
  if (p_id is null and nullif(v ->> 'source', '') is null) or (v ? 'source' and nullif(v ->> 'source', '') is null) then
    raise exception using errcode = 'P0001', message = 'pipeline.source_required';
  end if;
  v_owner := coalesce(nullif(v ->> 'owner_id', '')::uuid, t.owner_id, me);
  if v_owner is distinct from coalesce(t.owner_id, me) and not authz.can('pipeline.assign') then
    raise exception using errcode = '42501', message = 'access.needs_capability', detail = 'pipeline.assign';
  end if;
  begin
    if p_id is null then
      select x.department_id into dept from core.person x where x.id = v_owner;
      select s.* into first_stage from pipeline.stage s
      where s.kind = b.key and s.meaning = 'open' and s.active and s.deleted_at is null order by s.sort, s.key limit 1;
      req := audit.begin('ui', 'deal.created', null);
      insert into pipeline.deal (number, board_id, title, partner_id, stage_id, owner_id, department_id, source_id, value_sar,
                                 due_on, next_step, notes)
      values (core.format_number(b.prefix, yr, core.next_number('deal_' || pg_catalog.lower(b.prefix), yr), 3), b.id,
              pg_catalog.btrim(v ->> 'title'), v_partner, first_stage.id, v_owner, dept,
              pipeline.list_id('pipeline.source', null, v ->> 'source'), nullif(v ->> 'value_sar', '')::numeric,
              nullif(v ->> 'due_on', '')::date, nullif(pg_catalog.btrim(v ->> 'next_step'), ''),
              nullif(pg_catalog.btrim(v ->> 'notes'), ''))
      returning id into v_id;
      insert into pipeline.stage_change (entity_table, entity_id, to_stage_id, happened_on)
      values ('pipeline.deal', v_id, first_stage.id, core.riyadh_today());
    else
      perform core.check_version('pipeline.deal', p_id, p_version, array(select pg_catalog.jsonb_object_keys(v)));
      req := audit.begin('ui', 'deal.changed', pg_catalog.jsonb_build_object('number', t.number));
      update pipeline.deal set
        title = case when v ? 'title' then pg_catalog.btrim(v ->> 'title') else title end,
        partner_id = v_partner,
        owner_id = v_owner,
        source_id = case when v ? 'source' then pipeline.list_id('pipeline.source', null, v ->> 'source') else source_id end,
        value_sar = case when v ? 'value_sar' then nullif(v ->> 'value_sar', '')::numeric else value_sar end,
        due_on = case when v ? 'due_on' then nullif(v ->> 'due_on', '')::date else due_on end,
        next_step = case when v ? 'next_step' then nullif(pg_catalog.btrim(v ->> 'next_step'), '') else next_step end,
        notes = case when v ? 'notes' then nullif(pg_catalog.btrim(v ->> 'notes'), '') else notes end
      where id = p_id;
      v_id := p_id;
    end if;
  exception
    when check_violation then
      get stacked diagnostics what = constraint_name;
      raise exception using errcode = 'P0001', message = pipeline.refused(what);
    when not_null_violation then
      get stacked diagnostics what = column_name;
      raise exception using errcode = 'P0001', message = 'pipeline.' || what || '_required';
    when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range then
      raise exception using errcode = 'P0001', message = 'common.invalid', detail = sqlerrm;
  end;
  if v_owner is distinct from t.owner_id then
    perform notify.push_assigned(v_owner, 'assigned', 'pipeline.deal', v_id);
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', v_id, 'request_id', req,
    'number', (select x.number from pipeline.deal x where x.id = v_id),
    'version', (select x.version from pipeline.deal x where x.id = v_id));
end
$$;

-- One door for a card of any board: the same words for the same things (value, due, next step, the board's own fields),
-- given to the card's own save; one request, one Undo. A new card may start in a later stage: it is moved there at once.
create function pipeline.card_save(p_board text, p_id uuid, p_values jsonb, p_version int default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v jsonb := coalesce(p_values, '{}'::jsonb);
  b pipeline.board;
  tbl text;
  k text;
  inner_v jsonb := '{}'::jsonb;
  extra text[] := '{}';
  vals jsonb;
  r jsonb;
  v_id uuid := p_id;
  req uuid;
  num text;
begin
  if authz.me() is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if pg_catalog.jsonb_typeof(v) <> 'object' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  select * into b from pipeline.board x where x.key = p_board and x.deleted_at is null;
  if b.id is null then
    raise exception using errcode = 'P0001', message = 'pipeline.unknown_board', detail = p_board;
  end if;
  tbl := pipeline.table_of(pipeline.entity_of(b.base));
  if p_id is not null then
    perform pipeline.card_editable(tbl, p_id);
    if (pipeline.board_of(tbl, p_id)).id is distinct from b.id then
      raise exception using errcode = 'P0002', message = 'common.not_found';
    end if;
    if v ? 'stage' then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = 'stage';
    end if;
  end if;
  for k in select pg_catalog.jsonb_object_keys(v) loop
    if k = 'value' then
      inner_v := inner_v || pg_catalog.jsonb_build_object(case b.base when 'partnership' then 'expected_value_sar' else 'value_sar' end, v -> k);
    elsif k = 'due' then
      inner_v := inner_v || pg_catalog.jsonb_build_object(case b.base when 'partnership' then 'next_step_on' when 'tender' then 'submission_due_on' else 'due_on' end, v -> k);
    elsif k = 'fields' or (k = 'next_step' and b.base = 'tender') then
      extra := extra || case k when 'fields' then 'field_values' else k end;
    elsif k <> 'stage' then
      inner_v := inner_v || pg_catalog.jsonb_build_object(k, v -> k);
    end if;
  end loop;
  num := case when p_id is null then null else pipeline.card_row(tbl, p_id, authz.me()) ->> 'number' end;
  req := audit.begin('ui', case when p_id is null then 'pipeline.card_added' else 'pipeline.card_changed' end,
                     pg_catalog.jsonb_build_object('number', num, 'title', v ->> 'title'));
  if p_id is null or inner_v <> '{}'::jsonb then
    r := case b.base when 'tender' then pipeline.tender_save(p_id, inner_v, p_version)
                     when 'partnership' then pipeline.opportunity_save(p_id, inner_v, p_version)
                     else pipeline.deal_save(b.key, p_id, inner_v, p_version) end;
    v_id := (r ->> 'id')::uuid;
  end if;
  if pg_catalog.cardinality(extra) > 0 then
    if p_id is not null then
      perform core.check_version(tbl, p_id, p_version, extra);
    end if;
    if v ? 'fields' then
      vals := pipeline.clean_values(b.id, v -> 'fields');
      execute pg_catalog.format('update %s set field_values = pg_catalog.jsonb_strip_nulls(field_values || $1) where id = $2', tbl::regclass)
        using vals, v_id;
    end if;
    if 'next_step' = any (extra) then
      update pipeline.tender set next_step = nullif(pg_catalog.btrim(v ->> 'next_step'), '') where id = v_id;
    end if;
  end if;
  if nullif(v ->> 'stage', '') is not null
     and (pipeline.stage_of(b.key, v ->> 'stage')).id is distinct from
         (pipeline.card_row(tbl, v_id, authz.me()) ->> 'stage_id')::uuid then
    perform pipeline.move(pipeline.entity_of(b.base), v_id, v ->> 'stage');
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', v_id, 'request_id', req,
    'number', pipeline.card_row(tbl, v_id, authz.me()) ->> 'number',
    'version', (pipeline.card_row(tbl, v_id, authz.me()) ->> 'version')::int);
end
$$;

-- ================================================================ moving a card: as V603 left it, for every board
create or replace function pipeline.move(p_entity text, p_id uuid, p_stage text, p_happened_on date default null,
                              p_values jsonb default null, p_version int default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  tbl text := pipeline.table_of(p_entity);
  v_kind text;
  v jsonb := coalesce(p_values, '{}'::jsonb);
  k text;
  card jsonb;
  cur pipeline.stage;
  s pipeline.stage;
  x pipeline.stage;
  d date := coalesce(p_happened_on, core.riyadh_today());
  last_on date;
  backward boolean;
  reason text := nullif(pg_catalog.btrim(v ->> 'note'), '');
  lost uuid;
  passed text[] := '{}';
  prev uuid;
  req uuid;
  offers text[] := '{}';
  reached text[];
  side_type uuid;
  logs_contract boolean := false;
  contract jsonb;
begin
  if tbl is null then
    raise exception using errcode = 'P0001', message = 'pipeline.unknown_board', detail = p_entity;
  end if;
  for k in select pg_catalog.jsonb_object_keys(v) loop
    if k not in ('note', 'lost_reason', 'awarded_value_sar', 'ticket_ref') then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = k;
    end if;
  end loop;
  perform pipeline.card_editable(tbl, p_id);
  v_kind := (pipeline.board_of(tbl, p_id)).key;
  execute pg_catalog.format('select pg_catalog.to_jsonb(c) from %s c where c.id = $1', tbl::regclass) into card using p_id;
  select * into cur from pipeline.stage where id = (card ->> 'stage_id')::uuid;
  s := pipeline.stage_of(v_kind, p_stage);
  if s.id is null then
    raise exception using errcode = 'P0002', message = 'pipeline.unknown_stage', detail = p_stage;
  end if;
  if s.id = cur.id then
    raise exception using errcode = 'P0001', message = 'pipeline.same_stage';
  end if;
  if d > core.riyadh_today() then
    raise exception using errcode = 'P0001', message = 'common.date_in_future';
  end if;
  select pg_catalog.max(c.happened_on) into last_on from pipeline.stage_change c
  where c.entity_table = tbl and c.entity_id = p_id and c.deleted_at is null;
  if d < last_on then
    raise exception using errcode = 'P0001', message = 'pipeline.before_last_move', detail = last_on::text;
  end if;
  -- V701: losing a card is never a move back, wherever Lost stands; bringing one back from Lost always is
  backward := case when s.meaning in ('lost', 'cancelled') then false when cur.meaning in ('lost', 'cancelled') then true
                   else s.sort < cur.sort end;
  if backward and reason is null then
    raise exception using errcode = 'P0001', message = 'pipeline.backward_needs_reason';
  end if;
  if s.meaning in ('lost', 'cancelled') then
    lost := pipeline.list_id('pipeline.lost_reason', v_kind, v ->> 'lost_reason');
    if lost is null then
      raise exception using errcode = 'P0001', message = 'pipeline.lost_needs_reason';
    end if;
  end if;
  if p_version is not null then                          -- a drag on the board names none; the stage field does
    perform core.check_version(tbl, p_id, p_version, array['stage_id']);
  end if;

  -- the meanings reached: the target's, and on a forward move each required stage's on the way
  reached := array[s.meaning];
  if not backward and s.meaning not in ('lost', 'cancelled') then
    for x in select * from pipeline.stage y
             where y.kind = v_kind and y.deleted_at is null and y.active and not y.optional
               and y.meaning not in ('lost', 'cancelled') and y.sort > cur.sort and y.sort < s.sort
             order by y.sort loop
      passed := passed || x.id::text;
      reached := reached || x.meaning;
    end loop;
  end if;
  if v_kind = 'tender' and 'awarded' = any (reached)
     and coalesce(nullif(v ->> 'awarded_value_sar', '')::numeric, (card ->> 'awarded_value_sar')::numeric) is null then
    raise exception using errcode = 'P0001', message = 'tender.awarded_needs_value';
  end if;
  if v_kind = 'partnership' and 'handed_over' = any (reached)
     and coalesce(nullif(pg_catalog.btrim(v ->> 'ticket_ref'), ''), card ->> 'ticket_ref') is null then
    raise exception using errcode = 'P0001', message = 'opportunity.handover_needs_ticket';
  end if;

  -- V603: a tender moving forward into Signed logs its Contract signed in this request, unless it has one or its
  -- owner's department has no plan, or no Contract signed category, for the signing year
  logs_contract := v_kind = 'tender' and not backward and s.meaning = 'signed'
                   and perf.tender_contract(p_id) is null and perf.contract_category_for_tender(p_id, d) is not null;
  req := audit.begin('ui', case when logs_contract then 'tender.signed' else 'pipeline.moved' end,
                     pg_catalog.jsonb_build_object('number', card ->> 'number', 'stage', s.key), reason);
  perform audit.happened(p_happened_on);
  prev := cur.id;
  foreach k in array passed loop
    insert into pipeline.stage_change (entity_table, entity_id, from_stage_id, to_stage_id, passed, happened_on)
    values (tbl, p_id, prev, k::uuid, true, d);
    prev := k::uuid;
  end loop;
  insert into pipeline.stage_change (entity_table, entity_id, from_stage_id, to_stage_id, happened_on, note)
  values (tbl, p_id, prev, s.id, d, reason);

  if v_kind = 'tender' then
    update pipeline.tender t set
      stage_id = s.id,
      submitted_on = case when not backward and 'submitted' = any (reached) then d
                          when backward and s.sort < (select y.sort from pipeline.stage y where y.kind = 'tender'
                                                      and y.meaning = 'submitted' and y.deleted_at is null) then null
                          else t.submitted_on end,
      awarded_value_sar = coalesce(nullif(v ->> 'awarded_value_sar', '')::numeric, t.awarded_value_sar),
      awarded_on = case when not backward and 'awarded' = any (reached) then d
                        when backward and s.sort < (select y.sort from pipeline.stage y where y.kind = 'tender'
                                                    and y.meaning = 'awarded' and y.deleted_at is null) then null
                        else t.awarded_on end,
      signed_on = case when not backward and 'signed' = any (reached) then d
                       when backward and s.sort < (select y.sort from pipeline.stage y where y.kind = 'tender'
                                                   and y.meaning = 'signed' and y.deleted_at is null) then null
                       else t.signed_on end,
      lost_reason_id = case when s.meaning in ('lost', 'cancelled') then lost else null end
    where t.id = p_id;
    if logs_contract then
      contract := perf.contract_from_tender(p_id, d);
    end if;
    if s.meaning = 'signed' then
      offers := case when perf.tender_contract(p_id) is null then array['log_achievement', 'new_project']
                     else array['new_project'] end;
    end if;
  elsif p_entity = 'deal' then
    update pipeline.deal t set
      stage_id = s.id,
      won_on = case when not backward and 'won' = any (reached) then d
                    when backward and s.sort < (select y.sort from pipeline.stage y where y.kind = v_kind
                                                and y.meaning = 'won' and y.deleted_at is null) then null
                    else t.won_on end,
      lost_reason_id = case when s.meaning = 'lost' then lost else null end
    where t.id = p_id;
  else
    update pipeline.opportunity o set
      stage_id = s.id,
      ticket_ref = coalesce(nullif(pg_catalog.btrim(v ->> 'ticket_ref'), ''), o.ticket_ref),
      signed_on = case when not backward and 'signed' = any (reached) then d
                       when backward and s.sort < (select y.sort from pipeline.stage y where y.kind = 'partnership'
                                                   and y.meaning = 'signed' and y.deleted_at is null) then null
                       else o.signed_on end,
      handed_over_on = case when not backward and 'handed_over' = any (reached) then d
                            when backward and s.sort < (select y.sort from pipeline.stage y where y.kind = 'partnership'
                                                        and y.meaning = 'handed_over' and y.deleted_at is null) then null
                            else o.handed_over_on end,
      onboarded_on = case when not backward and 'onboarded' = any (reached) then d
                          when backward and s.sort < (select y.sort from pipeline.stage y where y.kind = 'partnership'
                                                      and y.meaning = 'onboarded' and y.deleted_at is null) then null
                          else o.onboarded_on end,
      lost_reason_id = case when s.meaning = 'lost' then lost else null end
    where o.id = p_id;
    -- Onboarded: the organisation's side switched on when it is not, and Active from that day (V99)
    if s.meaning = 'onboarded' then
      side_type := (card ->> 'type_id')::uuid;
      if not partner.side_on((card ->> 'partner_id')::uuid, card ->> 'side') then
        perform partner.side_put((card ->> 'partner_id')::uuid, card ->> 'side',
          pg_catalog.jsonb_build_object('type_id', side_type, 'owner_id', card ->> 'owner_id'),
          'onboarded: ' || (card ->> 'number'));
      end if;
      if partner.status_of((card ->> 'partner_id')::uuid, card ->> 'side', d) is distinct from 'active' then
        insert into partner.side_status_change (partner_id, side, status, effective_on, note)
        values ((card ->> 'partner_id')::uuid, card ->> 'side', 'active', d, 'onboarded: ' || (card ->> 'number'));
      end if;
    end if;
    if s.meaning = 'signed' then
      offers := array['log_achievement',
                      case card ->> 'side' when 'client' then 'corporate_onboarding' else 'supplier_onboarding' end];
    end if;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'stage', s.key, 'meaning', s.meaning,
    'passed', (select coalesce(pg_catalog.jsonb_agg(y.key order by y.sort), '[]'::jsonb) from pipeline.stage y
               where y.id::text = any (passed)),
    'offers', pg_catalog.to_jsonb(offers), 'achievement', contract, 'request_id', req);
end
$$;

create or replace function pipeline.remove(p_entity text, p_ids uuid[], p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  tbl text := pipeline.table_of(p_entity);
  i uuid;
  req uuid;
  k int;
begin
  if tbl is null then
    raise exception using errcode = 'P0001', message = 'pipeline.unknown_board', detail = p_entity;
  end if;
  if p_ids is null or pg_catalog.cardinality(p_ids) = 0 then
    raise exception using errcode = 'P0001', message = 'common.nothing_selected';
  end if;
  foreach i in array p_ids loop
    perform pipeline.card_editable(tbl, i);
  end loop;
  req := audit.begin('ui', p_entity || '.removed',
                     pg_catalog.jsonb_build_object('count', pg_catalog.cardinality(p_ids)), p_reason);
  execute pg_catalog.format('update %s set deleted_at = core.clock(), deleted_by = $1, delete_reason = $2 where id = any ($3)',
                            tbl::regclass) using me, p_reason, p_ids;
  get diagnostics k = row_count;
  perform audit.end();
  return pg_catalog.jsonb_build_object('count', k, 'request_id', req);
end
$$;

-- ================================================================ reading
create or replace function pipeline.card_row(p_table text, p_id uuid, p_reader uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  c jsonb;
  s pipeline.stage;
begin
  execute pg_catalog.format('select pg_catalog.to_jsonb(c) from %s c where c.id = $1 and c.deleted_at is null',
                            p_table::regclass) into c using p_id;
  if c is null then
    return null;
  end if;
  select * into s from pipeline.stage where id = (c ->> 'stage_id')::uuid;
  return pg_catalog.jsonb_build_object(
    'id', c -> 'id', 'number', c -> 'number', 'title', c -> 'title', 'partner_id', c -> 'partner_id',
    'partner_number', (select p.number from partner.partner p where p.id = (c ->> 'partner_id')::uuid),
    'partner_en', (select p.trade_name_en from partner.partner p where p.id = (c ->> 'partner_id')::uuid),
    'partner_ar', (select p.trade_name_ar from partner.partner p where p.id = (c ->> 'partner_id')::uuid),
    'owner_id', c -> 'owner_id', 'department_id', c -> 'department_id',
    'stage_id', s.id, 'stage', s.key, 'stage_en', s.name_en, 'stage_ar', s.name_ar, 'meaning', s.meaning,
    'source', (select x.key from pipeline.source x where x.id = (c ->> 'source_id')::uuid),
    'lost_reason', (select x.key from pipeline.lost_reason x where x.id = (c ->> 'lost_reason_id')::uuid),
    'value_sar', coalesce(c -> 'value_sar', c -> 'expected_value_sar'),
    'since', (select pg_catalog.max(h.happened_on) from pipeline.stage_change h
              where h.entity_table = p_table and h.entity_id = p_id and h.deleted_at is null),
    'due', coalesce(c -> 'due_on', c -> 'submission_due_on', c -> 'next_step_on'),
    -- how far the card came (V701): its stage or, once lost, the last one before
    'reached', case when s.meaning not in ('lost', 'cancelled') then s.id else (
      select h.to_stage_id from pipeline.stage_change h join pipeline.stage t on t.id = h.to_stage_id
      where h.entity_table = p_table and h.entity_id = p_id and h.deleted_at is null and t.meaning not in ('lost', 'cancelled')
      order by h.happened_on desc, h.seq desc limit 1) end,
    'level', pipeline.row_level(p_table, p_id, p_reader), 'version', c -> 'version')
    || (c - array['id', 'number', 'title', 'partner_id', 'owner_id', 'department_id', 'stage_id', 'source_id',
                  'lost_reason_id', 'value_sar', 'expected_value_sar', 'version', 'created_at', 'created_by',
                  'updated_at', 'updated_by', 'deleted_at', 'deleted_by', 'delete_reason']);
end
$$;

-- A card's tasks, those the reader may see.
create function pipeline.card_tasks(p_table text, p_id uuid, p_reader uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', t.id, 'number', t.number, 'title', t.title, 'owner_id', t.owner_id, 'due_on', t.due_on,
    'status_en', s.name_en, 'status_ar', s.name_ar, 'meaning', s.meaning) order by s.meaning in ('done', 'cancelled'), t.due_on, t.number), '[]'::jsonb)
  from pipeline.card_task x join work.task t on t.id = x.task_id and t.deleted_at is null
  join work.task_status s on s.id = t.status_id
  where x.entity_table = p_table and x.entity_id = p_id and x.deleted_at is null
    and authz.can_see_as(p_reader, 'work.task', t.id)
$$;

create or replace function pipeline.card(p_entity text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  tbl text := pipeline.table_of(p_entity);
  r jsonb;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if tbl is null or pipeline.row_level(tbl, p_id, me) < 'view' then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  r := pipeline.card_row(tbl, p_id, me);
  if r is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return r || pg_catalog.jsonb_build_object('board', (pipeline.board_of(tbl, p_id)).key, 'tasks', pipeline.card_tasks(tbl, p_id, me), 'history', coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', h.id, 'from', f.key, 'to', t.key, 'to_en', t.name_en, 'to_ar', t.name_ar, 'passed', h.passed,
      'happened_on', h.happened_on, 'logged_at', h.logged_at, 'note', h.note, 'by', h.created_by)
      order by h.happened_on, h.seq)
    from pipeline.stage_change h join pipeline.stage t on t.id = h.to_stage_id
    left join pipeline.stage f on f.id = h.from_stage_id
    where h.entity_table = tbl and h.entity_id = p_id and h.deleted_at is null), '[]'::jsonb));
end
$$;

create or replace function pipeline.board(p_entity text, p_filter jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  tbl text := case p_entity when 'tender' then 'pipeline.tender' when 'opportunity' then 'pipeline.opportunity' end;
  v_kind text := case p_entity when 'tender' then 'tender' else 'partnership' end;
  f jsonb := coalesce(p_filter, '{}'::jsonb);
  cards jsonb;
begin
  perform authz.require('pipeline', 'view');
  if tbl is null then
    raise exception using errcode = 'P0001', message = 'pipeline.unknown_board', detail = p_entity;
  end if;
  execute pg_catalog.format($q$
    select coalesce(pg_catalog.jsonb_agg(pipeline.card_row(%1$L, c.id, $1) order by c.number), '[]'::jsonb)
    from %2$s c
    where c.deleted_at is null and pipeline.row_level(%1$L, c.id, $1) >= 'view'
      and ($2 ->> 'owner_id' is null or c.owner_id = ($2 ->> 'owner_id')::uuid)
      and ($2 ->> 'partner_id' is null or c.partner_id = ($2 ->> 'partner_id')::uuid)
      and (not coalesce(($2 ->> 'mine')::boolean, false) or $1 in (c.owner_id, c.created_by))
      %3$s$q$, tbl, tbl::regclass,
      case when v_kind = 'partnership' then 'and ($2 ->> ''side'' is null or c.side = $2 ->> ''side'')' else '' end)
    into cards using me, f;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'stage', s.key, 'name_en', s.name_en, 'name_ar', s.name_ar, 'meaning', s.meaning, 'optional', s.optional,
      'count', (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(cards) c where c ->> 'stage' = s.key),
      'value_sar', (select coalesce(pg_catalog.sum((c ->> 'value_sar')::numeric), 0)
                    from pg_catalog.jsonb_array_elements(cards) c where c ->> 'stage' = s.key),
      'cards', (select coalesce(pg_catalog.jsonb_agg(c), '[]'::jsonb)
                from pg_catalog.jsonb_array_elements(cards) c where c ->> 'stage' = s.key)) order by s.sort, s.key)
    from pipeline.stage s where s.kind = v_kind and s.deleted_at is null and s.active), '[]'::jsonb);
end
$$;

create or replace function pipeline.partner_cards(p_partner uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if not authz.can_see_as(me, 'partner.partner', p_partner) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(x.r || pg_catalog.jsonb_build_object('entity', x.entity)
                                order by x.r ->> 'meaning' in ('lost', 'cancelled', 'signed', 'onboarded', 'won'), x.r ->> 'number')
    from (select 'tender' as entity, pipeline.card_row('pipeline.tender', t.id, me) as r
          from pipeline.tender t
          where t.partner_id = p_partner and t.deleted_at is null and pipeline.row_level('pipeline.tender', t.id, me) >= 'view'
          union all
          select 'opportunity', pipeline.card_row('pipeline.opportunity', o.id, me)
          from pipeline.opportunity o
          where o.partner_id = p_partner and o.deleted_at is null
            and pipeline.row_level('pipeline.opportunity', o.id, me) >= 'view'
          union all
          select 'deal', pipeline.card_row('pipeline.deal', d.id, me)
          from pipeline.deal d
          where d.partner_id = p_partner and d.deleted_at is null and pipeline.row_level('pipeline.deal', d.id, me) >= 'view') x), '[]'::jsonb);
end
$$;

-- A notice names a deal as it names a tender.
create or replace function notify.entity_title(p_table text, p_id uuid, p_person uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  en text;
  ar text;
begin
  if p_table is null or p_id is null or not authz.can_see_as(p_person, p_table, p_id) then
    return pg_catalog.jsonb_build_object('title', null, 'title_ar', null);
  end if;
  case p_table
    when 'work.task' then
      select t.number || ' · ' || t.title into en from work.task t where t.id = p_id and t.deleted_at is null;
    when 'work.project' then
      select p.number || ' · ' || p.name into en from work.project p where p.id = p_id and p.deleted_at is null;
    when 'pipeline.opportunity' then
      select o.number || ' · ' || o.title into en from pipeline.opportunity o where o.id = p_id and o.deleted_at is null;
    when 'pipeline.tender' then
      select t.number || ' · ' || t.title into en from pipeline.tender t where t.id = p_id and t.deleted_at is null;
    when 'pipeline.deal' then
      select d.number || ' · ' || d.title into en from pipeline.deal d where d.id = p_id and d.deleted_at is null;
    when 'partner.partner' then
      select p.trade_name_en, coalesce(p.trade_name_ar, p.trade_name_en) into en, ar
      from partner.partner p where p.id = p_id and p.deleted_at is null;
    when 'core.reminder' then
      -- the note it reminds of by its title, else that note's first line, else the reminder's own first line
      select coalesce(n.title, notify.first_line(n.body), notify.first_line(r.text)) into en
      from core.reminder r left join my.note n on n.id = r.note_id and n.deleted_at is null
      where r.id = p_id and r.deleted_at is null;
    when 'my.note' then
      select coalesce(n.title, notify.first_line(n.body)) into en from my.note n where n.id = p_id and n.deleted_at is null;
    when 'core.person' then
      select coalesce(pr.display_name_en, x.nickname_en, x.full_name_en),
             coalesce(pr.display_name_ar, x.nickname_ar, x.full_name_ar, pr.display_name_en, x.nickname_en, x.full_name_en)
        into en, ar
      from core.person x left join core.person_profile pr on pr.person_id = x.id
      where x.id = p_id;
    else
      null;
  end case;
  return pg_catalog.jsonb_build_object('title', en, 'title_ar', coalesce(ar, en));
end
$$;

-- What a board's screen shows: the boards one may open, this board's stages, card fields and funnel, and the cards the
-- reader sees. The funnel and the filters are worked out from these cards, so they always agree with the board.
create function pipeline.screen(p_board text default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('pipeline', 'view');
  b pipeline.board;
  tbl text;
  cards jsonb;
begin
  select * into b from pipeline.board x
  where x.deleted_at is null and (p_board is null or x.key = p_board) order by x.sort, x.key limit 1;
  if b.id is null then
    raise exception using errcode = 'P0002', message = 'pipeline.unknown_board', detail = coalesce(p_board, '');
  end if;
  tbl := pipeline.table_of(pipeline.entity_of(b.base));
  execute pg_catalog.format($q$
    select coalesce(pg_catalog.jsonb_agg(pipeline.card_row(%1$L, c.id, $1) order by c.number), '[]'::jsonb)
    from %2$s c where c.deleted_at is null %3$s and pipeline.row_level(%1$L, c.id, $1) >= 'view'$q$, tbl, tbl::regclass,
      case when b.base = 'deal' then 'and c.board_id = $2' else '' end) into cards using me, b.id;
  return pg_catalog.jsonb_build_object(
    'boards', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', x.key, 'base', x.base, 'name_en', x.name_en,
                 'name_ar', x.name_ar) order by x.sort, x.key) from pipeline.board x where x.deleted_at is null),
    'board', pipeline.board_shape(b.id),
    'cards', cards,
    'sources', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', x.key, 'name_en', x.name_en,
                  'name_ar', x.name_ar) order by x.sort, x.key), '[]'::jsonb) from pipeline.source x where x.active and x.deleted_at is null),
    'lost_reasons', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', x.key, 'name_en', x.name_en,
                  'name_ar', x.name_ar) order by x.sort, x.key), '[]'::jsonb)
                from pipeline.lost_reason x where x.kind = b.key and x.active and x.deleted_at is null),
    'types', case when b.base = 'partnership' then (
                select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', x.key, 'side', x.side, 'name_en', x.name_en,
                  'name_ar', x.name_ar) order by x.side, x.sort, x.key), '[]'::jsonb)
                from partner.side_type x where x.active and x.deleted_at is null) else '[]'::jsonb end,
    'large_sar', core.setting_at('pipeline.large_deal_sar', null, core.riyadh_today()),
    'can', pg_catalog.jsonb_build_object('add', authz.level_of(me, 'pipeline') >= 'own',
      'edit_board', authz.level_of(me, 'settings.work') = 'full', 'assign', authz.can('pipeline.assign')));
end
$$;

-- How many live cards stand at a stage, whoever sees them.
create function pipeline.stage_cards(p_stage uuid) returns int
language sql stable security definer set search_path = ''
as $$
  select ((select pg_catalog.count(*) from pipeline.tender x where x.stage_id = p_stage and x.deleted_at is null)
        + (select pg_catalog.count(*) from pipeline.opportunity x where x.stage_id = p_stage and x.deleted_at is null)
        + (select pg_catalog.count(*) from pipeline.deal x where x.stage_id = p_stage and x.deleted_at is null))::int
$$;

-- A board as it is set up: its names, funnel, live stages in order (each with how many cards it holds) and card fields.
create function pipeline.board_shape(p_board uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('id', b.id, 'key', b.key, 'base', b.base, 'entity', pipeline.entity_of(b.base),
    'name_en', b.name_en, 'name_ar', b.name_ar, 'prefix', b.prefix, 'version', b.version,
    'funnel_count', b.funnel_count, 'funnel_value', b.funnel_value, 'funnel_conversion', b.funnel_conversion,
    'value_field', b.value_field,
    'won_stage_id', coalesce((select w.id from pipeline.stage w where w.id = b.won_stage_id and w.active and w.deleted_at is null),
      (select w.id from pipeline.stage w where w.kind = b.key and w.active and w.deleted_at is null
         and w.meaning = case b.base when 'deal' then 'won' else 'signed' end)),
    'stages', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'key', s.key, 'name_en', s.name_en,
        'name_ar', s.name_ar, 'meaning', s.meaning, 'shown', s.shown, 'optional', s.optional, 'version', s.version,
        'cards', pipeline.stage_cards(s.id)) order by s.sort, s.key), '[]'::jsonb)
      from pipeline.stage s where s.kind = b.key and s.active and s.deleted_at is null),
    'fields', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', f.id, 'key', f.key, 'name_en', f.name_en,
        'name_ar', f.name_ar, 'kind', f.kind, 'built_in', f.built_in, 'options', f.options, 'shown', f.shown,
        'version', f.version) order by f.sort, f.key), '[]'::jsonb)
      from pipeline.field f where f.board_id = b.id and f.deleted_at is null))
  from pipeline.board b where b.id = p_board
$$;

-- ================================================================ a board, by clicks
-- A key made from a name: lower-case Latin letters and digits, or 'item' when it has none; numbered when taken.
create function pipeline.fresh_key(p_name text, p_taken text[]) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  base text := pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.lower(coalesce(p_name, '')), '[^a-z0-9]+', '_', 'g'), '_'), 40);
  r text;
  i int := 1;
begin
  if base !~ '^[a-z]' then
    base := 'item' || case when base = '' then '' else '_' || base end;
  end if;
  r := base;
  while r = any (p_taken) loop
    i := i + 1;
    r := base || '_' || i::text;
  end loop;
  return r;
end
$$;

-- Saves a board as the Edit board form holds it: the names, the funnel, the stages in their order and the card fields in
-- theirs. A stage or field left out is removed; one without an id is new. One request, one Undo.
create function pipeline.board_save(p_board text, p_values jsonb, p_version int default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.work', 'full');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  b pipeline.board;
  s pipeline.stage;
  f pipeline.field;
  x jsonb;
  k text;
  i int := 0;
  kept uuid[] := '{}';
  refs jsonb := '{}'::jsonb;
  fresh boolean := p_board is null;
  newid uuid;
  n int;
  req uuid;
  what text;
begin
  if pg_catalog.jsonb_typeof(v) <> 'object' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  for k in select pg_catalog.jsonb_object_keys(v) loop
    if k not in ('name_en', 'name_ar', 'prefix', 'funnel_count', 'funnel_value', 'funnel_conversion', 'value_field',
                 'won_stage', 'stages', 'fields') then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = k;
    end if;
  end loop;
  k := core.banned_word(v::text);
  if k is not null then
    raise exception using errcode = 'P0001', message = 'list.banned_word', detail = k;
  end if;
  if fresh then                                            -- a new board starts as Corporate deals is set up
    if not (v ? 'stages') then
      v := v || pg_catalog.jsonb_build_object('stages', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('name_en', y.name_en,
        'name_ar', y.name_ar, 'meaning', y.meaning, 'shown', y.shown) order by y.sort, y.key)
        from pipeline.stage y where y.kind = 'corporate' and y.active and y.deleted_at is null));
    end if;
    if not (v ? 'fields') then
      v := v || pg_catalog.jsonb_build_object('fields', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', y.key, 'name_en', y.name_en,
        'name_ar', y.name_ar, 'kind', y.kind, 'built_in', y.built_in, 'options', y.options, 'shown', y.shown) order by y.sort, y.key)
        from pipeline.field y join pipeline.board z on z.id = y.board_id where z.key = 'corporate' and y.deleted_at is null));
    end if;
  end if;
  if not fresh then
    select * into b from pipeline.board where key = p_board and deleted_at is null for update;
    if b.id is null then
      raise exception using errcode = 'P0002', message = 'pipeline.unknown_board', detail = p_board;
    end if;
    perform core.check_version('pipeline.board', b.id, p_version,
      array['name_en', 'name_ar', 'prefix', 'funnel_count', 'funnel_value', 'funnel_conversion', 'value_field', 'won_stage_id']);
  end if;
  req := audit.begin('ui', case when fresh then 'pipeline.board_added' else 'pipeline.board_changed' end,
                     pg_catalog.jsonb_build_object('name', coalesce(v ->> 'name_en', b.name_en)));
  begin
    if fresh then
      insert into pipeline.board (key, base, name_en, name_ar, prefix, sort)
      values (pipeline.fresh_key(v ->> 'name_en', array(select y.key from pipeline.board y)), 'deal', pg_catalog.btrim(v ->> 'name_en'),
              pg_catalog.btrim(v ->> 'name_ar'), coalesce(pg_catalog.upper(pg_catalog.btrim(v ->> 'prefix')), 'CRD'),
              (select coalesce(pg_catalog.max(y.sort), 0) + 10 from pipeline.board y))
      returning * into b;
      insert into pipeline.lost_reason (kind, key, name_en, name_ar, sort)
      select b.key, r.key, r.name_en, r.name_ar, r.sort from pipeline.lost_reason r
      where r.kind = 'corporate' and r.active and r.deleted_at is null;
    end if;

    if v ? 'stages' then
      for x in select * from pg_catalog.jsonb_array_elements(v -> 'stages') loop
        i := i + 1;
        if nullif(x ->> 'id', '') is not null and not fresh then
          select * into s from pipeline.stage y where y.id = (x ->> 'id')::uuid and y.kind = b.key and y.active and y.deleted_at is null;
          if s.id is null then
            raise exception using errcode = 'P0002', message = 'pipeline.unknown_stage', detail = x ->> 'name_en';
          end if;
          if (s.name_en, s.name_ar, s.shown) is distinct from
             (pg_catalog.btrim(x ->> 'name_en'), pg_catalog.btrim(x ->> 'name_ar'), (x ->> 'shown')::boolean) then
            perform core.check_version('pipeline.stage', s.id, (x ->> 'version')::int, array['name_en', 'name_ar', 'shown', 'deleted_at']);
          end if;
          update pipeline.stage y set name_en = pg_catalog.btrim(x ->> 'name_en'), name_ar = pg_catalog.btrim(x ->> 'name_ar'),
            shown = (x ->> 'shown')::boolean, sort = i * 10
          where y.id = s.id and (y.name_en, y.name_ar, y.shown, y.sort) is distinct from
            (pg_catalog.btrim(x ->> 'name_en'), pg_catalog.btrim(x ->> 'name_ar'), (x ->> 'shown')::boolean, i * 10);
          newid := s.id;
        else
          insert into pipeline.stage (kind, key, name_en, name_ar, meaning, shown, sort)
          values (b.key, pipeline.fresh_key(x ->> 'name_en', array(select y.key from pipeline.stage y where y.kind = b.key)),
                  pg_catalog.btrim(x ->> 'name_en'), pg_catalog.btrim(x ->> 'name_ar'),
                  case when fresh and x ->> 'meaning' in ('won', 'lost') then x ->> 'meaning' else 'open' end,
                  coalesce((x ->> 'shown')::boolean, true), i * 10)
          returning id into newid;
        end if;
        kept := kept || newid;
        refs := refs || pg_catalog.jsonb_build_object(coalesce(x ->> 'ref', x ->> 'id', newid::text), newid);
      end loop;
      for s in select * from pipeline.stage y where y.kind = b.key and y.active and y.deleted_at is null and not (y.id = any (kept)) loop
        if s.meaning <> 'open' then
          raise exception using errcode = 'P0001', message = 'pipeline.stage_locked', detail = s.name_en;
        end if;
        n := pipeline.stage_cards(s.id);
        if n > 0 then
          raise exception using errcode = 'P0001', message = 'pipeline.stage_has_cards', detail = s.name_en;
        end if;
        update pipeline.stage set deleted_at = core.clock(), deleted_by = me where id = s.id;
      end loop;
      if b.base <> 'tender' and not exists (select 1 from pipeline.stage y where y.kind = b.key and y.meaning = 'open' and y.active
                                             and y.deleted_at is null) then
        raise exception using errcode = 'P0001', message = 'pipeline.stage_last';
      end if;
      if fresh and (select pg_catalog.count(*) from pipeline.stage y where y.kind = b.key and y.meaning in ('won', 'lost')) <> 2 then
        raise exception using errcode = 'P0001', message = 'pipeline.stage_last';
      end if;
    end if;

    if v ? 'fields' then
      i := 0;
      kept := '{}';
      for x in select * from pg_catalog.jsonb_array_elements(v -> 'fields') loop
        i := i + 1;
        if nullif(x ->> 'id', '') is not null and not fresh then
          select * into f from pipeline.field y where y.id = (x ->> 'id')::uuid and y.board_id = b.id and y.deleted_at is null;
          if f.id is null then
            raise exception using errcode = 'P0002', message = 'common.not_found', detail = x ->> 'name_en';
          end if;
          if (f.name_en, f.name_ar, f.shown, f.options) is distinct from
             (pg_catalog.btrim(x ->> 'name_en'), pg_catalog.btrim(x ->> 'name_ar'), (x ->> 'shown')::boolean, coalesce(x -> 'options', f.options)) then
            perform core.check_version('pipeline.field', f.id, (x ->> 'version')::int, array['name_en', 'name_ar', 'shown', 'options', 'deleted_at']);
          end if;
          update pipeline.field y set name_en = pg_catalog.btrim(x ->> 'name_en'), name_ar = pg_catalog.btrim(x ->> 'name_ar'),
            shown = (x ->> 'shown')::boolean, sort = i * 10,
            options = case when y.kind = 'list' and not y.built_in then pipeline.clean_options(x -> 'options') else y.options end
          where y.id = f.id and ((y.name_en, y.name_ar, y.shown, y.sort) is distinct from
            (pg_catalog.btrim(x ->> 'name_en'), pg_catalog.btrim(x ->> 'name_ar'), (x ->> 'shown')::boolean, i * 10)
            or (y.kind = 'list' and not y.built_in and y.options is distinct from pipeline.clean_options(x -> 'options')));
          newid := f.id;
          k := f.key;
        else
          k := case when fresh and coalesce((x ->> 'built_in')::boolean, false) and x ->> 'key' in ('partner', 'owner', 'value', 'due', 'next_step', 'source')
                    then x ->> 'key'
                    else pipeline.fresh_key(x ->> 'name_en', array(select y.key from pipeline.field y where y.board_id = b.id)
                                            || array['partner', 'owner', 'value', 'due', 'next_step', 'source', 'stage', 'fields']) end;
          insert into pipeline.field (board_id, key, name_en, name_ar, kind, built_in, options, shown, sort)
          values (b.id, k, pg_catalog.btrim(x ->> 'name_en'), pg_catalog.btrim(x ->> 'name_ar'),
                  case k when 'partner' then 'link' when 'owner' then 'person' when 'value' then 'number' when 'due' then 'date'
                         when 'next_step' then 'text' when 'source' then 'list' else x ->> 'kind' end,
                  k in ('partner', 'owner', 'value', 'due', 'next_step', 'source'),
                  case when k <> 'source' and x ->> 'kind' = 'list' then pipeline.clean_options(x -> 'options') else '[]'::jsonb end,
                  coalesce((x ->> 'shown')::boolean, true), i * 10)
          returning id into newid;
        end if;
        kept := kept || newid;
        refs := refs || pg_catalog.jsonb_build_object(coalesce(x ->> 'ref', k), k);
      end loop;
      for f in select * from pipeline.field y where y.board_id = b.id and y.deleted_at is null and not (y.id = any (kept)) loop
        if f.built_in then
          raise exception using errcode = 'P0001', message = 'pipeline.field_locked', detail = f.name_en;
        end if;
        update pipeline.field set deleted_at = core.clock(), deleted_by = me where id = f.id;
      end loop;
      if fresh and (select pg_catalog.count(*) from pipeline.field y where y.board_id = b.id and y.built_in) <> 6 then
        raise exception using errcode = 'P0001', message = 'pipeline.field_locked', detail = '';
      end if;
    end if;

    k := coalesce(refs ->> (v ->> 'value_field'), v ->> 'value_field', b.value_field);
    if not exists (select 1 from pipeline.field y where y.board_id = b.id and y.key = k and y.kind = 'number' and y.deleted_at is null) then
      if v ? 'value_field' then
        raise exception using errcode = 'P0001', message = 'pipeline.value_field_invalid';
      end if;
      k := 'value';                                        -- the field the value came from was removed
    end if;
    newid := case when v ? 'won_stage' then coalesce(refs ->> (v ->> 'won_stage'), v ->> 'won_stage')::uuid else b.won_stage_id end;
    if newid is not null and not exists (select 1 from pipeline.stage y where y.id = newid and y.kind = b.key and y.active and y.deleted_at is null
                                         and y.meaning not in ('lost', 'cancelled')) then
      if v ? 'won_stage' then
        raise exception using errcode = 'P0001', message = 'pipeline.won_stage_invalid';
      end if;
      newid := null;
    end if;
    update pipeline.board y set
      name_en = pg_catalog.btrim(coalesce(v ->> 'name_en', y.name_en)), name_ar = pg_catalog.btrim(coalesce(v ->> 'name_ar', y.name_ar)),
      prefix = case when y.base = 'deal' then pg_catalog.upper(pg_catalog.btrim(coalesce(v ->> 'prefix', y.prefix))) else y.prefix end,
      funnel_count = coalesce((v ->> 'funnel_count')::boolean, y.funnel_count),
      funnel_value = coalesce((v ->> 'funnel_value')::boolean, y.funnel_value),
      funnel_conversion = coalesce((v ->> 'funnel_conversion')::boolean, y.funnel_conversion),
      value_field = k, won_stage_id = newid
    where y.id = b.id;
  exception
    when check_violation then
      get stacked diagnostics what = constraint_name;
      raise exception using errcode = 'P0001', message = case when what = 'board_prefix_check' then 'pipeline.prefix_invalid'
        when what in ('field_list_has_options') then 'pipeline.options_required' else 'pipeline.name_required' end;
    when not_null_violation then
      raise exception using errcode = 'P0001', message = 'pipeline.name_required';
    when invalid_text_representation then
      raise exception using errcode = 'P0001', message = 'common.invalid', detail = sqlerrm;
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', b.id, 'key', b.key, 'request_id', req,
    'version', (select y.version from pipeline.board y where y.id = b.id));
end
$$;

-- A list field's options: each {key, en, ar}, blank ones left out, a key given to a new one.
create function pipeline.clean_options(p_options jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  o jsonb;
  r jsonb := '[]'::jsonb;
  taken text[] := array(select y ->> 'key' from pg_catalog.jsonb_array_elements(coalesce(p_options, '[]'::jsonb)) y where y ->> 'key' is not null);
  k text;
  en text;
  ar text;
begin
  for o in select * from pg_catalog.jsonb_array_elements(coalesce(p_options, '[]'::jsonb)) loop
    en := nullif(pg_catalog.btrim(o ->> 'en'), '');
    ar := nullif(pg_catalog.btrim(o ->> 'ar'), '');
    if coalesce(en, ar) is not null then
      k := o ->> 'key';
      if k is null then
        k := pipeline.fresh_key(coalesce(en, ar), taken);
        taken := taken || k;
      end if;
      r := r || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', k, 'en', pg_catalog.left(coalesce(en, ar), 60),
                                                                            'ar', pg_catalog.left(coalesce(ar, en), 60)));
    end if;
  end loop;
  return r;
end
$$;

-- Takes a board away: one an admin added (or Corporate deals) with no cards left. Undo brings it back.
create function pipeline.board_remove(p_board text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.work', 'full');
  b pipeline.board;
  req uuid;
begin
  select * into b from pipeline.board where key = p_board and deleted_at is null;
  if b.id is null then
    raise exception using errcode = 'P0002', message = 'pipeline.unknown_board', detail = p_board;
  end if;
  if b.base <> 'deal' then
    raise exception using errcode = 'P0001', message = 'pipeline.board_locked';
  end if;
  if exists (select 1 from pipeline.deal d where d.board_id = b.id and d.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'pipeline.board_has_cards';
  end if;
  req := audit.begin('ui', 'pipeline.board_removed', pg_catalog.jsonb_build_object('name', b.name_en));
  update pipeline.board set deleted_at = core.clock(), deleted_by = me where id = b.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- ================================================================ a task from a card (V704)
-- An ordinary task (work.task_create), of the card's organisation where its maker sees it, tied to the card in the same
-- request.
create function pipeline.task_add(p_entity text, p_id uuid, p_values jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  tbl text := pipeline.table_of(p_entity);
  v jsonb := coalesce(p_values, '{}'::jsonb);
  pid uuid;
  r jsonb;
  req uuid;
begin
  if tbl is null then
    raise exception using errcode = 'P0001', message = 'pipeline.unknown_board', detail = p_entity;
  end if;
  perform pipeline.card_editable(tbl, p_id);
  pid := (pipeline.card_row(tbl, p_id, me) ->> 'partner_id')::uuid;
  if authz.can_see_as(me, 'partner.partner', pid) then
    v := v || pg_catalog.jsonb_build_object('partner_id', pid);
  end if;
  req := audit.begin('ui', 'task.created', null);
  r := work.task_create(v);
  insert into pipeline.card_task (entity_table, entity_id, task_id) values (tbl, p_id, (r ->> 'id')::uuid);
  perform audit.end();
  return r || pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- ================================================================ the doors (V124)
revoke all on function pipeline.board_fixed(), pipeline.table_of(text), pipeline.entity_of(text), pipeline.board_of(text, uuid),
  pipeline.deal_owners(uuid), pipeline.card_task_owners(uuid), pipeline.deal_file_tokens(uuid, text),
  pipeline.clean_values(uuid, jsonb), pipeline.deal_save(text, uuid, jsonb, int), pipeline.card_save(text, uuid, jsonb, int),
  pipeline.card_tasks(text, uuid, uuid), pipeline.screen(text), pipeline.board_shape(uuid), pipeline.stage_cards(uuid),
  pipeline.fresh_key(text, text[]), pipeline.board_save(text, jsonb, int), pipeline.clean_options(jsonb),
  pipeline.board_remove(text), pipeline.task_add(text, uuid, jsonb) from public;
grant execute on function pipeline.card_save(text, uuid, jsonb, int), pipeline.screen(text),
  pipeline.board_save(text, jsonb, int), pipeline.board_remove(text), pipeline.task_add(text, uuid, jsonb) to authenticated;

create function api.pipeline_screen(p_board text default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select pipeline.screen(p_board) $$;
create function api.pipeline_card_save(p_board text, p_id uuid, p_values jsonb, p_version int default null) returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select pipeline.card_save(p_board, p_id, p_values, p_version) $$;
create function api.pipeline_board_save(p_board text, p_values jsonb, p_version int default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select pipeline.board_save(p_board, p_values, p_version) $$;
create function api.pipeline_board_remove(p_board text) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select pipeline.board_remove(p_board) $$;
create function api.pipeline_task_add(p_entity text, p_id uuid, p_values jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select pipeline.task_add(p_entity, p_id, p_values) $$;
grant execute on function api.pipeline_screen(text), api.pipeline_card_save(text, uuid, jsonb, int),
  api.pipeline_board_save(text, jsonb, int), api.pipeline_board_remove(text), api.pipeline_task_add(text, uuid, jsonb)
  to authenticated;
