-- Landing 93, tracker row 87 (V751, V752) — an appraisal item may be tied to an achievement category. The item then shows
-- how many of the person's own achievements of the cycle are counted in it (dated and with evidence, V68), its
-- sub-categories included. It is shown beside the item and never scores it: the person and the manager still do (V667).
--   the tie       is the category's CODE. A category belongs to one year's plan and a cycle runs over two (V666); the code
--                 is what survives from plan to plan.
--   where         on a template's item, copied into a cycle; on a cycle's item until an appraisal of it is locked.
--   locked        an appraisal keeps the counts it was locked with (evidence_locked), whatever is logged or removed later;
--                 and nothing its score was built from moves, by any road, an Undo included: a cycle with a locked
--                 appraisal takes no change to its items or its corporate figures.
-- Forward-only (V103); no item is tied by this file.
alter table appraisal.template_node add column category_code text
  check (category_code is null or (kind = 'item' and pg_catalog.length(category_code) <= 40));
alter table appraisal.cycle_node add column category_code text
  check (category_code is null or (kind = 'item' and pg_catalog.length(category_code) <= 40));
comment on column appraisal.template_node.category_code is
  'V751: the achievement category (its code, whatever the year''s plan) whose counted achievements are shown beside the item.';
comment on column appraisal.cycle_node.category_code is 'As on the template''s item (V751); frozen once an appraisal of the cycle is locked.';
alter table appraisal.appraisal add column evidence_locked jsonb;
comment on column appraisal.appraisal.evidence_locked is
  'V751: what each tied item counted on the day the appraisal was locked, by item: {code, name_en, name_ar, count}.';

-- The categories an item may be tied to: one for each code, named as in the latest plan that has it.
create function appraisal.categories() returns table (code text, name_en text, name_ar text)
language sql stable security definer set search_path = ''
as $$
  select distinct on (c.code) c.code, c.name_en, c.name_ar
  from perf.achievement_category c join perf.plan p on p.id = c.plan_id and p.deleted_at is null
  where c.deleted_at is null
  order by c.code, c.active desc, p.year desc, c.created_at desc
$$;
revoke all on function appraisal.categories() from public;

-- A code as it is sent: empty takes the tie away; one no plan has is refused, unless the item already carries it.
create function appraisal.category_pick(p_code text, p_now text) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  c text := nullif(pg_catalog.btrim(p_code), '');
begin
  if c is not null and c is distinct from p_now and not exists (select 1 from appraisal.categories() x where x.code = c) then
    raise exception using errcode = 'P0001', message = 'appraisal.category_unknown', detail = c;
  end if;
  return c;
end
$$;
revoke all on function appraisal.category_pick(text, text) from public;

-- What each tied item of an appraisal counts: fixed once it is locked, read now until then.
create function appraisal.evidence_of(a appraisal.appraisal) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when a.step = 'locked' then coalesce(a.evidence_locked, '{}'::jsonb) else (
    select coalesce(pg_catalog.jsonb_object_agg(n.id::text, pg_catalog.jsonb_build_object(
             'code', n.category_code, 'name_en', coalesce(k.name_en, n.category_code), 'name_ar', coalesce(k.name_ar, n.category_code),
             'count', (select pg_catalog.count(*)::int from perf.achievement x
                       join perf.achievement_category c on c.id = x.category_id
                       left join perf.achievement_category up on up.id = c.parent_id
                       where x.deleted_at is null and not x.draft and x.owner_id = a.person_id
                         and x.happened_on between y.starts_on and y.ends_on
                         and n.category_code in (c.code, up.code)
                         and not (perf.achievement_flags(x) ->> 'no_evidence')::boolean))), '{}'::jsonb)
    from appraisal.cycle_node n
    join appraisal.cycle y on y.id = n.cycle_id
    left join appraisal.categories() k on k.code = n.category_code
    where n.cycle_id = a.cycle_id and n.deleted_at is null and n.category_code is not null) end
$$;
revoke all on function appraisal.evidence_of(appraisal.appraisal) from public;

-- ================================================================ what a locked appraisal was scored from stays (V752)
create function appraisal.cycle_frozen() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  cyc uuid;
begin
  if tg_table_name = 'cycle_node' then
    cyc := new.cycle_id;
  else
    select n.cycle_id into cyc from appraisal.cycle_node n where n.id = new.cycle_node_id;
  end if;
  if exists (select 1 from appraisal.appraisal a where a.cycle_id = cyc and a.deleted_at is null and a.step = 'locked') then
    raise exception using errcode = 'P0001', message = 'appraisal.cycle_has_locked';
  end if;
  return new;
end
$$;
revoke all on function appraisal.cycle_frozen() from public;
create trigger frozen before insert or update on appraisal.cycle_node for each row execute function appraisal.cycle_frozen();
create trigger frozen before insert or update on appraisal.corporate_actual for each row execute function appraisal.cycle_frozen();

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
    final_pct_locked = (c ->> 'final_pct')::numeric, grade_locked = c ->> 'grade',
    evidence_locked = appraisal.evidence_of(a) where x.id = p_id;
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
    'evidence', appraisal.evidence_of(a),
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
                                           unit, target, direction, source, scoring, points_table_id, rating_max, cap_pct, hidden, category_code)
      values (p_template, par.id, v ->> 'kind', v ->> 'code', v ->> 'title_en', v ->> 'title_ar',
              coalesce((v ->> 'weight')::numeric, 0),
              coalesce((v ->> 'sort')::int,
                       (select coalesce(pg_catalog.max(s.sort), 0) + 10 from appraisal.template_node s
                        where s.template_id = p_template and s.parent_id is not distinct from par.id and s.deleted_at is null)),
              nullif(v ->> 'definition', ''), nullif(v ->> 'unit', ''), (v ->> 'target')::numeric,
              coalesce(v ->> 'direction', 'higher'), coalesce(v ->> 'source', 'manual'), coalesce(v ->> 'scoring', 'ratio'), pt,
              (v ->> 'rating_max')::numeric,
              coalesce((v ->> 'cap_pct')::numeric, (appraisal.conf('item_cap_pct') #>> '{}')::numeric),
              coalesce((v ->> 'hidden')::boolean, false), appraisal.category_pick(v ->> 'category', null))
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
        hidden = coalesce((v ->> 'hidden')::boolean, n.hidden),
        category_code = case when v ? 'category' then appraisal.category_pick(v ->> 'category', n.category_code) else n.category_code end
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

create or replace function appraisal.template_copy(p_id uuid, p_name text) returns jsonb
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
                                         unit, target, direction, source, scoring, points_table_id, rating_max, cap_pct, hidden, category_code)
    values (tid, (map ->> n.parent_id::text)::uuid, n.kind, n.code, n.title_en, n.title_ar, n.weight, n.sort, n.definition,
            n.unit, n.target, n.direction, n.source, n.scoring, n.points_table_id, n.rating_max, n.cap_pct, n.hidden, n.category_code)
    returning id into newid;
    map := map || pg_catalog.jsonb_build_object(n.id::text, newid::text);
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', tid, 'request_id', req);
end
$$;

create or replace function appraisal.cycle_copy(p_cycle uuid, p_template uuid) returns int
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
                                      definition, unit, target, direction, source, scoring, points_table_id, rating_max, cap_pct, category_code)
    values (p_cycle, n.id, (map ->> n.parent_id::text)::uuid, n.kind, n.code, n.title_en, n.title_ar, n.weight, n.sort,
            n.definition, n.unit, n.target, n.direction, n.source, n.scoring, n.points_table_id, n.rating_max, n.cap_pct, n.category_code)
    returning id into newid;
    map := map || pg_catalog.jsonb_build_object(n.id::text, newid::text);
    made := made + 1;
  end loop;
  return made;
end
$$;

create or replace function appraisal.cycle_node_save(p_cycle uuid, p_id uuid, p_values jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  cn appraisal.cycle_node;
  req uuid;
begin
  if exists (select 1 from pg_catalog.jsonb_object_keys(v) k
             where k <> all (array['title_en', 'title_ar', 'weight', 'definition', 'unit', 'target', 'direction', 'cap_pct', 'category'])) then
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
      direction = coalesce(v ->> 'direction', n.direction), cap_pct = coalesce((v ->> 'cap_pct')::numeric, n.cap_pct),
      category_code = case when v ? 'category' and n.kind = 'item' then appraisal.category_pick(v ->> 'category', n.category_code)
                           else n.category_code end
    where n.id = p_id;
  exception
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
      raise exception using errcode = 'P0001', message = 'appraisal.node_invalid';
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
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
                    'rating_max', n.rating_max, 'cap_pct', n.cap_pct, 'category', n.category_code, 'hidden', n.hidden) order by n.sort, n.code), '[]'::jsonb)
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
                    'rating_max', n.rating_max, 'cap_pct', n.cap_pct, 'category', n.category_code, 'hidden', false,
                    'actual', (select ca.actual from appraisal.corporate_actual ca
                               where ca.cycle_node_id = n.id and ca.deleted_at is null)) order by n.sort, n.code), '[]'::jsonb)
                  from appraisal.cycle_node n where n.cycle_id = c.id and n.deleted_at is null))
        order by c.starts_on desc, c.name), '[]'::jsonb)
      from appraisal.cycle c where c.deleted_at is null));
end
$$;
