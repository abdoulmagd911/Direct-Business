-- Landing 62b — the appraisal's data and scoring (the owner's yes, 15 Dec 2026; V515: the appraisal and its scoring live in
-- the workspace, with one export to HR when an appraisal is locked; V401 the steps, V96 who sees it, V625, V68; TECH-SPEC
-- §3.10). The structure only — the 2025 template's real content (its KPIs, targets, weights, the corporate figures) is
-- loaded into the live database by a person and is never in a migration, a fixture or a commit (rule 7).
--
--   scales      a grade scale and its bands; a points table (a band of attainment is worth points; full marks are 100 %);
--   template    sections → groups → items, each with its weight; an item has a target, a direction, a scoring rule
--               (ratio, points, rating, pass/fail), and where its value comes from (the person and the manager, or the
--               corporate figures entered once);
--   cycle       a template frozen into a cycle when it opens (a later template change never moves past credit); the
--               cycle runs 1 April to 31 March (V666);
--   appraisal   one person in one cycle, with the direct manager as evaluator (V96) and the steps Draft → Self →
--               Manager review → Calibration → Acknowledged → Locked; each side's comment and typed acknowledgement;
--   scoring     one formula for the self column and the manager column: item % by its rule, rolled up by weight
--               (a node's % = Σ child % × child weight ÷ Σ child weights), the final %, and the grade;
--   export      a locked appraisal's one fixed row for HR (V515).
-- Who sees an appraisal: the person, their direct manager and an admin — nobody else (V96); until the calibration step the
-- person is not shown the manager's column. Forward-only (V103). No row exists until someone makes one.

create schema appraisal;
comment on schema appraisal is 'The appraisal: scales, templates, cycles, appraisals and their scores (TECH-SPEC §3.10, V515).';

-- ================================================================ scales
create table appraisal.grade_band (
  id uuid primary key default gen_random_uuid(),
  from_pct numeric(6,2) not null check (from_pct between 0 and 1000),
  to_pct numeric(6,2) not null,
  label text not null check (pg_catalog.btrim(label) <> '' and pg_catalog.length(label) <= 40),
  sort int not null default 0,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  check (to_pct >= from_pct)
);
create unique index grade_band_from on appraisal.grade_band (from_pct) where deleted_at is null;

create table appraisal.points_table (
  id uuid primary key default gen_random_uuid(),
  key text not null check (key ~ '^[a-z][a-z0-9_]*$' and pg_catalog.length(key) <= 40),
  name_en text not null, name_ar text not null,
  full_marks numeric(8,2) not null check (full_marks > 0),   -- the points worth 100 %
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create unique index points_table_key on appraisal.points_table (key) where deleted_at is null;

create table appraisal.points_band (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references appraisal.points_table (id),
  from_pct numeric(6,2) not null check (from_pct >= 0),
  points numeric(8,2) not null check (points >= 0),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create unique index points_band_from on appraisal.points_band (table_id, from_pct) where deleted_at is null;

-- ================================================================ templates
create table appraisal.template (
  id uuid primary key default gen_random_uuid(),
  name text not null check (pg_catalog.btrim(name) <> '' and pg_catalog.length(name) <= 200),
  status text not null default 'draft' check (status in ('draft', 'active', 'retired')),
  notes text check (pg_catalog.length(notes) <= 2000),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);

-- The columns an item carries, shared by the template and the cycle's frozen copy.
create table appraisal.template_node (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references appraisal.template (id),
  parent_id uuid references appraisal.template_node (id),
  kind text not null check (kind in ('section', 'group', 'item')),
  code text not null check (code ~ '^[A-Za-z0-9][A-Za-z0-9._-]*$' and pg_catalog.length(code) <= 40),
  title_en text not null check (pg_catalog.btrim(title_en) <> ''),
  title_ar text not null check (pg_catalog.btrim(title_ar) <> ''),
  weight numeric(8,3) not null default 0 check (weight >= 0),
  sort int not null default 0,
  definition text,
  unit text check (pg_catalog.length(unit) <= 20),
  target numeric,
  direction text not null default 'higher' check (direction in ('higher', 'lower')),
  source text not null default 'manual' check (source in ('manual', 'corporate')),
  scoring text not null default 'ratio' check (scoring in ('ratio', 'points', 'rating', 'pass_fail')),
  points_table_id uuid references appraisal.points_table (id),
  rating_max numeric check (rating_max > 0),
  cap_pct numeric(6,2) not null default 110 check (cap_pct >= 100),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  check (kind = 'item' or (target is null and points_table_id is null and rating_max is null)),
  check (scoring <> 'points' or points_table_id is not null),
  check (scoring <> 'rating' or rating_max is not null)
);
create unique index template_node_code on appraisal.template_node (template_id, code) where deleted_at is null;

-- ================================================================ cycles
create table appraisal.cycle (
  id uuid primary key default gen_random_uuid(),
  name text not null check (pg_catalog.btrim(name) <> '' and pg_catalog.length(name) <= 40),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'open' check (status in ('open', 'locked')),
  template_id uuid not null references appraisal.template (id),
  pass_mark numeric(6,2) not null default 70 check (pass_mark between 0 and 100),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  check (ends_on > starts_on)
);
create unique index cycle_name on appraisal.cycle (name) where deleted_at is null;

create table appraisal.cycle_node (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references appraisal.cycle (id),
  source_node_id uuid references appraisal.template_node (id),
  parent_id uuid references appraisal.cycle_node (id),
  kind text not null check (kind in ('section', 'group', 'item')),
  code text not null,
  title_en text not null, title_ar text not null,
  weight numeric(8,3) not null default 0,
  sort int not null default 0,
  definition text, unit text, target numeric,
  direction text not null default 'higher' check (direction in ('higher', 'lower')),
  source text not null default 'manual' check (source in ('manual', 'corporate')),
  scoring text not null default 'ratio' check (scoring in ('ratio', 'points', 'rating', 'pass_fail')),
  points_table_id uuid references appraisal.points_table (id),
  rating_max numeric, cap_pct numeric(6,2) not null default 110,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create unique index cycle_node_code on appraisal.cycle_node (cycle_id, code) where deleted_at is null;

-- The corporate figures, entered once for everyone (V515: the corporate block reads these).
create table appraisal.corporate_actual (
  id uuid primary key default gen_random_uuid(),
  cycle_node_id uuid not null references appraisal.cycle_node (id),
  actual numeric not null,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create unique index corporate_actual_one on appraisal.corporate_actual (cycle_node_id) where deleted_at is null;

-- ================================================================ appraisals
create table appraisal.appraisal (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references appraisal.cycle (id),
  person_id uuid not null references core.person (id),
  evaluator_id uuid not null references core.person (id),
  step text not null default 'draft' check (step in ('draft', 'self', 'manager_review', 'calibration', 'acknowledged', 'locked')),
  self_closing_note text check (pg_catalog.length(self_closing_note) <= 4000),
  lead_closing_note text check (pg_catalog.length(lead_closing_note) <= 4000),
  employee_signed_at timestamptz, evaluator_signed_at timestamptz,
  locked_at timestamptz, final_pct_locked numeric(6,2), grade_locked text,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create unique index appraisal_one on appraisal.appraisal (cycle_id, person_id) where deleted_at is null;

create table appraisal.item_param (
  id uuid primary key default gen_random_uuid(),
  appraisal_id uuid not null references appraisal.appraisal (id),
  cycle_node_id uuid not null references appraisal.cycle_node (id),
  target numeric not null,                     -- this person's own target for the item (e.g. their share of the team's)
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create unique index item_param_one on appraisal.item_param (appraisal_id, cycle_node_id) where deleted_at is null;

create table appraisal.score (
  id uuid primary key default gen_random_uuid(),
  appraisal_id uuid not null references appraisal.appraisal (id),
  cycle_node_id uuid not null references appraisal.cycle_node (id),
  self_value numeric, self_comment text check (pg_catalog.length(self_comment) <= 2000),
  manager_value numeric, lead_comment text check (pg_catalog.length(lead_comment) <= 2000),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create unique index score_one on appraisal.score (appraisal_id, cycle_node_id) where deleted_at is null;

do $$
declare
  t text;
begin
  foreach t in array array['appraisal.grade_band', 'appraisal.points_table', 'appraisal.points_band',
                           'appraisal.template', 'appraisal.template_node', 'appraisal.cycle', 'appraisal.cycle_node',
                           'appraisal.corporate_actual', 'appraisal.appraisal', 'appraisal.item_param',
                           'appraisal.score'] loop
    execute pg_catalog.format('alter table %s enable row level security', t);
    perform audit.track(t::regclass);
  end loop;
end $$;
select core.index_foreign_keys('appraisal');

-- ================================================================ scoring
-- One item's percentage of its target by its rule. Null when it has no value yet.
create function appraisal.item_pct(p_scoring text, p_direction text, p_actual numeric, p_target numeric, p_cap numeric,
                                   p_points_table uuid, p_rating_max numeric) returns numeric
language plpgsql stable security definer set search_path = ''
as $$
declare
  r numeric;
  pts numeric;
  full_marks numeric;
begin
  if p_actual is null then
    return null;
  end if;
  if p_scoring = 'rating' then
    return least(p_actual / p_rating_max * 100, 100);
  elsif p_scoring = 'pass_fail' then
    return case when p_actual >= coalesce(p_target, 1) then 100 else 0 end;
  end if;
  if p_direction = 'lower' then
    r := case when p_actual <= 0 then p_cap else p_target / p_actual * 100 end;
  else
    if coalesce(p_target, 0) = 0 then
      return null;
    end if;
    r := p_actual / p_target * 100;
  end if;
  if p_scoring = 'ratio' then
    return least(r, p_cap);
  end if;
  -- points: the band the attainment falls in, over the table's full marks (below the lowest band is worth nothing)
  select b.points, t.full_marks into pts, full_marks
  from appraisal.points_band b join appraisal.points_table t on t.id = b.table_id
  where t.id = p_points_table and b.deleted_at is null and t.deleted_at is null and r >= b.from_pct
  order by b.from_pct desc limit 1;
  return case when pts is null then 0 else pts / full_marks * 100 end;
end
$$;

-- The grade of a final percentage: the band whose lower edge it has reached.
create function appraisal.grade_of(p_pct numeric) returns text
language sql stable security definer set search_path = ''
as $$
  select b.label from appraisal.grade_band b
  where b.deleted_at is null and b.from_pct <= p_pct order by b.from_pct desc limit 1
$$;

-- One appraisal scored on one column ('self' or 'manager'): each item's actual, target and %, each node's % rolled up by
-- weight (a node's % = Σ child % × child weight ÷ Σ child weights, so items summing to their group's weight and items
-- summing to 100 % both work), the final %, its grade, and how many items have no value yet.
create function appraisal.compute(p_appraisal uuid, p_column text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  a appraisal.appraisal;
  nodes jsonb;
  final numeric;
  missing int;
begin
  select * into a from appraisal.appraisal x where x.id = p_appraisal and x.deleted_at is null;
  if a.id is null then
    return null;
  end if;
  with recursive n as (
    select c.*, c.weight / nullif(pg_catalog.sum(c.weight) over (partition by c.parent_id), 0) as rel
    from appraisal.cycle_node c where c.cycle_id = a.cycle_id and c.deleted_at is null
  ),
  eff as (
    select n.id, n.rel as eff, array[n.id] as path from n where n.parent_id is null
    union all
    select c.id, e.eff * c.rel, e.path || c.id from n c join eff e on e.id = c.parent_id
  ),
  items as (
    select n.id, e.eff, e.path, n.code, n.title_en, n.title_ar,
           case when n.source = 'corporate'
                then (select ca.actual from appraisal.corporate_actual ca where ca.cycle_node_id = n.id and ca.deleted_at is null)
                when p_column = 'self' then s.self_value else s.manager_value end as actual,
           coalesce(ip.target, n.target) as target,
           n.scoring, n.direction, n.cap_pct, n.points_table_id, n.rating_max
    from n join eff e on e.id = n.id
    left join appraisal.score s on s.appraisal_id = p_appraisal and s.cycle_node_id = n.id and s.deleted_at is null
    left join appraisal.item_param ip on ip.appraisal_id = p_appraisal and ip.cycle_node_id = n.id and ip.deleted_at is null
    where n.kind = 'item'
  ),
  pct as (
    select i.*, appraisal.item_pct(i.scoring, i.direction, i.actual, i.target, i.cap_pct, i.points_table_id, i.rating_max) as pct
    from items i
  ),
  rolled as (
    select n.id, n.parent_id, n.kind, n.code, n.title_en, n.title_ar, n.weight, n.sort,
           (select pg_catalog.sum(coalesce(p.pct, 0) * p.eff) / nullif(e.eff, 0) from pct p where n.id = any (p.path)) as pct,
           (select p.actual from pct p where p.id = n.id) as actual,
           (select p.target from pct p where p.id = n.id) as target
    from n join eff e on e.id = n.id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', r.id, 'parent_id', r.parent_id, 'kind', r.kind, 'code', r.code, 'title_en', r.title_en,
           'title_ar', r.title_ar, 'weight', r.weight, 'actual', r.actual, 'target', r.target,
           'pct', pg_catalog.round(r.pct, 2)) order by r.sort, r.code), '[]'::jsonb),
         (select pg_catalog.sum(coalesce(p.pct, 0) * p.eff) from pct p),
         (select pg_catalog.count(*)::int from pct p where p.pct is null)
  into nodes, final, missing
  from rolled r;
  return pg_catalog.jsonb_build_object('nodes', nodes, 'final_pct', pg_catalog.round(final, 2),
    'grade', appraisal.grade_of(final), 'missing', missing);
end
$$;

-- ================================================================ who sees what (V96)
-- The person, their evaluator (the direct manager) and an admin; everyone else is told there is no such appraisal.
create function appraisal.reader(a appraisal.appraisal) returns text
language sql stable security definer set search_path = ''
as $$
  select case when authz.is_admin() then 'admin'
              when a.evaluator_id = authz.me() then 'evaluator'
              when a.person_id = authz.me() then 'person' end
$$;

create function appraisal.load(p_id uuid) returns appraisal.appraisal
language plpgsql stable security definer set search_path = ''
as $$
declare
  a appraisal.appraisal;
begin
  select * into a from appraisal.appraisal x where x.id = p_id and x.deleted_at is null;
  if a.id is null or appraisal.reader(a) is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return a;
end
$$;

-- ================================================================ settings doors (admin)
-- Scales: the bands replace the old ones in one request.
create function appraisal.grade_bands_save(p_bands jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  b jsonb;
  req uuid;
  i int := 0;
begin
  if p_bands is null or pg_catalog.jsonb_typeof(p_bands) <> 'array' or pg_catalog.jsonb_array_length(p_bands) = 0 then
    raise exception using errcode = 'P0001', message = 'appraisal.bands_invalid';
  end if;
  req := audit.begin('ui', 'appraisal.grade_bands_saved', pg_catalog.jsonb_build_object('count', pg_catalog.jsonb_array_length(p_bands)));
  update appraisal.grade_band g set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'replaced'
  where g.deleted_at is null;
  for b in select * from pg_catalog.jsonb_array_elements(p_bands) loop
    i := i + 1;
    insert into appraisal.grade_band (from_pct, to_pct, label, sort)
    values ((b ->> 'from_pct')::numeric, (b ->> 'to_pct')::numeric, b ->> 'label', i);
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('count', i, 'request_id', req);
end
$$;

create function appraisal.points_table_save(p_key text, p_name_en text, p_name_ar text, p_full_marks numeric, p_bands jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  t appraisal.points_table;
  b jsonb;
  req uuid;
begin
  if p_bands is null or pg_catalog.jsonb_typeof(p_bands) <> 'array' or pg_catalog.jsonb_array_length(p_bands) = 0 then
    raise exception using errcode = 'P0001', message = 'appraisal.bands_invalid';
  end if;
  req := audit.begin('ui', 'appraisal.points_table_saved', pg_catalog.jsonb_build_object('key', p_key));
  select * into t from appraisal.points_table x where x.key = p_key and x.deleted_at is null;
  if t.id is null then
    insert into appraisal.points_table (key, name_en, name_ar, full_marks) values (p_key, p_name_en, p_name_ar, p_full_marks)
    returning * into t;
  else
    update appraisal.points_table x set name_en = p_name_en, name_ar = p_name_ar, full_marks = p_full_marks where x.id = t.id;
    update appraisal.points_band pb set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'replaced'
    where pb.table_id = t.id and pb.deleted_at is null;
  end if;
  for b in select * from pg_catalog.jsonb_array_elements(p_bands) loop
    insert into appraisal.points_band (table_id, from_pct, points) values (t.id, (b ->> 'from_pct')::numeric, (b ->> 'points')::numeric);
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', t.id, 'request_id', req);
end
$$;

create function appraisal.template_save(p_id uuid, p_name text, p_notes text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  tid uuid;
  req uuid;
begin
  req := audit.begin('ui', case when p_id is null then 'appraisal.template_added' else 'appraisal.template_changed' end,
                     pg_catalog.jsonb_build_object('name', p_name));
  if p_id is null then
    insert into appraisal.template (name, notes) values (p_name, p_notes) returning id into tid;
  else
    update appraisal.template t set name = p_name, notes = p_notes where t.id = p_id and t.deleted_at is null
    returning t.id into tid;
    if tid is null then
      raise exception using errcode = 'P0002', message = 'common.not_found';
    end if;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', tid, 'request_id', req);
end
$$;

-- One node of a template. `p_values` keys: parent (a node code), kind, code, title_en, title_ar, weight, sort, definition,
-- unit, target, direction, source, scoring, points_table (a key), rating_max, cap_pct.
create function appraisal.template_node_save(p_template uuid, p_id uuid, p_values jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  nid uuid;
  par uuid;
  pt uuid;
  req uuid;
begin
  if not exists (select 1 from appraisal.template t where t.id = p_template and t.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if nullif(v ->> 'parent', '') is not null then
    select n.id into par from appraisal.template_node n
    where n.template_id = p_template and n.code = v ->> 'parent' and n.deleted_at is null;
    if par is null then
      raise exception using errcode = 'P0001', message = 'appraisal.node_invalid', detail = 'parent';
    end if;
  end if;
  if nullif(v ->> 'points_table', '') is not null then
    select t.id into pt from appraisal.points_table t where t.key = v ->> 'points_table' and t.deleted_at is null;
    if pt is null then
      raise exception using errcode = 'P0001', message = 'appraisal.node_invalid', detail = 'points_table';
    end if;
  end if;
  req := audit.begin('ui', case when p_id is null then 'appraisal.node_added' else 'appraisal.node_changed' end,
                     pg_catalog.jsonb_build_object('code', v ->> 'code'));
  begin
    if p_id is null then
      insert into appraisal.template_node (template_id, parent_id, kind, code, title_en, title_ar, weight, sort, definition,
                                           unit, target, direction, source, scoring, points_table_id, rating_max, cap_pct)
      values (p_template, par, v ->> 'kind', v ->> 'code', v ->> 'title_en', v ->> 'title_ar',
              coalesce((v ->> 'weight')::numeric, 0), coalesce((v ->> 'sort')::int, 0), v ->> 'definition',
              v ->> 'unit', (v ->> 'target')::numeric, coalesce(v ->> 'direction', 'higher'),
              coalesce(v ->> 'source', 'manual'), coalesce(v ->> 'scoring', 'ratio'), pt,
              (v ->> 'rating_max')::numeric, coalesce((v ->> 'cap_pct')::numeric, 110))
      returning id into nid;
    else
      update appraisal.template_node n set
        title_en = coalesce(v ->> 'title_en', n.title_en), title_ar = coalesce(v ->> 'title_ar', n.title_ar),
        weight = coalesce((v ->> 'weight')::numeric, n.weight), sort = coalesce((v ->> 'sort')::int, n.sort),
        definition = case when v ? 'definition' then v ->> 'definition' else n.definition end,
        target = case when v ? 'target' then (v ->> 'target')::numeric else n.target end,
        direction = coalesce(v ->> 'direction', n.direction), source = coalesce(v ->> 'source', n.source),
        scoring = coalesce(v ->> 'scoring', n.scoring), points_table_id = case when v ? 'points_table' then pt else n.points_table_id end,
        rating_max = case when v ? 'rating_max' then (v ->> 'rating_max')::numeric else n.rating_max end,
        cap_pct = coalesce((v ->> 'cap_pct')::numeric, n.cap_pct)
      where n.id = p_id and n.template_id = p_template and n.deleted_at is null returning n.id into nid;
      if nid is null then
        raise exception using errcode = 'P0002', message = 'common.not_found';
      end if;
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

-- A cycle opens from a template: the template's tree is frozen into the cycle (a later template change never moves a past
-- cycle). The cycle runs from its start to its end (1 April to 31 March: V666).
create function appraisal.cycle_open(p_template uuid, p_name text, p_starts date, p_ends date) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  cid uuid;
  req uuid;
  n record;
  newid uuid;
  map jsonb := '{}'::jsonb;
begin
  if not exists (select 1 from appraisal.template t where t.id = p_template and t.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  req := audit.begin('ui', 'appraisal.cycle_opened', pg_catalog.jsonb_build_object('name', p_name));
  begin
    insert into appraisal.cycle (name, starts_on, ends_on, template_id, status) values (p_name, p_starts, p_ends, p_template, 'open')
    returning id into cid;
  exception
    when unique_violation then
      raise exception using errcode = '23505', message = 'appraisal.cycle_name_taken', detail = p_name;
    when check_violation then
      raise exception using errcode = 'P0001', message = 'appraisal.cycle_invalid';
  end;
  -- parents before children: a node's depth orders the copy
  for n in
    with recursive d as (
      select t.*, 0 as depth from appraisal.template_node t where t.template_id = p_template and t.parent_id is null and t.deleted_at is null
      union all
      select c.*, d.depth + 1 from appraisal.template_node c join d on d.id = c.parent_id where c.deleted_at is null)
    select * from d order by depth, sort, code
  loop
    insert into appraisal.cycle_node (cycle_id, source_node_id, parent_id, kind, code, title_en, title_ar, weight, sort,
                                      definition, unit, target, direction, source, scoring, points_table_id, rating_max, cap_pct)
    values (cid, n.id, (map ->> n.parent_id::text)::uuid, n.kind, n.code, n.title_en, n.title_ar, n.weight, n.sort,
            n.definition, n.unit, n.target, n.direction, n.source, n.scoring, n.points_table_id, n.rating_max, n.cap_pct)
    returning id into newid;
    map := map || pg_catalog.jsonb_build_object(n.id::text, newid::text);
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', cid, 'nodes', (select pg_catalog.count(*)::int from appraisal.cycle_node x where x.cycle_id = cid),
                                       'request_id', req);
end
$$;

-- The corporate figures, entered once for everyone.
create function appraisal.corporate_set(p_cycle_node uuid, p_actual numeric) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'full');
  cn appraisal.cycle_node;
  req uuid;
begin
  select * into cn from appraisal.cycle_node x where x.id = p_cycle_node and x.deleted_at is null;
  if cn.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if cn.kind <> 'item' or cn.source <> 'corporate' then
    raise exception using errcode = 'P0001', message = 'appraisal.not_corporate';
  end if;
  req := audit.begin('ui', 'appraisal.corporate_set', pg_catalog.jsonb_build_object('code', cn.code));
  insert into appraisal.corporate_actual (cycle_node_id, actual) values (p_cycle_node, p_actual)
  on conflict (cycle_node_id) where deleted_at is null do update set actual = excluded.actual;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
end
$$;

-- ================================================================ an appraisal's life
-- An appraisal is made for one person in one cycle, by an admin or by their direct manager; the direct manager is its
-- evaluator (V96), and a person with no manager cannot have one made.
create function appraisal.start(p_cycle uuid, p_person uuid) returns jsonb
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
  if per.manager_id is null then
    raise exception using errcode = 'P0001', message = 'appraisal.no_evaluator';
  end if;
  req := audit.begin('ui', 'appraisal.started', pg_catalog.jsonb_build_object('person', p_person));
  begin
    insert into appraisal.appraisal (cycle_id, person_id, evaluator_id) values (p_cycle, p_person, per.manager_id)
    returning id into aid;
  exception
    when unique_violation then
      raise exception using errcode = '23505', message = 'appraisal.exists';
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', aid, 'request_id', req);
end
$$;

-- The next step. Who moves it: draft → self by the evaluator or an admin; self → manager review by the person;
-- manager review → calibration by the evaluator (an admin too); calibration → manager review (sent back) by the
-- evaluator or an admin. Acknowledging and locking have their own doors.
create function appraisal.step_to(p_id uuid, p_step text, p_version int default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  a appraisal.appraisal := appraisal.load(p_id);
  who text := appraisal.reader(a);
  ok boolean;
  req uuid;
begin
  perform core.check_version('appraisal.appraisal', p_id, p_version, array['step']);
  ok := case
    when a.step = 'draft' and p_step = 'self' then who in ('evaluator', 'admin')
    when a.step = 'self' and p_step = 'manager_review' then who in ('person', 'admin')
    when a.step = 'manager_review' and p_step = 'calibration' then who in ('evaluator', 'admin')
    when a.step = 'calibration' and p_step = 'manager_review' then who in ('evaluator', 'admin')
    else false end;
  if not coalesce(ok, false) then
    raise exception using errcode = 'P0001', message = 'appraisal.step_invalid', detail = a.step || ' > ' || coalesce(p_step, '');
  end if;
  req := audit.begin('ui', 'appraisal.step_changed', pg_catalog.jsonb_build_object('from', a.step, 'to', p_step));
  update appraisal.appraisal x set step = p_step where x.id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'step', p_step, 'request_id', req,
    'version', (select x.version from appraisal.appraisal x where x.id = p_id));
end
$$;

-- A score. `p_values` keys: self_value and self_comment (the person, in the self step), manager_value and manager_comment
-- (the evaluator, in manager review or calibration), target (this person's own target for the item: the evaluator or an
-- admin, before calibration). The corporate items are entered once, by an admin, and refused here.
create function appraisal.score_set(p_id uuid, p_node uuid, p_values jsonb) returns jsonb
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
  if (v ? 'self_value' or v ? 'self_comment') and not (who in ('person') and a.step = 'self') then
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

-- The person acknowledges what was calibrated: their typed acknowledgement and comment, at the calibration step.
create function appraisal.acknowledge(p_id uuid, p_comment text default null, p_version int default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  a appraisal.appraisal := appraisal.load(p_id);
  req uuid;
begin
  perform core.check_version('appraisal.appraisal', p_id, p_version, array['step']);
  if a.person_id <> me or a.step <> 'calibration' then
    raise exception using errcode = 'P0001', message = 'appraisal.step_invalid', detail = a.step || ' > acknowledged';
  end if;
  req := audit.begin('ui', 'appraisal.acknowledged', '{}'::jsonb);
  update appraisal.appraisal x set step = 'acknowledged', self_closing_note = nullif(pg_catalog.btrim(p_comment), ''),
    employee_signed_at = pg_catalog.now() where x.id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'step', 'acknowledged', 'request_id', req);
end
$$;

-- The evaluator locks an acknowledged appraisal (an admin may too): the final % and the grade are fixed, with their
-- comment and signature; nothing changes after.
create function appraisal.lock(p_id uuid, p_comment text default null, p_version int default null) returns jsonb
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
  req := audit.begin('ui', 'appraisal.locked', pg_catalog.jsonb_build_object('final_pct', c -> 'final_pct'));
  update appraisal.appraisal x set step = 'locked', lead_closing_note = nullif(pg_catalog.btrim(p_comment), ''),
    evaluator_signed_at = pg_catalog.now(), locked_at = pg_catalog.now(),
    final_pct_locked = (c ->> 'final_pct')::numeric, grade_locked = c ->> 'grade' where x.id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'step', 'locked', 'final_pct', c -> 'final_pct', 'grade', c ->> 'grade',
                                       'request_id', req);
end
$$;

-- One appraisal for its readers: the header, the template's tree with the self column always and the manager column when the
-- reader may see it (the evaluator and an admin always; the person from the calibration step on), the corporate figures
-- (already in the items), and what the reader may do next.
create function appraisal.get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  a appraisal.appraisal := appraisal.load(p_id);
  who text := appraisal.reader(a);
  show_manager boolean := who in ('evaluator', 'admin') or a.step in ('calibration', 'acknowledged', 'locked');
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

-- The appraisals a reader may open: an admin sees all of a cycle's; a person their own and their direct reports'.
create function appraisal.list(p_cycle uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
begin
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', a.id, 'cycle_id', a.cycle_id, 'cycle', c.name, 'person_id', a.person_id, 'step', a.step,
      'person_en', p.full_name_en, 'person_ar', p.full_name_ar, 'evaluator_id', a.evaluator_id,
      'final_pct_locked', a.final_pct_locked, 'grade_locked', a.grade_locked) order by c.starts_on desc, p.full_name_en)
    from appraisal.appraisal a
    join appraisal.cycle c on c.id = a.cycle_id and c.deleted_at is null
    join core.person p on p.id = a.person_id
    where a.deleted_at is null and (p_cycle is null or a.cycle_id = p_cycle) and appraisal.reader(a) is not null), '[]'::jsonb);
end
$$;

-- The HR export (V515): one fixed row for each locked appraisal the reader may open — the name, the cycle, each section's
-- score, the final %, the grade, the locked date, and the evidence list (date · title · reference). For an admin: the whole
-- cycle; for anyone else: their own and their reports'. It is a read; the file it becomes is never committed (rule 7).
create function appraisal.hr_export(p_cycle uuid, p_person uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
begin
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'name_en', p.full_name_en, 'name_ar', p.full_name_ar, 'cycle', c.name,
      'sections', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code', n ->> 'code', 'title_en', n ->> 'title_en',
                                     'pct', n -> 'pct') order by ord), '[]'::jsonb)
                   from pg_catalog.jsonb_array_elements(appraisal.compute(a.id, 'manager') -> 'nodes') with ordinality t(n, ord)
                   where n ->> 'kind' = 'section' and n ->> 'parent_id' is null),
      'final_pct', a.final_pct_locked, 'grade', a.grade_locked, 'locked_at', a.locked_at,
      'evidence', (select coalesce(pg_catalog.string_agg(x.happened_on::text || ' · ' || x.title || ' · ' || x.number, E'\n' order by x.happened_on), '')
                   from perf.achievement x
                   where x.deleted_at is null and x.owner_id = a.person_id and not x.draft
                     and x.happened_on between c.starts_on and c.ends_on
                     and not (perf.achievement_flags(x) ->> 'no_evidence')::boolean)) order by p.full_name_en)
    from appraisal.appraisal a
    join appraisal.cycle c on c.id = a.cycle_id and c.deleted_at is null
    join core.person p on p.id = a.person_id
    where a.deleted_at is null and a.cycle_id = p_cycle and a.step = 'locked'
      and (p_person is null or a.person_id = p_person) and appraisal.reader(a) is not null), '[]'::jsonb);
end
$$;

-- ================================================================ the Data API doors (V124)
create function api.appraisal_grade_bands_save(p_bands jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.grade_bands_save(p_bands) $$;
create function api.appraisal_points_table_save(p_key text, p_name_en text, p_name_ar text, p_full_marks numeric, p_bands jsonb)
returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.points_table_save(p_key, p_name_en, p_name_ar, p_full_marks, p_bands) $$;
create function api.appraisal_template_save(p_id uuid, p_name text, p_notes text default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.template_save(p_id, p_name, p_notes) $$;
create function api.appraisal_template_node_save(p_template uuid, p_id uuid, p_values jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.template_node_save(p_template, p_id, p_values) $$;
create function api.appraisal_cycle_open(p_template uuid, p_name text, p_starts date, p_ends date) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.cycle_open(p_template, p_name, p_starts, p_ends) $$;
create function api.appraisal_corporate_set(p_cycle_node uuid, p_actual numeric) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.corporate_set(p_cycle_node, p_actual) $$;
create function api.appraisal_start(p_cycle uuid, p_person uuid) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.start(p_cycle, p_person) $$;
create function api.appraisal_step_to(p_id uuid, p_step text, p_version int default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.step_to(p_id, p_step, p_version) $$;
create function api.appraisal_score_set(p_id uuid, p_node uuid, p_values jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.score_set(p_id, p_node, p_values) $$;
create function api.appraisal_acknowledge(p_id uuid, p_comment text default null, p_version int default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.acknowledge(p_id, p_comment, p_version) $$;
create function api.appraisal_lock(p_id uuid, p_comment text default null, p_version int default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select appraisal.lock(p_id, p_comment, p_version) $$;
create function api.appraisal_get(p_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select appraisal.get(p_id) $$;
create function api.appraisal_list(p_cycle uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select appraisal.list(p_cycle) $$;
create function api.appraisal_hr_export(p_cycle uuid, p_person uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select appraisal.hr_export(p_cycle, p_person) $$;

grant usage on schema appraisal to authenticated;
grant execute on function
  appraisal.grade_bands_save(jsonb), appraisal.points_table_save(text, text, text, numeric, jsonb),
  appraisal.template_save(uuid, text, text), appraisal.template_node_save(uuid, uuid, jsonb),
  appraisal.cycle_open(uuid, text, date, date), appraisal.corporate_set(uuid, numeric), appraisal.start(uuid, uuid),
  appraisal.step_to(uuid, text, int), appraisal.score_set(uuid, uuid, jsonb), appraisal.acknowledge(uuid, text, int),
  appraisal.lock(uuid, text, int), appraisal.get(uuid), appraisal.list(uuid), appraisal.hr_export(uuid, uuid)
  to authenticated;
grant execute on function
  api.appraisal_grade_bands_save(jsonb), api.appraisal_points_table_save(text, text, text, numeric, jsonb),
  api.appraisal_template_save(uuid, text, text), api.appraisal_template_node_save(uuid, uuid, jsonb),
  api.appraisal_cycle_open(uuid, text, date, date), api.appraisal_corporate_set(uuid, numeric),
  api.appraisal_start(uuid, uuid), api.appraisal_step_to(uuid, text, int), api.appraisal_score_set(uuid, uuid, jsonb),
  api.appraisal_acknowledge(uuid, text, int), api.appraisal_lock(uuid, text, int), api.appraisal_get(uuid),
  api.appraisal_list(uuid), api.appraisal_hr_export(uuid, uuid)
  to authenticated;
