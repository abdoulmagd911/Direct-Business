-- Landing 78 — the Overview (boards 40 to 45; V710 to V714).
--
-- One page for everyone, made of blocks a person arranges by clicks. Two views: Team (the capability overview.team)
-- and Me. What this migration adds:
--
--   * overview.block — an arrangement: which blocks a view shows, in what order, how wide, how many rows, and a name of
--     one's own. A row belongs to one person, or to a role, or to everyone. A person's page is their own arrangement,
--     else their role's, else everyone's, else the starting one (overview.start_blocks). Nothing is seeded, so Reset is
--     the removal of a scope's rows;
--   * the arrangement's doors: read, save, reset. A person arranges their own page; a role's or everyone's is an
--     admin's;
--   * one read per block that no module already answers (today, what waits on me, a quarter's KPIs, my KPIs in an
--     appraisal year, a board with its conversions, my own cards, projects with their done share). Each asks its own module's page
--     level, so a block never shows what its page would refuse;
--   * pipeline.overview (the department's figures) now asks for the Team view, since the page itself opens to members.
--   * a member's starting level on the Overview is Own (V710): it was None while the page was the leaders' alone. Only
--     the role's untouched starting row moves; a level an admin set, for the role or for a person, stays.
-- Forward-only (V103). Nothing is seeded; no money touched.

create schema overview;
comment on schema overview is 'The Overview page: its blocks and their arrangements (Landing 78).';
grant usage on schema overview to authenticated;

-- ================================================================ the blocks and the starting arrangement
-- Every block the page can show, by view. `page` is the page whose level it asks for. Adding a block to the app is one
-- line here and one component; an arrangement saved earlier then finds it among its hidden blocks.
create function overview.start_blocks()
returns table (view text, kind text, page text, width text, rows int, shown boolean, sort int)
language sql immutable security invoker set search_path = ''
as $$
  select b.view, b.kind, b.page, b.width, b.rows, b.shown,
         (pg_catalog.row_number() over (partition by b.view order by b.o))::int
  from (values
    ('team', 'today',        'tasks',    'half', 3, true,  1),
    ('team', 'waits',        null,       'half', 5, true,  2),
    ('team', 'kpi_pace',     'kpis',     'half', 6, true,  3),
    ('team', 'tenders',      'pipeline', 'half', 8, true,  4),
    ('team', 'team_load',    'tasks',    'half', 6, true,  5),
    ('team', 'partnerships', 'pipeline', 'half', 8, false, 6),
    ('team', 'projects',     'projects', 'half', 5, false, 7),
    ('team', 'achievements', 'kpis',     'half', 5, false, 8),
    ('team', 'finance',      'finance',  'half', 3, false, 9),
    ('team', 'figures',      'overview', 'full', 7, false, 10),
    ('me',   'today',        'tasks',    'half', 4, true,  1),
    ('me',   'my_kpis',      'appraisal','half', 5, true,  2),
    ('me',   'waits',        null,       'half', 5, true,  3),
    ('me',   'my_pipeline',  'pipeline', 'half', 5, true,  4),
    ('me',   'projects',     'projects', 'half', 5, true,  5),
    ('me',   'achievements', 'kpis',     'half', 5, false, 6),
    ('me',   'kpi_pace',     'kpis',     'half', 6, false, 7)
  ) b (view, kind, page, width, rows, shown, o)
$$;
comment on function overview.start_blocks() is 'Every block of the Overview, and the arrangement a page starts with.';

create table overview.block (
  id uuid primary key default gen_random_uuid(),
  person_id uuid references core.person (id),                          -- one person's own arrangement
  role_id uuid references core.role (id),                              -- a role's; neither = everyone's
  view text not null check (view in ('team', 'me')),
  kind text not null,
  name_en text check (pg_catalog.btrim(name_en) <> '' and pg_catalog.length(name_en) <= 60),
  name_ar text check (pg_catalog.btrim(name_ar) <> '' and pg_catalog.length(name_ar) <= 60),
  width text not null default 'half' check (width in ('half', 'full')),
  rows int not null check (rows between 1 and 20),
  sort int not null,
  shown boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  constraint block_one_scope check (person_id is null or role_id is null)
);
comment on table overview.block is
  'One block of one arrangement of the Overview: a person''s, a role''s or (neither set) everyone''s (V711).';
create unique index block_one_kind on overview.block (person_id, role_id, view, kind) nulls not distinct
  where deleted_at is null;
alter table overview.block enable row level security;
select audit.track('overview.block'::regclass);
select core.index_foreign_keys('overview');

-- ================================================================ who sees which view
create function overview.can_team() returns boolean
language sql stable security definer set search_path = ''
as $$ select authz.level('overview') >= 'view'::core.level and authz.can('overview.team') $$;

create function overview.check_view(p_view text) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('overview', 'view');
begin
  if p_view is null or p_view not in ('team', 'me') then
    raise exception using errcode = 'P0001', message = 'overview.unknown_view', detail = coalesce(p_view, '');
  end if;
  if p_view = 'team' and not overview.can_team() then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', 'overview', 'capability', 'overview.team')::text;
  end if;
  return me;
end
$$;

-- Whose rows a page is made of: a person's own, else their role's, else everyone's; null when none is saved.
create function overview.scope_for(p_person uuid, p_role uuid, p_view text) returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select 1 from overview.block b where b.person_id = p_person and b.view = p_view and b.deleted_at is null)
      then 'person'
    when exists (select 1 from overview.block b where b.role_id = p_role and b.view = p_view and b.deleted_at is null)
      then 'role'
    when exists (select 1 from overview.block b where b.person_id is null and b.role_id is null and b.view = p_view
                 and b.deleted_at is null) then 'everyone' end
$$;

-- ================================================================ the arrangement
-- Without a scope: the caller's own page as they see it. With one: that scope's arrangement for the Arrange screen
-- (what it would show today when nothing is saved for it yet). `saved` says whether there is something to reset.
create function overview.layout(p_view text, p_scope text default null, p_role uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := overview.check_view(p_view);
  my_role uuid := (select p.role_id from core.person p where p.id = me);
  scope text := coalesce(p_scope, 'person');
  admin boolean := authz.is_admin();
  src text;
  src_role uuid;
begin
  if scope not in ('person', 'role', 'everyone') or (scope = 'role') <> (p_role is not null) then
    raise exception using errcode = 'P0001', message = 'overview.unknown_scope', detail = scope;
  end if;
  if scope <> 'person' and not admin then
    raise exception using errcode = '42501', message = 'access.settings_admins_only';
  end if;
  src_role := case scope when 'person' then my_role when 'role' then p_role end;
  src := overview.scope_for(case when scope = 'person' then me end, src_role, p_view);
  return pg_catalog.jsonb_build_object(
    'view', p_view, 'scope', scope, 'role_id', p_role, 'source', coalesce(src, 'start'),
    'saved', coalesce(src = scope, false),
    'can_team', overview.can_team(), 'can_share', admin,
    'roles', case when admin then (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r.id, 'key', r.key, 'name_en', r.name_en,
                                                                         'name_ar', r.name_ar) order by r.sort, r.key), '[]'::jsonb)
      from core.role r where r.active) else '[]'::jsonb end,
    'blocks', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'kind', s.kind, 'name_en', b.name_en, 'name_ar', b.name_ar, 'width', coalesce(b.width, s.width),
          'rows', coalesce(b.rows, s.rows), 'shown', case when src is null then s.shown else coalesce(b.shown, false) end,
          'version', case when src = scope then b.version end)
        order by b.sort nulls last, s.sort), '[]'::jsonb)
      from overview.start_blocks() s
      left join overview.block b on b.kind = s.kind and b.view = s.view and b.deleted_at is null
        and case src when 'person' then b.person_id = me
                     when 'role' then b.role_id = src_role
                     when 'everyone' then b.person_id is null and b.role_id is null
                     else false end
      -- a block whose page the reader may not open is not theirs to show; an admin arranging for others sees all
      where s.view = p_view
        and (scope <> 'person' or s.page is null
             or authz.level(s.page) >= 'view'::core.level)));
end
$$;
comment on function overview.layout(text, text, uuid) is
  'The Overview''s blocks in order for the caller, or one scope''s arrangement for the Arrange screen (V711).';

create function overview.scope_check(p_scope text, p_role uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_scope is null or p_scope not in ('person', 'role', 'everyone') or (p_scope = 'role') <> (p_role is not null)
     or (p_scope = 'role' and not exists (select 1 from core.role r where r.id = p_role and r.active)) then
    raise exception using errcode = 'P0001', message = 'overview.unknown_scope', detail = coalesce(p_scope, '');
  end if;
  if p_scope <> 'person' and not authz.is_admin() then
    raise exception using errcode = '42501', message = 'access.settings_admins_only';
  end if;
end
$$;

-- The arrangement as the Arrange screen holds it: every block in order. Only rows that differ are written.
create function overview.layout_save(p_view text, p_scope text, p_role uuid, p_blocks jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := overview.check_view(p_view);
  who uuid := case when p_scope = 'person' then me end;
  req uuid;
  x record;
  cur overview.block;
  changed int := 0;
begin
  perform overview.scope_check(p_scope, p_role);
  if p_blocks is null or pg_catalog.jsonb_typeof(p_blocks) <> 'array' or pg_catalog.jsonb_array_length(p_blocks) = 0
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_blocks) b
                where not exists (select 1 from overview.start_blocks() s where s.view = p_view and s.kind = b ->> 'kind'))
     or (select pg_catalog.count(*) <> pg_catalog.count(distinct b ->> 'kind')
         from pg_catalog.jsonb_array_elements(p_blocks) b) then
    raise exception using errcode = 'P0001', message = 'overview.blocks_invalid';
  end if;
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_blocks) b
             where coalesce(b ->> 'width', '') not in ('half', 'full')
                or not coalesce(b ->> 'rows', '') ~ '^[0-9]{1,2}$' or (b ->> 'rows')::int not between 1 and 20
                or pg_catalog.length(b ->> 'name_en') > 60 or pg_catalog.length(b ->> 'name_ar') > 60) then
    raise exception using errcode = 'P0001', message = 'overview.blocks_invalid';
  end if;
  req := audit.begin('ui', 'overview.arranged', pg_catalog.jsonb_build_object('view', p_view, 'scope', p_scope));
  for x in
    select b.v ->> 'kind' as kind, nullif(pg_catalog.btrim(b.v ->> 'name_en'), '') as name_en,
           nullif(pg_catalog.btrim(b.v ->> 'name_ar'), '') as name_ar, b.v ->> 'width' as width,
           (b.v ->> 'rows')::int as rows, coalesce((b.v ->> 'shown')::boolean, false) as shown,
           (b.v ->> 'version')::int as version, b.o::int as sort
    from pg_catalog.jsonb_array_elements(p_blocks) with ordinality b (v, o) order by b.o
  loop
    select * into cur from overview.block b
    where b.person_id is not distinct from who and b.role_id is not distinct from p_role and b.view = p_view
      and b.kind = x.kind and b.deleted_at is null
    for update;
    if cur.id is null then
      insert into overview.block (person_id, role_id, view, kind, name_en, name_ar, width, rows, shown, sort)
      values (who, p_role, p_view, x.kind, x.name_en, x.name_ar, x.width, x.rows, x.shown, x.sort);
      changed := changed + 1;
    elsif (cur.name_en, cur.name_ar, cur.width, cur.rows, cur.shown, cur.sort)
          is distinct from (x.name_en, x.name_ar, x.width, x.rows, x.shown, x.sort) then
      -- someone else saved this arrangement after this screen was opened: said, never overwritten
      if x.version is distinct from cur.version then
        raise exception using errcode = 'P0001', message = 'common.conflict',
          detail = pg_catalog.jsonb_build_object('field', x.kind, 'version', cur.version)::text;
      end if;
      update overview.block b set name_en = x.name_en, name_ar = x.name_ar, width = x.width, rows = x.rows,
                                  shown = x.shown, sort = x.sort
      where b.id = cur.id;
      changed := changed + 1;
    end if;
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('changed', changed, 'request_id', case when changed > 0 then req end);
end
$$;
comment on function overview.layout_save(text, text, uuid, jsonb) is
  'Saves an arrangement of the Overview: one''s own, or — an admin — a role''s or everyone''s (V711).';

create function overview.layout_reset(p_view text, p_scope text, p_role uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := overview.check_view(p_view);
  who uuid := case when p_scope = 'person' then me end;
  req uuid;
  n int;
begin
  perform overview.scope_check(p_scope, p_role);
  req := audit.begin('ui', 'overview.reset', pg_catalog.jsonb_build_object('view', p_view, 'scope', p_scope), 'reset');
  update overview.block b set deleted_at = now(), deleted_by = me, delete_reason = 'reset'
  where b.person_id is not distinct from who and b.role_id is not distinct from p_role and b.view = p_view
    and b.deleted_at is null;
  get diagnostics n = row_count;
  perform audit.end();
  return pg_catalog.jsonb_build_object('changed', n, 'request_id', case when n > 0 then req end);
end
$$;

-- ================================================================ the blocks' own reads
create function overview.today(p_view text, p_rows int default 3) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := overview.check_view(p_view);
  today date := core.riyadh_today();
begin
  perform authz.require('tasks', 'view');
  return (
    with mine as materialized (
      select t.id, t.number, t.title, t.due_on, t.owner_id, t.partner_id, s.meaning, t.closed_at
      from work.task t join work.task_status s on s.id = t.status_id
      where t.deleted_at is null and s.meaning <> 'cancelled'
        and (s.meaning <> 'done' or core.riyadh_day(t.closed_at) = today)
        and (p_view = 'team' or work.in_my_work(t, me))
        and not work.task_is_past(t)
        and work.row_level('work.task', t.id, me) >= 'view'::core.level
    )
    select pg_catalog.jsonb_build_object(
      'due_today', (select pg_catalog.count(*)::int from mine m where m.meaning <> 'done' and m.due_on = today),
      'overdue', (select pg_catalog.count(*)::int from mine m where m.meaning <> 'done' and m.due_on < today),
      'open', (select pg_catalog.count(*)::int from mine m where m.meaning <> 'done'),
      'done_today', (select pg_catalog.count(*)::int from mine m where m.meaning = 'done'),
      'rows', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'id', x.id, 'number', x.number, 'title', x.title, 'due_on', x.due_on, 'overdue', x.due_on < today,
            'owner_en', o.full_name_en, 'owner_ar', o.full_name_ar,
            'partner_en', pt.trade_name_en, 'partner_ar', pt.trade_name_ar) order by x.n)
        from (select m.*, pg_catalog.row_number() over (order by (m.due_on = today) desc, m.due_on, m.number) as n
              from mine m where m.meaning <> 'done' and m.due_on <= today) x
        left join core.person o on o.id = x.owner_id
        left join partner.partner pt on pt.id = x.partner_id
        where x.n <= least(greatest(coalesce(p_rows, 3), 1), 20)), '[]'::jsonb)));
end
$$;

-- What waits on the caller, whichever view: a step of an appraisal that is theirs to take, a task raised to them, a
-- question put to them, their planned project whose start day has come. A date is shown only where one is kept.
create function overview.waits(p_rows int default 5) returns jsonb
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
      where a.deleted_at is null and a.person_id = me and a.step in ('self', 'calibration')
        and authz.level('appraisal') >= 'view'::core.level
      union all
      select case a.step when 'draft' then 'appraisal_start' when 'manager_review' then 'appraisal_review'
                         else 'appraisal_lock' end,
             'appraisal', a.id, c.name, a.person_id, null, a.updated_at
      from appraisal.appraisal a join appraisal.cycle c on c.id = a.cycle_id
      where a.deleted_at is null and a.evaluator_id = me and a.step in ('draft', 'manager_review', 'acknowledged')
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
    ), n as (
      select w.*, pg_catalog.row_number() over (order by w.on_day nulls last, w.at, w.id) as o from w
    )
    select pg_catalog.jsonb_build_object(
      'total', (select pg_catalog.count(*)::int from n),
      'rows', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'kind', n.kind, 'entity', n.entity, 'id', n.id, 'title', n.title, 'on', n.on_day,
            'who_en', p.full_name_en, 'who_ar', p.full_name_ar) order by n.o)
        from n left join core.person p on p.id = n.who
        where n.o <= least(greatest(coalesce(p_rows, 5), 1), 20)), '[]'::jsonb)));
end
$$;

-- ---------------------------------------------------------------- the two calendars
create function overview.first_year() returns int
language sql stable security definer set search_path = ''
as $$
  select case when authz.me() is not null then
    coalesce((core.setting_at('overview.first_year', null, core.riyadh_today()) #>> '{}')::int, 2024) end
$$;

-- A department KPI in one quarter of a calendar year: its three months' targets added up, what was logged in the
-- quarter, and the pace against what was due by today — each month's target counted for the share of its working days
-- that have passed, so a quarter whose months differ is judged by its own months. A plan in draft and a hidden KPI
-- stay out, as on KPI pace.
create function overview.kpi_quarter(p_year int, p_quarter int) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
  today date := core.riyadh_today();
  y0 int := overview.first_year();
  y1 int := greatest(pg_catalog.date_part('year', today)::int + 1,
                     coalesce((select pg_catalog.max(p.year) from perf.plan p
                               where p.deleted_at is null and p.status <> 'draft' and perf.sees_department(me, p.department_id)), 0));
  f date;
  t date;
  out_rows jsonb;
begin
  if p_quarter is null or p_quarter not between 1 and 4 or p_year is null or p_year not between y0 and y1 then
    raise exception using errcode = 'P0001', message = 'overview.period_invalid';
  end if;
  f := pg_catalog.make_date(p_year, 3 * p_quarter - 2, 1);
  t := (f + interval '3 months' - interval '1 day')::date;
  with month as (
    select m::date as m,
           case when today < m::date then 0
                else perf.working_days(m::date, least(today, (m + interval '1 month' - interval '1 day')::date))::numeric
                     / nullif(perf.working_days(m::date, (m + interval '1 month' - interval '1 day')::date), 0) end as share
    from pg_catalog.generate_series(f::timestamp, t::timestamp, interval '1 month') m
  ), k as (
    select g.plan_id, g.category_id, c.name_en, c.name_ar, c.sort, c.code, d.name_en as department_en,
           x.measure, pg_catalog.sum(x.target) as target, pg_catalog.sum(x.target * month.share) as due
    from perf.target g
    join month on month.m = g.month
    join perf.plan p on p.id = g.plan_id and p.deleted_at is null and p.status <> 'draft'
    join perf.achievement_category c on c.id = g.category_id and c.scope <> 'personal' and not c.kpi_hidden
    join core.department d on d.id = p.department_id
    cross join lateral (
      select 'count'::text as measure, g.target_count::numeric as target
      where g.target_count > 0 or g.target_value is null
      union all
      select 'value', g.target_value where g.target_value is not null) x
    where g.deleted_at is null and perf.sees_department(me, p.department_id)
    group by g.plan_id, g.category_id, c.name_en, c.name_ar, c.sort, c.code, d.name_en, x.measure
  ), v as (
    select k.*, case when k.target > 0 then k.due / k.target end as share,
           (select case k.measure when 'count' then pg_catalog.count(*)::numeric
                                  else coalesce(pg_catalog.sum(a.deal_value), 0) end
            from perf.achievement a join perf.achievement_category ac on ac.id = a.category_id
            where a.deleted_at is null and not a.draft and a.plan_id = k.plan_id and a.happened_on between f and t
              and (a.category_id = k.category_id or ac.parent_id = k.category_id)) as actual
    from k
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', v.plan_id::text || ':' || v.category_id::text || ':' || v.measure, 'name_en', v.name_en,
      'name_ar', v.name_ar, 'measure', v.measure, 'target', v.target, 'actual', v.actual,
      'pace', perf.pace_pct(v.actual, v.target, v.share),
      'status', perf.pace_status(perf.pace_pct(v.actual, v.target, v.share), v.target, v.share))
      order by v.department_en, v.sort, v.code, v.measure), '[]'::jsonb)
  into out_rows from v;
  return pg_catalog.jsonb_build_object(
    'year', p_year, 'quarter', p_quarter, 'from', f, 'to', t,
    'years', (select pg_catalog.jsonb_agg(y order by y) from pg_catalog.generate_series(y0, y1) y),
    'counts', pg_catalog.jsonb_build_object(
      'on_track', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(out_rows) r where r ->> 'status' = 'on_track'),
      'at_risk', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(out_rows) r where r ->> 'status' = 'at_risk'),
      'behind', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(out_rows) r where r ->> 'status' = 'behind')),
    'rows', out_rows);
end
$$;

-- The caller's own share of each KPI in one appraisal year (1 April to 31 March), as Appraisal counts it: dated, with
-- its evidence. p_year is the year the appraisal year starts in.
create function overview.my_kpis(p_year int) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'view');
  this_year int := pg_catalog.date_part('year', perf.appraisal_cycle_start(core.riyadh_today()))::int;
  y0 int := overview.first_year();
  e jsonb;
begin
  if p_year is null or p_year not between y0 and this_year + 1 then
    raise exception using errcode = 'P0001', message = 'overview.period_invalid';
  end if;
  e := perf.appraisal_evidence(me, pg_catalog.make_date(p_year, 4, 1));
  return pg_catalog.jsonb_build_object(
    'year', p_year, 'years', (select pg_catalog.jsonb_agg(y order by y) from pg_catalog.generate_series(y0, this_year + 1) y),
    'rows', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'id', x.category_id, 'name_en', x.name_en, 'name_ar', x.name_ar, 'actual', x.mine, 'target', x.target,
          'pct', case when x.target > 0 then pg_catalog.round(100.0 * x.mine / x.target)::int end) order by x.o)
      from (select (k.v ->> 'category_id')::uuid as category_id, k.v ->> 'name_en' as name_en, k.v ->> 'name_ar' as name_ar,
                   (k.v ->> 'mine')::int as mine, (k.v ->> 'target')::int as target, k.o
            from pg_catalog.jsonb_array_elements(e -> 'kpis') with ordinality k (v, o)) x
      join perf.achievement_category c on c.id = x.category_id and not c.kpi_hidden), '[]'::jsonb));
end
$$;

-- ---------------------------------------------------------------- a board as a funnel
-- Its live stages with their cards and value today, and between two stages the share of the cards that ever stood in the
-- first and also reached the second or beyond. Lost and cancelled are an end, not a step.
create function overview.funnel(p_board text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := overview.check_view('team');
  tbl text := case p_board when 'tenders' then 'pipeline.tender' when 'partnerships' then 'pipeline.opportunity' end;
  v_kind text := case p_board when 'tenders' then 'tender' else 'partnership' end;
  cards uuid[];
begin
  perform authz.require('pipeline', 'view');
  if tbl is null then
    raise exception using errcode = 'P0001', message = 'pipeline.unknown_board', detail = coalesce(p_board, '');
  end if;
  execute pg_catalog.format($q$
    select coalesce(pg_catalog.array_agg(c.id), '{}') from %s c
    where c.deleted_at is null and work.sees_department($1, c.department_id)$q$, tbl::regclass)
    into cards using me;
  return (
    with st as (
      select s.id, s.key, s.name_en, s.name_ar, s.meaning,
             pg_catalog.row_number() over (order by s.sort, s.key) as o
      from pipeline.stage s
      where s.kind = v_kind and s.active and s.deleted_at is null and s.meaning not in ('lost', 'cancelled')
    ), now_at as (
      select b.v ->> 'stage' as key, (b.v ->> 'count')::int as n, (b.v ->> 'value_sar')::numeric as value
      from pg_catalog.jsonb_array_elements(pipeline.board(
        case p_board when 'tenders' then 'tender' else 'opportunity' end)) b (v)
    ), far as (
      select h.entity_id, st.o
      from pipeline.stage_change h join st on st.id = h.to_stage_id
      where h.entity_table = tbl and h.entity_id = any (cards) and h.deleted_at is null
    ), top as (
      select far.entity_id, pg_catalog.max(far.o) as o from far group by far.entity_id
    ), r as (
      select st.*, coalesce(n.n, 0) as n, coalesce(n.value, 0) as value,
             (select pg_catalog.count(*)::int from top where top.o >= st.o) as reached
      from st left join now_at n on n.key = st.key
    )
    select pg_catalog.jsonb_build_object(
      'count', coalesce((select pg_catalog.sum(r.n)::int from r where r.meaning not in ('signed', 'handed_over', 'onboarded')), 0),
      'value_sar', coalesce((select pg_catalog.sum(r.value) from r where r.meaning not in ('signed', 'handed_over', 'onboarded')), 0),
      'stages', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'stage', r.key, 'name_en', r.name_en, 'name_ar', r.name_ar, 'count', r.n, 'value_sar', r.value,
            'reached', r.reached,
            'conversion', case when p.reached > 0 then pg_catalog.round(100.0 * r.reached / p.reached)::int end)
          order by r.o)
        from r left join r p on p.o = r.o - 1), '[]'::jsonb)));
end
$$;

-- The caller's own open cards on both boards: what is theirs to move.
create function overview.my_pipeline(p_rows int default 5) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('pipeline', 'view');
begin
  return (
    with c as (
      select 'tender' as entity, x.id, x.number, x.title, x.partner_id, x.value_sar, x.stage_id, x.department_id
      from pipeline.tender x where x.deleted_at is null and me in (x.owner_id, x.created_by)
      union all
      select 'opportunity', x.id, x.number, x.title, x.partner_id, x.expected_value_sar, x.stage_id, x.department_id
      from pipeline.opportunity x where x.deleted_at is null and me in (x.owner_id, x.created_by)
    ), open as (
      select c.*, s.name_en, s.name_ar, pg_catalog.row_number() over (order by s.sort desc, c.number) as o
      from c join pipeline.stage s on s.id = c.stage_id
      where s.meaning in ('identified', 'preparing', 'submitted', 'clarifying', 'awarded', 'open')
        and work.sees_department(me, c.department_id)
    )
    select pg_catalog.jsonb_build_object(
      'total', (select pg_catalog.count(*)::int from open),
      'value_sar', (select coalesce(pg_catalog.sum(open.value_sar), 0) from open),
      'rows', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'id', open.id, 'entity', open.entity, 'number', open.number, 'title', open.title, 'value_sar', open.value_sar,
            'partner_en', p.trade_name_en, 'partner_ar', p.trade_name_ar, 'stage_en', open.name_en,
            'stage_ar', open.name_ar) order by open.o)
        from open left join partner.partner p on p.id = open.partner_id
        where open.o <= least(greatest(coalesce(p_rows, 5), 1), 20)), '[]'::jsonb)));
end
$$;

create function overview.projects(p_view text, p_rows int default 5) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := overview.check_view(p_view);
begin
  perform authz.require('projects', 'view');
  return (
    with p as materialized (
      select x.id, x.number, x.name, x.due_on, s.name_en as status_en, s.name_ar as status_ar, s.category
      from work.project x join work.project_status s on s.id = x.status_id
      where x.deleted_at is null and s.category not in ('done', 'cancelled')
        and (p_view = 'team' or x.owner_id = me)
        and work.row_level('work.project', x.id, me) >= 'view'::core.level
    ), n as (
      select p.*, pg_catalog.row_number() over (order by (p.category = 'active') desc, p.due_on nulls last, p.number) as o
      from p
    )
    select pg_catalog.jsonb_build_object(
      'total', (select pg_catalog.count(*)::int from p),
      'rows', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'id', n.id, 'number', n.number, 'name', n.name, 'due_on', n.due_on, 'status_en', n.status_en,
            'status_ar', n.status_ar, 'tasks', w.tasks, 'done', w.done,
            'pct', case when w.tasks > 0 then pg_catalog.round(100.0 * w.done / w.tasks)::int end) order by n.o)
        from n cross join lateral (
          select pg_catalog.count(*)::int as tasks, (pg_catalog.count(*) filter (where ts.meaning = 'done'))::int as done
          from work.task t join work.task_status ts on ts.id = t.status_id
          where t.project_id = n.id and t.deleted_at is null and ts.meaning <> 'cancelled') w
        where n.o <= least(greatest(coalesce(p_rows, 5), 1), 20)), '[]'::jsonb)));
end
$$;

-- ================================================================ the department's figures ask for the Team view
-- Only the first line differs from the function of 7 October: the page opens to members now, its Team view does not.
create or replace function pipeline.overview(p_period text default 'mtd', p_from date default null, p_to date default null,
                                  p_segment text default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  today date := core.riyadh_today();
  f date;
  t date;
  lf date;
  lt date;
  params jsonb := case when coalesce(pg_catalog.btrim(p_segment), '') in ('', 'all') then '{}'::jsonb
                       else pg_catalog.jsonb_build_object('segment', pg_catalog.btrim(p_segment)) end;
begin
  perform overview.check_view('team');
  case p_period
    when 'mtd' then f := pg_catalog.date_trunc('month', today)::date; t := today;
    when 'qtd' then f := pg_catalog.date_trunc('quarter', today)::date; t := today;
    when 'ytd' then f := pg_catalog.date_trunc('year', today)::date; t := today;
    when 'custom' then f := p_from; t := p_to;
    else raise exception using errcode = 'P0001', message = 'overview.unknown_period', detail = coalesce(p_period, '');
  end case;
  if f is null or t is null or f > t then
    raise exception using errcode = 'P0001', message = 'overview.period_invalid';
  end if;
  perform measure.segment_id(params);
  lf := (f - interval '1 year')::date;
  lt := (t - interval '1 year')::date;
  return pg_catalog.jsonb_build_object(
    'period', pg_catalog.jsonb_build_object('kind', p_period, 'from', f, 'to', t),
    'last_year', pg_catalog.jsonb_build_object('from', lf, 'to', lt),
    'segment', params ->> 'segment',
    'tiles', pg_catalog.jsonb_build_object(
      'revenue', pipeline.overview_waits_for_finance(),
      'cost', pipeline.overview_waits_for_finance(),
      'profit', pipeline.overview_waits_for_finance(),
      'collections', pipeline.overview_waits_for_finance(),
      'clients', pg_catalog.jsonb_build_object(
        'sign_ups', pipeline.overview_tile(measure.partner_sign_ups(params, 'company', null, f, t),
                                           measure.partner_sign_ups(params, 'company', null, lf, lt)),
        'onboarded', pipeline.overview_tile(measure.partner_onboarded(params, 'company', null, f, t),
                                            measure.partner_onboarded(params, 'company', null, lf, lt)),
        'active', pipeline.overview_waits_for_finance()),
      'tenders_submitted', pipeline.overview_tile(measure.pipeline_tenders_submitted(params, 'company', null, f, t),
                                                  measure.pipeline_tenders_submitted(params, 'company', null, lf, lt)),
      'awarded_value', pipeline.overview_tile(measure.pipeline_awarded_value(params, 'company', null, f, t),
                                              measure.pipeline_awarded_value(params, 'company', null, lf, lt)),
      'partnerships_signed', pipeline.overview_tile(
        measure.pipeline_partnerships_signed(params, 'company', null, f, t),
        measure.pipeline_partnerships_signed(params, 'company', null, lf, lt)),
      'government_contracts', pipeline.overview_tile(
        measure.perf_government_contracts(params, 'company', null, f, t),
        measure.perf_government_contracts(params, 'company', null, lf, lt))),
    'funnels', pg_catalog.jsonb_build_object(
      'tenders', pipeline.overview_funnel('tender', params, t),
      'partnerships', pipeline.overview_funnel('partnership', params, t)));
end
$$;

-- ================================================================ the doors
create function api.overview_layout(p_view text, p_scope text default null, p_role uuid default null) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select overview.layout(p_view, p_scope, p_role) $$;
comment on function api.overview_layout(text, text, uuid) is 'The Overview’s blocks in order for the caller, or a scope’s arrangement (Landing 78).';
create function api.overview_layout_save(p_view text, p_scope text, p_role uuid, p_blocks jsonb) returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select overview.layout_save(p_view, p_scope, p_role, p_blocks) $$;
comment on function api.overview_layout_save(text, text, uuid, jsonb) is 'Saves an arrangement of the Overview.';
create function api.overview_layout_reset(p_view text, p_scope text, p_role uuid default null) returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select overview.layout_reset(p_view, p_scope, p_role) $$;
comment on function api.overview_layout_reset(text, text, uuid) is 'Back to the arrangement below this one.';
create function api.overview_today(p_view text, p_rows int default 3) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select overview.today(p_view, p_rows) $$;
comment on function api.overview_today(text, int) is 'Tasks due today, overdue and done today.';
create function api.overview_waits(p_rows int default 5) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select overview.waits(p_rows) $$;
comment on function api.overview_waits(int) is 'What waits on the caller.';
create function api.overview_kpi_quarter(p_year int, p_quarter int) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select overview.kpi_quarter(p_year, p_quarter) $$;
comment on function api.overview_kpi_quarter(int, int) is 'Department KPIs in one quarter of a calendar year.';
create function api.overview_my_kpis(p_year int) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select overview.my_kpis(p_year) $$;
comment on function api.overview_my_kpis(int) is 'The caller’s own KPIs in one appraisal year.';
create function api.overview_funnel(p_board text) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select overview.funnel(p_board) $$;
comment on function api.overview_funnel(text) is 'A board as a funnel with its conversions.';
create function api.overview_my_pipeline(p_rows int default 5) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select overview.my_pipeline(p_rows) $$;
comment on function api.overview_my_pipeline(int) is 'The caller’s own open cards on both boards.';
create function api.overview_projects(p_view text, p_rows int default 5) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select overview.projects(p_view, p_rows) $$;
comment on function api.overview_projects(text, int) is 'Open projects with the share of their tasks done.';

revoke all on all functions in schema overview from public;
revoke all on function api.overview_layout(text, text, uuid) from public;
revoke all on function api.overview_layout_save(text, text, uuid, jsonb) from public;
revoke all on function api.overview_layout_reset(text, text, uuid) from public;
revoke all on function api.overview_today(text, int) from public;
revoke all on function api.overview_waits(int) from public;
revoke all on function api.overview_kpi_quarter(int, int) from public;
revoke all on function api.overview_my_kpis(int) from public;
revoke all on function api.overview_funnel(text) from public;
revoke all on function api.overview_my_pipeline(int) from public;
revoke all on function api.overview_projects(text, int) from public;
grant execute on function overview.layout(text, text, uuid) to authenticated;
grant execute on function api.overview_layout(text, text, uuid) to authenticated;
grant execute on function overview.layout_save(text, text, uuid, jsonb) to authenticated;
grant execute on function api.overview_layout_save(text, text, uuid, jsonb) to authenticated;
grant execute on function overview.layout_reset(text, text, uuid) to authenticated;
grant execute on function api.overview_layout_reset(text, text, uuid) to authenticated;
grant execute on function overview.today(text, int) to authenticated;
grant execute on function api.overview_today(text, int) to authenticated;
grant execute on function overview.waits(int) to authenticated;
grant execute on function api.overview_waits(int) to authenticated;
grant execute on function overview.kpi_quarter(int, int) to authenticated;
grant execute on function api.overview_kpi_quarter(int, int) to authenticated;
grant execute on function overview.my_kpis(int) to authenticated;
grant execute on function api.overview_my_kpis(int) to authenticated;
grant execute on function overview.my_pipeline(int) to authenticated;
grant execute on function api.overview_my_pipeline(int) to authenticated;
grant execute on function overview.funnel(text) to authenticated;
grant execute on function api.overview_funnel(text) to authenticated;
grant execute on function overview.projects(text, int) to authenticated;
grant execute on function api.overview_projects(text, int) to authenticated;

-- ================================================================ the role
update core.role_page_level set level = 'own'
where page_key = 'overview' and deleted_at is null and level = 'none' and version = 1
  and role_id in (select id from core.role where key = 'member');
