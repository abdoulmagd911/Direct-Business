-- Landing 62d — the appraisal's set-up, by clicks (V669; the owner's orders of 22 Dec 2026: "nothing is hard-coded. Every
-- number, weight, band, list, label, period and control must be editable, addable, removable and hideable by clicks …
-- by an admin, with no code change"; "the set-up screens must read back and edit grade bands, points tables, templates
-- and cycles, including removing and moving a template item"). Forward-only (V103); no row is written by this file.
--
--   starting values   three settings an admin changes on screen (registered by the appraisal module): the pass mark a
--                     new cycle takes (70), the cap a new item takes (120 %, V42), the sections a new template starts
--                     with (70 / 25 / 5, V3), and the grade bands in force until an admin saves their own;
--   templates         add (blank, or with the starting sections), copy, rename, remove; an item, group or section is
--                     added, edited, moved up and down, moved under another parent, hidden, shown and removed;
--   points tables     removed when nothing uses them;
--   cycles            a new cycle takes the starting pass mark and leaves out hidden items; its name, dates, pass mark
--                     and open / closed are edited; before anyone is started it can be refreshed from its template or
--                     removed; after, an item's words, weight, target and cap can still be corrected until an
--                     appraisal of the cycle is locked;
--   setup             one read of all of it for the set-up screen.
-- Real templates, weights and figures are entered on the live site by a person, never here (rule 7).

alter table appraisal.template_node add column hidden boolean not null default false;
comment on column appraisal.template_node.hidden is
  'A hidden node is kept in the template but left out, with everything under it, when a cycle is opened or refreshed.';

-- ================================================================ the starting values, read in one place
create function appraisal.conf(p_key text) returns jsonb
language sql stable security definer set search_path = ''
as $$ select core.setting_at('appraisal.' || p_key, null, core.riyadh_today()) $$;

-- The grade bands in force: the ones an admin saved, or — until one does — the starting bands (a setting).
create function appraisal.bands() returns table (label text, from_pct numeric, to_pct numeric)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if exists (select 1 from appraisal.grade_band g where g.deleted_at is null) then
    return query select g.label, g.from_pct::numeric, g.to_pct::numeric from appraisal.grade_band g
                 where g.deleted_at is null order by g.from_pct;
  else
    return query select x.label, x.from_pct, x.to_pct
                 from pg_catalog.jsonb_to_recordset(appraisal.conf('grade_bands_start')) as x(label text, from_pct numeric, to_pct numeric)
                 order by x.from_pct;
  end if;
end
$$;

create or replace function appraisal.grade_of(p_pct numeric) returns text
language sql stable security definer set search_path = ''
as $$
  select b.label from appraisal.bands() b where b.from_pct <= p_pct order by b.from_pct desc limit 1
$$;

-- One appraisal's read, as Landing 62c left it, with the bands in force read from the same place the grade is.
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
              from appraisal.bands() b),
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

-- ================================================================ templates
-- Where a node may sit: a section at the top, a group under a section, an item under a section or a group.
create function appraisal.place_ok(p_kind text, p_parent_kind text) returns boolean
language sql immutable set search_path = ''
as $$
  select case p_kind when 'section' then p_parent_kind is null
                     when 'group' then p_parent_kind = 'section'
                     else p_parent_kind in ('section', 'group') end
$$;

-- A new template: blank, or with the starting sections (a setting) so the weights begin where the owner set them.
create function appraisal.template_add(p_name text, p_with_sections boolean default true) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  tid uuid;
  req uuid;
  s jsonb;
  i int := 0;
begin
  req := audit.begin('ui', 'appraisal.template_added', pg_catalog.jsonb_build_object('name', p_name));
  begin
    insert into appraisal.template (name) values (p_name) returning id into tid;
    if coalesce(p_with_sections, true) then
      for s in select * from pg_catalog.jsonb_array_elements(appraisal.conf('section_weights')) loop
        i := i + 1;
        insert into appraisal.template_node (template_id, kind, code, title_en, title_ar, weight, sort)
        values (tid, 'section', s ->> 'code', s ->> 'title_en', s ->> 'title_ar', (s ->> 'weight')::numeric, i * 10);
      end loop;
    end if;
  exception
    when check_violation or not_null_violation then
      raise exception using errcode = 'P0001', message = 'appraisal.template_invalid';
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', tid, 'request_id', req);
end
$$;

-- A copy of a template under a new name: every node that is not removed, hidden ones included, so last year's template
-- becomes this year's draft.
create function appraisal.template_copy(p_id uuid, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  tid uuid;
  req uuid;
  n record;
  newid uuid;
  map jsonb := '{}'::jsonb;
begin
  if not exists (select 1 from appraisal.template t where t.id = p_id and t.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  req := audit.begin('ui', 'appraisal.template_copied', pg_catalog.jsonb_build_object('name', p_name));
  begin
    insert into appraisal.template (name, notes) select p_name, t.notes from appraisal.template t where t.id = p_id
    returning id into tid;
  exception
    when check_violation or not_null_violation then
      raise exception using errcode = 'P0001', message = 'appraisal.template_invalid';
  end;
  for n in
    with recursive d as (
      select t.*, 0 as depth from appraisal.template_node t where t.template_id = p_id and t.parent_id is null and t.deleted_at is null
      union all
      select c.*, d.depth + 1 from appraisal.template_node c join d on d.id = c.parent_id where c.deleted_at is null)
    select * from d order by depth, sort, code
  loop
    insert into appraisal.template_node (template_id, parent_id, kind, code, title_en, title_ar, weight, sort, definition,
                                         unit, target, direction, source, scoring, points_table_id, rating_max, cap_pct, hidden)
    values (tid, (map ->> n.parent_id::text)::uuid, n.kind, n.code, n.title_en, n.title_ar, n.weight, n.sort, n.definition,
            n.unit, n.target, n.direction, n.source, n.scoring, n.points_table_id, n.rating_max, n.cap_pct, n.hidden)
    returning id into newid;
    map := map || pg_catalog.jsonb_build_object(n.id::text, newid::text);
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', tid, 'request_id', req);
end
$$;

-- A template is removed from the list. The cycles opened from it keep their own copy and are not touched.
create function appraisal.template_remove(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  req uuid;
begin
  if not exists (select 1 from appraisal.template t where t.id = p_id and t.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  req := audit.begin('ui', 'appraisal.template_removed', '{}'::jsonb);
  update appraisal.template t set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'removed' where t.id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- Add or change a node. As Landing 62b, and: a new item takes the starting cap (a setting) when none is given; a change
-- may also carry the unit, `hidden`, and `parent` (the code of the node to move it under, or empty for the top); a node
-- sits only where its kind may (place_ok) and never under itself.
create or replace function appraisal.template_node_save(p_template uuid, p_id uuid, p_values jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  cur appraisal.template_node;
  nid uuid;
  par appraisal.template_node;
  pt uuid;
  req uuid;
  knd text;
begin
  if not exists (select 1 from appraisal.template t where t.id = p_template and t.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if p_id is not null then
    select * into cur from appraisal.template_node n where n.id = p_id and n.template_id = p_template and n.deleted_at is null;
    if cur.id is null then
      raise exception using errcode = 'P0002', message = 'common.not_found';
    end if;
  end if;
  knd := coalesce(cur.kind, v ->> 'kind');
  if nullif(v ->> 'parent', '') is not null then
    select * into par from appraisal.template_node n
    where n.template_id = p_template and n.code = v ->> 'parent' and n.deleted_at is null;
    if par.id is null then
      raise exception using errcode = 'P0001', message = 'appraisal.node_invalid', detail = 'parent';
    end if;
  elsif p_id is not null and not v ? 'parent' and cur.parent_id is not null then
    select * into par from appraisal.template_node n where n.id = cur.parent_id;
  end if;
  if not coalesce(appraisal.place_ok(knd, par.kind), false) then
    raise exception using errcode = 'P0001', message = 'appraisal.node_place', detail = knd;
  end if;
  if p_id is not null and par.id is not null and par.id = p_id then
    raise exception using errcode = 'P0001', message = 'appraisal.node_place', detail = knd;
  end if;
  if nullif(v ->> 'points_table', '') is not null then
    select t.id into pt from appraisal.points_table t where t.key = v ->> 'points_table' and t.deleted_at is null;
    if pt is null then
      raise exception using errcode = 'P0001', message = 'appraisal.node_invalid', detail = 'points_table';
    end if;
  end if;
  req := audit.begin('ui', case when p_id is null then 'appraisal.node_added' else 'appraisal.node_changed' end,
                     pg_catalog.jsonb_build_object('code', coalesce(cur.code, v ->> 'code')));
  begin
    if p_id is null then
      insert into appraisal.template_node (template_id, parent_id, kind, code, title_en, title_ar, weight, sort, definition,
                                           unit, target, direction, source, scoring, points_table_id, rating_max, cap_pct, hidden)
      values (p_template, par.id, v ->> 'kind', v ->> 'code', v ->> 'title_en', v ->> 'title_ar',
              coalesce((v ->> 'weight')::numeric, 0),
              coalesce((v ->> 'sort')::int,
                       (select coalesce(pg_catalog.max(s.sort), 0) + 10 from appraisal.template_node s
                        where s.template_id = p_template and s.parent_id is not distinct from par.id and s.deleted_at is null)),
              nullif(v ->> 'definition', ''), nullif(v ->> 'unit', ''), (v ->> 'target')::numeric,
              coalesce(v ->> 'direction', 'higher'), coalesce(v ->> 'source', 'manual'), coalesce(v ->> 'scoring', 'ratio'), pt,
              (v ->> 'rating_max')::numeric,
              coalesce((v ->> 'cap_pct')::numeric, (appraisal.conf('item_cap_pct') #>> '{}')::numeric),
              coalesce((v ->> 'hidden')::boolean, false))
      returning id into nid;
    else
      update appraisal.template_node n set
        parent_id = case when v ? 'parent' then par.id else n.parent_id end,
        title_en = coalesce(v ->> 'title_en', n.title_en), title_ar = coalesce(v ->> 'title_ar', n.title_ar),
        weight = coalesce((v ->> 'weight')::numeric, n.weight), sort = coalesce((v ->> 'sort')::int, n.sort),
        definition = case when v ? 'definition' then nullif(v ->> 'definition', '') else n.definition end,
        unit = case when v ? 'unit' then nullif(v ->> 'unit', '') else n.unit end,
        target = case when v ? 'target' then (v ->> 'target')::numeric else n.target end,
        direction = coalesce(v ->> 'direction', n.direction), source = coalesce(v ->> 'source', n.source),
        scoring = coalesce(v ->> 'scoring', n.scoring), points_table_id = case when v ? 'points_table' then pt else n.points_table_id end,
        rating_max = case when v ? 'rating_max' then (v ->> 'rating_max')::numeric else n.rating_max end,
        cap_pct = coalesce((v ->> 'cap_pct')::numeric, n.cap_pct),
        hidden = coalesce((v ->> 'hidden')::boolean, n.hidden)
      where n.id = p_id returning n.id into nid;
    end if;
  exception
    when unique_violation then
      raise exception using errcode = '23505', message = 'appraisal.node_code_taken', detail = v ->> 'code';
    when check_violation or not_null_violation or invalid_text_representation then
      raise exception using errcode = 'P0001', message = 'appraisal.node_invalid';
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', nid, 'request_id', req);
end
$$;

-- Move a node one place up or down among its siblings. The siblings are renumbered in tens, so a later add lands last.
create function appraisal.template_node_move(p_template uuid, p_id uuid, p_direction text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  cur appraisal.template_node;
  ids uuid[];
  at int;
  swap int;
  req uuid;
begin
  select * into cur from appraisal.template_node n where n.id = p_id and n.template_id = p_template and n.deleted_at is null;
  if cur.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if p_direction is null or p_direction not in ('up', 'down') then
    raise exception using errcode = 'P0001', message = 'appraisal.node_invalid', detail = 'direction';
  end if;
  select pg_catalog.array_agg(s.id order by s.sort, s.code) into ids from appraisal.template_node s
  where s.template_id = p_template and s.parent_id is not distinct from cur.parent_id and s.deleted_at is null;
  at := pg_catalog.array_position(ids, p_id);
  swap := at + case p_direction when 'up' then -1 else 1 end;
  if swap < 1 or swap > pg_catalog.array_length(ids, 1) then
    return pg_catalog.jsonb_build_object('moved', false, 'request_id', null);
  end if;
  ids[at] := ids[swap];
  ids[swap] := p_id;
  req := audit.begin('ui', 'appraisal.node_moved', pg_catalog.jsonb_build_object('code', cur.code, 'direction', p_direction));
  update appraisal.template_node n set sort = o.ord * 10
  from pg_catalog.unnest(ids) with ordinality as o(id, ord)
  where n.id = o.id and n.sort is distinct from o.ord * 10;
  perform audit.end();
  return pg_catalog.jsonb_build_object('moved', true, 'request_id', req);
end
$$;

-- Remove a node with everything under it. Cycles already opened keep their own copy.
create function appraisal.template_node_remove(p_template uuid, p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  cur appraisal.template_node;
  req uuid;
  n int;
begin
  select * into cur from appraisal.template_node x where x.id = p_id and x.template_id = p_template and x.deleted_at is null;
  if cur.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  req := audit.begin('ui', 'appraisal.node_removed', pg_catalog.jsonb_build_object('code', cur.code));
  with recursive d as (
    select p_id as id
    union all
    select c.id from appraisal.template_node c join d on d.id = c.parent_id where c.deleted_at is null)
  update appraisal.template_node x set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'removed'
  from d where x.id = d.id and x.deleted_at is null;
  get diagnostics n = row_count;
  perform audit.end();
  return pg_catalog.jsonb_build_object('removed', n, 'request_id', req);
end
$$;

-- ================================================================ points tables
-- A points table is removed when no template item and no item of an open cycle is scored by it.
create function appraisal.points_table_remove(p_key text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  t appraisal.points_table;
  req uuid;
begin
  select * into t from appraisal.points_table x where x.key = p_key and x.deleted_at is null;
  if t.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if exists (select 1 from appraisal.template_node n join appraisal.template tp on tp.id = n.template_id and tp.deleted_at is null
             where n.points_table_id = t.id and n.deleted_at is null)
     or exists (select 1 from appraisal.cycle_node n join appraisal.cycle c on c.id = n.cycle_id and c.deleted_at is null
                where n.points_table_id = t.id and n.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'appraisal.in_use';
  end if;
  req := audit.begin('ui', 'appraisal.points_table_removed', pg_catalog.jsonb_build_object('key', p_key));
  update appraisal.points_band b set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'removed'
  where b.table_id = t.id and b.deleted_at is null;
  update appraisal.points_table x set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'removed' where x.id = t.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- ================================================================ cycles
-- The template's nodes copied into a cycle, parents before children; a hidden node is left out with everything under it.
create function appraisal.cycle_copy(p_cycle uuid, p_template uuid) returns int
language plpgsql volatile security definer set search_path = ''
as $$
declare
  n record;
  newid uuid;
  map jsonb := '{}'::jsonb;
  made int := 0;
begin
  for n in
    with recursive d as (
      select t.*, 0 as depth from appraisal.template_node t
      where t.template_id = p_template and t.parent_id is null and t.deleted_at is null and not t.hidden
      union all
      select c.*, d.depth + 1 from appraisal.template_node c join d on d.id = c.parent_id
      where c.deleted_at is null and not c.hidden)
    select * from d order by depth, sort, code
  loop
    insert into appraisal.cycle_node (cycle_id, source_node_id, parent_id, kind, code, title_en, title_ar, weight, sort,
                                      definition, unit, target, direction, source, scoring, points_table_id, rating_max, cap_pct)
    values (p_cycle, n.id, (map ->> n.parent_id::text)::uuid, n.kind, n.code, n.title_en, n.title_ar, n.weight, n.sort,
            n.definition, n.unit, n.target, n.direction, n.source, n.scoring, n.points_table_id, n.rating_max, n.cap_pct)
    returning id into newid;
    map := map || pg_catalog.jsonb_build_object(n.id::text, newid::text);
    made := made + 1;
  end loop;
  return made;
end
$$;
revoke all on function appraisal.cycle_copy(uuid, uuid) from public;

-- Open a cycle. As Landing 62b, and: the cycle takes the starting pass mark (a setting), and hidden nodes stay out.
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
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', cid, 'nodes', made, 'request_id', req);
end
$$;

-- Change a cycle's name, dates, pass mark, or open / closed (a closed cycle takes no new appraisals; the ones in it
-- carry on).
create function appraisal.cycle_save(p_id uuid, p_values jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  req uuid;
begin
  if exists (select 1 from pg_catalog.jsonb_object_keys(v) k where k <> all (array['name', 'starts_on', 'ends_on', 'pass_mark', 'status'])) then
    raise exception using errcode = 'P0001', message = 'common.field_unknown';
  end if;
  if not exists (select 1 from appraisal.cycle c where c.id = p_id and c.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  req := audit.begin('ui', 'appraisal.cycle_changed', v);
  begin
    update appraisal.cycle c set
      name = coalesce(v ->> 'name', c.name), starts_on = coalesce((v ->> 'starts_on')::date, c.starts_on),
      ends_on = coalesce((v ->> 'ends_on')::date, c.ends_on), pass_mark = coalesce((v ->> 'pass_mark')::numeric, c.pass_mark),
      status = coalesce(v ->> 'status', c.status)
    where c.id = p_id;
  exception
    when unique_violation then
      raise exception using errcode = '23505', message = 'appraisal.cycle_name_taken', detail = v ->> 'name';
    when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      raise exception using errcode = 'P0001', message = 'appraisal.cycle_invalid';
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- Before anyone is started, a cycle takes its template again as it stands now. The corporate figures already entered
-- follow their items by code; one whose item is gone is removed with it.
create function appraisal.cycle_refresh(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  c appraisal.cycle;
  req uuid;
  made int;
begin
  select * into c from appraisal.cycle x where x.id = p_id and x.deleted_at is null;
  if c.id is null or not exists (select 1 from appraisal.template t where t.id = c.template_id and t.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if exists (select 1 from appraisal.appraisal a where a.cycle_id = p_id and a.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'appraisal.cycle_started';
  end if;
  req := audit.begin('ui', 'appraisal.cycle_refreshed', pg_catalog.jsonb_build_object('name', c.name));
  create temporary table appraisal_old_nodes on commit drop as
    select n.id, n.code from appraisal.cycle_node n where n.cycle_id = p_id and n.deleted_at is null;
  update appraisal.cycle_node n set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'refreshed'
  where n.cycle_id = p_id and n.deleted_at is null;
  made := appraisal.cycle_copy(p_id, c.template_id);
  update appraisal.corporate_actual ca set cycle_node_id = nn.id
  from pg_temp.appraisal_old_nodes o join appraisal.cycle_node nn
    on nn.cycle_id = p_id and nn.code = o.code and nn.deleted_at is null and nn.kind = 'item' and nn.source = 'corporate'
  where ca.cycle_node_id = o.id and ca.deleted_at is null;
  update appraisal.corporate_actual ca set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'refreshed'
  from pg_temp.appraisal_old_nodes o where ca.cycle_node_id = o.id and ca.deleted_at is null;
  drop table pg_temp.appraisal_old_nodes;
  perform audit.end();
  return pg_catalog.jsonb_build_object('nodes', made, 'request_id', req);
end
$$;

-- A cycle opened by mistake is removed while nobody has been started in it.
create function appraisal.cycle_remove(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  req uuid;
begin
  if not exists (select 1 from appraisal.cycle c where c.id = p_id and c.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if exists (select 1 from appraisal.appraisal a where a.cycle_id = p_id and a.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'appraisal.cycle_started';
  end if;
  req := audit.begin('ui', 'appraisal.cycle_removed', '{}'::jsonb);
  update appraisal.cycle c set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'removed' where c.id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- Correct an item of a cycle after people were started: its words, weight, unit, target, direction and cap — never its
-- kind, its place or how it is scored — and only until an appraisal of the cycle is locked, so a fixed result never moves.
create function appraisal.cycle_node_save(p_cycle uuid, p_id uuid, p_values jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  cn appraisal.cycle_node;
  req uuid;
begin
  if exists (select 1 from pg_catalog.jsonb_object_keys(v) k
             where k <> all (array['title_en', 'title_ar', 'weight', 'definition', 'unit', 'target', 'direction', 'cap_pct'])) then
    raise exception using errcode = 'P0001', message = 'common.field_unknown';
  end if;
  select * into cn from appraisal.cycle_node n
  where n.id = p_id and n.cycle_id = p_cycle and n.deleted_at is null
    and exists (select 1 from appraisal.cycle c where c.id = p_cycle and c.deleted_at is null);
  if cn.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if exists (select 1 from appraisal.appraisal a where a.cycle_id = p_cycle and a.deleted_at is null and a.step = 'locked') then
    raise exception using errcode = 'P0001', message = 'appraisal.cycle_has_locked';
  end if;
  req := audit.begin('ui', 'appraisal.cycle_node_changed', pg_catalog.jsonb_build_object('code', cn.code));
  begin
    -- the cycle's copy carries no checks of its own: the template's are applied here
    if (v ->> 'cap_pct')::numeric < 100 or (v ->> 'weight')::numeric < 0
       or pg_catalog.btrim(coalesce(v ->> 'title_en', 'x')) = '' or pg_catalog.btrim(coalesce(v ->> 'title_ar', 'x')) = ''
       or pg_catalog.length(v ->> 'unit') > 20 or (v ->> 'direction') not in ('higher', 'lower') then
      raise exception using errcode = 'P0001', message = 'appraisal.node_invalid';
    end if;
    update appraisal.cycle_node n set
      title_en = coalesce(v ->> 'title_en', n.title_en), title_ar = coalesce(v ->> 'title_ar', n.title_ar),
      weight = coalesce((v ->> 'weight')::numeric, n.weight),
      definition = case when v ? 'definition' then nullif(v ->> 'definition', '') else n.definition end,
      unit = case when v ? 'unit' then nullif(v ->> 'unit', '') else n.unit end,
      target = case when v ? 'target' and n.kind = 'item' then (v ->> 'target')::numeric else n.target end,
      direction = coalesce(v ->> 'direction', n.direction), cap_pct = coalesce((v ->> 'cap_pct')::numeric, n.cap_pct)
    where n.id = p_id;
  exception
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
      raise exception using errcode = 'P0001', message = 'appraisal.node_invalid';
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- ================================================================ the set-up screen's one read
create function appraisal.setup() returns jsonb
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
    'bands_saved', exists (select 1 from appraisal.grade_band g where g.deleted_at is null),
    'bands', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', b.label, 'from_pct', b.from_pct,
                'to_pct', b.to_pct) order by b.from_pct), '[]'::jsonb) from appraisal.bands() b),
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
                   where n.points_table_id = t.id and n.deleted_at is null)) order by t.key), '[]'::jsonb)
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
                    'rating_max', n.rating_max, 'cap_pct', n.cap_pct, 'hidden', n.hidden) order by n.sort, n.code), '[]'::jsonb)
                  from appraisal.template_node n where n.template_id = t.id and n.deleted_at is null))
        order by t.created_at desc, t.name), '[]'::jsonb)
      from appraisal.template t where t.deleted_at is null),
    'cycles', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', c.id, 'name', c.name, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'status', c.status,
        'pass_mark', c.pass_mark, 'template_id', c.template_id,
        'template_name', (select t.name from appraisal.template t where t.id = c.template_id and t.deleted_at is null),
        'appraisals', (select pg_catalog.count(*)::int from appraisal.appraisal a where a.cycle_id = c.id and a.deleted_at is null),
        'locked', (select pg_catalog.count(*)::int from appraisal.appraisal a
                   where a.cycle_id = c.id and a.deleted_at is null and a.step = 'locked'),
        'nodes', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'id', n.id, 'parent_id', n.parent_id, 'kind', n.kind, 'code', n.code, 'title_en', n.title_en,
                    'title_ar', n.title_ar, 'weight', n.weight, 'sort', n.sort, 'definition', n.definition, 'unit', n.unit,
                    'target', n.target, 'direction', n.direction, 'source', n.source, 'scoring', n.scoring,
                    'points_table', (select p.key from appraisal.points_table p where p.id = n.points_table_id),
                    'rating_max', n.rating_max, 'cap_pct', n.cap_pct, 'hidden', false,
                    'actual', (select ca.actual from appraisal.corporate_actual ca
                               where ca.cycle_node_id = n.id and ca.deleted_at is null)) order by n.sort, n.code), '[]'::jsonb)
                  from appraisal.cycle_node n where n.cycle_id = c.id and n.deleted_at is null))
        order by c.starts_on desc, c.name), '[]'::jsonb)
      from appraisal.cycle c where c.deleted_at is null));
end
$$;

-- ================================================================ the doors
create function api.appraisal_setup() returns jsonb
language sql stable security invoker set search_path = '' as $$ select appraisal.setup() $$;
create function api.appraisal_template_add(p_name text, p_with_sections boolean default true) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.template_add(p_name, p_with_sections) $$;
create function api.appraisal_template_copy(p_id uuid, p_name text) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.template_copy(p_id, p_name) $$;
create function api.appraisal_template_remove(p_id uuid) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.template_remove(p_id) $$;
create function api.appraisal_template_node_move(p_template uuid, p_id uuid, p_direction text) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.template_node_move(p_template, p_id, p_direction) $$;
create function api.appraisal_template_node_remove(p_template uuid, p_id uuid) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.template_node_remove(p_template, p_id) $$;
create function api.appraisal_points_table_remove(p_key text) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.points_table_remove(p_key) $$;
create function api.appraisal_cycle_save(p_id uuid, p_values jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.cycle_save(p_id, p_values) $$;
create function api.appraisal_cycle_refresh(p_id uuid) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.cycle_refresh(p_id) $$;
create function api.appraisal_cycle_remove(p_id uuid) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.cycle_remove(p_id) $$;
create function api.appraisal_cycle_node_save(p_cycle uuid, p_id uuid, p_values jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.cycle_node_save(p_cycle, p_id, p_values) $$;

revoke all on function appraisal.conf(text), appraisal.bands(), appraisal.place_ok(text, text) from public;
grant execute on function
  appraisal.setup(), appraisal.template_add(text, boolean), appraisal.template_copy(uuid, text),
  appraisal.template_remove(uuid), appraisal.template_node_move(uuid, uuid, text),
  appraisal.template_node_remove(uuid, uuid), appraisal.points_table_remove(text), appraisal.cycle_save(uuid, jsonb),
  appraisal.cycle_refresh(uuid), appraisal.cycle_remove(uuid), appraisal.cycle_node_save(uuid, uuid, jsonb)
  to authenticated;
grant execute on function
  api.appraisal_setup(), api.appraisal_template_add(text, boolean), api.appraisal_template_copy(uuid, text),
  api.appraisal_template_remove(uuid), api.appraisal_template_node_move(uuid, uuid, text),
  api.appraisal_template_node_remove(uuid, uuid), api.appraisal_points_table_remove(text),
  api.appraisal_cycle_save(uuid, jsonb), api.appraisal_cycle_refresh(uuid), api.appraisal_cycle_remove(uuid),
  api.appraisal_cycle_node_save(uuid, uuid, jsonb)
  to authenticated;
