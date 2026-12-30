-- Landing 92, tracker row 79 (V591, V592): an achievement says whether it counts for the KPIs, and how much it mattered.
--
-- Counts for KPI is on unless someone turns it off with a reason; an achievement that does not count stays on every list
-- and in the appraisal's evidence, and is left out of every KPI's actual. The impact level is one entry of a new list,
-- kept in Settings. Its link to an invoice is the next migration.

-- ================================================================ the list of impact levels
create table perf.impact_level (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]*$'),
  name_en text not null check (pg_catalog.btrim(name_en) <> ''), name_ar text not null check (pg_catalog.btrim(name_ar) <> ''),
  sort int not null default 0, active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
comment on table perf.impact_level is
  'Landing 92 (V592): how much an achievement mattered. A setting list; an achievement keeps the level it was given, hidden or not.';
alter table perf.impact_level enable row level security;
select audit.track('perf.impact_level'::regclass);
create trigger name_banned before insert or update on perf.impact_level for each row execute function core.name_banned();

select audit.begin('system', 'perf.impact_levels_seeded', null, 'V592: the three levels to start from');
insert into perf.impact_level (key, name_en, name_ar, sort) values
  ('high', 'High', 'عالٍ', 10), ('medium', 'Medium', 'متوسط', 20), ('low', 'Low', 'منخفض', 30);
select audit.end();

-- ================================================================ on the achievement
alter table perf.achievement
  add column counts_for_kpi boolean not null default true,
  add column kpi_reason text,
  add column kpi_off_by uuid references core.person (id),
  add column impact_id uuid references perf.impact_level (id),
  add constraint achievement_kpi_reason_check
    check (case when counts_for_kpi then kpi_reason is null
                else kpi_reason is not null and pg_catalog.btrim(kpi_reason) <> '' and pg_catalog.length(kpi_reason) <= 500 end);
comment on column perf.achievement.counts_for_kpi is
  'V591: false leaves it out of every KPI actual; it stays on the lists and in the appraisal evidence.';
comment on column perf.achievement.kpi_off_by is 'V591: who marked it as not counting; kept by the guard.';
select core.index_foreign_keys('perf');

create function perf.may_count_again(p_person uuid, p_off_by uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select p_person is not null and (p_person = p_off_by or authz.level_of(p_person, 'kpis') = 'full') $$;
revoke all on function perf.may_count_again(uuid, uuid) from public;

-- An impact level is picked by its key, among those in use; the one the achievement already has may stay.
create function perf.impact_pick(p_key text, p_now uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  rid uuid;
begin
  if nullif(pg_catalog.btrim(p_key), '') is null then
    return null;
  end if;
  select i.id into rid from perf.impact_level i
  where i.key = p_key and i.deleted_at is null and (i.active or i.id = p_now);
  if rid is null then
    raise exception using errcode = 'P0002', message = 'list.unknown_value', detail = p_key;
  end if;
  return rid;
end
$$;
revoke all on function perf.impact_pick(text, uuid) from public;

-- ================================================================ the achievement's own doors

create or replace function perf.achievement_refused(p_constraint text)
returns text
language sql immutable set search_path = ''
as $$
  select case p_constraint
    when 'achievement_title_check' then 'achievement.title_required'
    when 'achievement_notes_check' then 'achievement.notes_too_long'
    when 'achievement_count_check' then 'achievement.count_invalid'
    when 'achievement_deal_value_check' then 'achievement.value_invalid'
    when 'achievement_not_after_logged' then 'common.date_in_future'
    when 'achievement_ref_value_check' then 'achievement.ref_value_required'
    when 'achievement_ref_url_check' then 'achievement.ref_url_invalid'
    when 'achievement_ref_no_secrets' then 'achievement.ref_looks_secret'
    when 'achievement_kpi_reason_check' then 'achievement.kpi_reason_required'
    when 'achievement_participant_role_check' then 'achievement.role_too_long'
    else 'common.invalid' end
$$;

create or replace function perf.achievement_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  yr int := pg_catalog.date_part('year', coalesce(new.happened_on, core.riyadh_day(new.logged_at)))::int;
  pl uuid := perf.plan_of(new.department_id, yr);
  c perf.achievement_category;
begin
  if pl is null then
    raise exception using errcode = 'P0001', message = 'achievement.no_plan', detail = yr::text;
  end if;
  select * into c from perf.achievement_category x where x.id = new.category_id;
  if c.plan_id is distinct from pl then
    select * into c from perf.achievement_category x where x.plan_id = pl and x.code = c.code and x.deleted_at is null;
    if c.id is null then
      raise exception using errcode = 'P0001', message = 'achievement.category_not_in_plan', detail = yr::text;
    end if;
    new.category_id := c.id;
  end if;
  if (tg_op = 'INSERT' or new.category_id is distinct from old.category_id) and (c.deleted_at is not null or not c.active) then
    raise exception using errcode = 'P0001', message = 'achievement.category_retired', detail = c.code;
  end if;
  if c.kpi_source = 'typed' and new.deleted_at is null
     and (tg_op = 'INSERT' or new.category_id is distinct from old.category_id or old.deleted_at is not null) then
    raise exception using errcode = 'P0001', message = 'achievement.category_typed', detail = c.code;
  end if;
  -- V591: who marked it as not counting is kept, and only they or someone with Full on KPIs count it again, Undo included
  if tg_op = 'UPDATE' and new.counts_for_kpi and not old.counts_for_kpi
     and authz.me() is not null and not perf.may_count_again(authz.me(), old.kpi_off_by) then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', 'kpis', 'level', 'full')::text;
  end if;
  new.kpi_off_by := case when new.counts_for_kpi then null
                         when tg_op = 'UPDATE' and not old.counts_for_kpi then old.kpi_off_by
                         else coalesce(new.kpi_off_by, authz.me()) end;
  new.plan_id := pl;
  -- kept by the guard, not generated, so that undo can write a row back whole (QA-513)
  new.draft := new.happened_on is null;
  if tg_op = 'UPDATE' and new.number is distinct from old.number then
    raise exception using errcode = 'P0001', message = 'achievement.number_fixed';
  end if;
  if new.deal_value is not null and not c.has_deal_value then
    raise exception using errcode = 'P0001', message = 'achievement.no_deal_value', detail = c.code;
  end if;
  if new.owner_id is null and not perf.is_past(new.origin, new.happened_on) then
    raise exception using errcode = 'P0001', message = 'achievement.owner_required';
  end if;
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not perf.person_ok(new.owner_id) then
    raise exception using errcode = 'P0001', message = 'person.unavailable', detail = new.owner_id::text;
  end if;
  return new;
end
$$;

create or replace function perf.achievement_log(p_values jsonb, p_refs jsonb default null, p_participants uuid[] default null)
  returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'own');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  refs jsonb := coalesce(p_refs, '[]'::jsonb);
  k text;
  owner uuid := coalesce(nullif(v ->> 'owner_id', '')::uuid, me);
  day date := nullif(v ->> 'happened_on', '')::date;
  yr int;
  dept uuid;
  pl uuid;
  c perf.achievement_category;
  pid uuid := nullif(v ->> 'partner_id', '')::uuid;
  rep uuid := nullif(v ->> 'repeat_of', '')::uuid;
  v_task_id uuid := nullif(v ->> 'source_task_id', '')::uuid;
  side text := nullif(v ->> 'side', '');
  prospect boolean;
  counts boolean := coalesce((v ->> 'counts_for_kpi')::boolean, true);
  aid uuid := gen_random_uuid();
  num text;
  sid uuid;
  req uuid;
  r jsonb;
  pp uuid;
  what text;
begin
  if pg_catalog.jsonb_typeof(v) <> 'object' or pg_catalog.jsonb_typeof(refs) <> 'array' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  for k in select pg_catalog.jsonb_object_keys(v) loop
    if k not in ('category', 'title', 'notes', 'happened_on', 'partner_id', 'count', 'deal_value', 'owner_id',
                 'use_as_example', 'before_value', 'after_value', 'repeat_of', 'side', 'source_task_id',
                 'counts_for_kpi', 'kpi_reason', 'impact') then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = k;
    end if;
  end loop;
  if owner is distinct from me and authz.level_of(me, 'kpis') < 'full' then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', 'kpis', 'level', 'full')::text;
  end if;
  if day > core.riyadh_today() then
    raise exception using errcode = 'P0001', message = 'common.date_in_future';
  end if;
  select p.department_id into dept from core.person p where p.id = owner;
  if dept is null or not perf.sees_department(me, dept) then
    raise exception using errcode = 'P0002', message = 'common.not_found', detail = 'core.person';
  end if;
  yr := pg_catalog.date_part('year', coalesce(day, core.riyadh_today()))::int;
  pl := perf.plan_of(dept, yr);
  if pl is null then
    raise exception using errcode = 'P0001', message = 'achievement.no_plan', detail = yr::text;
  end if;
  c := perf.category_in(pl, v ->> 'category');
  if c.id is null then
    raise exception using errcode = 'P0002', message = 'list.unknown_value', detail = coalesce(v ->> 'category', '');
  end if;
  if pid is not null and not authz.can_see_as(me, 'partner.partner', pid) then
    raise exception using errcode = 'P0002', message = 'common.not_found', detail = 'partner.partner';
  end if;
  -- Phase 1: the task an achievement came from must be a live task the logger sees.
  if v_task_id is not null and not exists (
       select 1 from work.task x where x.id = v_task_id and x.deleted_at is null
         and work.row_level('work.task', v_task_id, me) >= 'view') then
    raise exception using errcode = 'P0002', message = 'common.not_found', detail = 'work.task';
  end if;
  -- C-perf (13 Nov): below Full on KPIs, it must also be one of the logger's own tasks — its owner, its creator or a
  -- helper (work.task_owners). A colleague's task linked by anyone who could see it counted as logged, so the task's
  -- own people lost its Log achievement strip and menu. Full (a manager logging for someone) keeps any task it sees.
  if v_task_id is not null and authz.level_of(me, 'kpis') < 'full'
     and not exists (select 1 from work.task_owners(v_task_id) o where o = me) then
    raise exception using errcode = 'P0001', message = 'achievement.task_not_yours';
  end if;
  -- V521: an MoU with an organisation names the side it was signed with.
  prospect := perf.category_sets_prospect(c.id);
  if side is not null and side not in ('client', 'supplier_partner') then
    raise exception using errcode = 'P0001', message = 'achievement.side_required';
  end if;
  if prospect and pid is not null and side is null then
    raise exception using errcode = 'P0001', message = 'achievement.side_required';
  end if;
  -- V531: "This is a new one" names the earlier achievement it repeats — one the person sees, same organisation and code.
  if rep is not null and not exists (
       select 1 from perf.achievement e join perf.achievement_category ec on ec.id = e.category_id
       where e.id = rep and e.deleted_at is null and e.partner_id is not distinct from pid and ec.code = c.code
         and perf.sees_department(me, e.department_id)) then
    raise exception using errcode = 'P0001', message = 'achievement.repeat_invalid';
  end if;
  if c.required_ref_system_id is not null and not exists (
       select 1 from pg_catalog.jsonb_array_elements(refs) x join work.ref_system s on s.key = x ->> 'system'
       where s.id = c.required_ref_system_id and nullif(pg_catalog.btrim(x ->> 'value'), '') is not null) then
    raise exception using errcode = 'P0001', message = 'achievement.ref_required',
      detail = (select s.key from work.ref_system s where s.id = c.required_ref_system_id);
  end if;
  req := audit.begin('ui', 'achievement.logged', pg_catalog.jsonb_build_object('category', c.code));
  perform audit.happened(day);
  num := perf.number_for(yr);
  if prospect and day is not null then
    sid := perf.mou_prospect(aid, num, pid, side, day);
  end if;
  begin
    insert into perf.achievement (id, number, plan_id, department_id, category_id, partner_id, title, notes, count,
                                  before_value, after_value, deal_value, happened_on, owner_id, use_as_example, origin,
                                  repeat_of, source_task_id, mou_side, mou_status_id, counts_for_kpi, kpi_reason, impact_id)
    values (aid, num, pl, dept, c.id, pid, pg_catalog.btrim(v ->> 'title'),
            nullif(pg_catalog.btrim(v ->> 'notes'), ''), coalesce((v ->> 'count')::int, 1),
            (v ->> 'before_value')::numeric, (v ->> 'after_value')::numeric, (v ->> 'deal_value')::numeric, day, owner,
            coalesce((v ->> 'use_as_example')::boolean, false), 'person', rep, v_task_id,
            case when prospect then side end, sid, counts,
            case when not counts then nullif(pg_catalog.btrim(v ->> 'kpi_reason'), '') end,
            perf.impact_pick(v ->> 'impact', null));
  exception when check_violation or not_null_violation then
    get stacked diagnostics what = constraint_name;
    raise exception using errcode = 'P0001', message = perf.achievement_refused(coalesce(what, 'achievement_title_check'));
  end;
  for r in select x from pg_catalog.jsonb_array_elements(refs) x loop
    perform perf.ref_insert(aid, r ->> 'system', r ->> 'value', r ->> 'url');
  end loop;
  foreach pp in array coalesce(p_participants, '{}') loop
    continue when pp = owner;
    insert into perf.achievement_participant (achievement_id, person_id) values (aid, pp) on conflict do nothing;
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', aid, 'version', 1, 'request_id', req,
                                       'number', (select a.number from perf.achievement a where a.id = aid));
end
$$;

create or replace function perf.achievement_update(p_id uuid, p_values jsonb, p_version int, p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  a perf.achievement := perf.achievement_editable(p_id);
  v jsonb := coalesce(p_values, '{}'::jsonb);
  k text;
  cat uuid := a.category_id;
  pid uuid := a.partner_id;
  day date := a.happened_on;
  side text := a.mou_side;
  prospect boolean;
  counts boolean := case when v ? 'counts_for_kpi' then coalesce((v ->> 'counts_for_kpi')::boolean, true) else a.counts_for_kpi end;
  was_ready boolean;
  sid uuid;
  req uuid;
  what text;
begin
  if pg_catalog.jsonb_typeof(v) <> 'object' or v = '{}'::jsonb then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  for k in select pg_catalog.jsonb_object_keys(v) loop
    if k not in ('category', 'title', 'notes', 'happened_on', 'partner_id', 'count', 'deal_value', 'use_as_example',
                 'before_value', 'after_value', 'side', 'counts_for_kpi', 'kpi_reason', 'impact') then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = k;
    end if;
  end loop;
  if not perf.is_own(me, a) and nullif(pg_catalog.btrim(p_reason), '') is null then
    raise exception using errcode = 'P0001', message = 'common.reason_required';
  end if;
  perform core.check_version('perf.achievement', p_id, p_version,
    array(select case x when 'category' then 'category_id' when 'side' then 'mou_side' when 'impact' then 'impact_id' else x end
          from pg_catalog.jsonb_object_keys(v) x));
  if v ? 'happened_on' then
    day := nullif(v ->> 'happened_on', '')::date;
    if day > core.riyadh_today() then
      raise exception using errcode = 'P0001', message = 'common.date_in_future';
    end if;
    if day is null and a.happened_on is not null then
      raise exception using errcode = 'P0001', message = 'achievement.date_required';
    end if;
  end if;
  if v ? 'category' then
    cat := (perf.category_in(a.plan_id, v ->> 'category')).id;
    if cat is null then
      raise exception using errcode = 'P0002', message = 'list.unknown_value', detail = coalesce(v ->> 'category', '');
    end if;
  end if;
  if v ? 'partner_id' then
    pid := nullif(v ->> 'partner_id', '')::uuid;
    if pid is not null and not authz.can_see_as(me, 'partner.partner', pid) then
      raise exception using errcode = 'P0002', message = 'common.not_found', detail = 'partner.partner';
    end if;
  end if;
  -- V521: an MoU with an organisation names its side.
  if v ? 'side' then
    side := nullif(v ->> 'side', '');
    if side is not null and side not in ('client', 'supplier_partner') then
      raise exception using errcode = 'P0001', message = 'achievement.side_required';
    end if;
  end if;
  was_ready := perf.category_sets_prospect(a.category_id) and a.partner_id is not null and a.mou_side is not null
               and a.happened_on is not null;
  prospect := perf.category_sets_prospect(cat);
  if not prospect then
    side := null;
  elsif pid is not null and side is null and (v ? 'category' or v ? 'partner_id' or v ? 'side') and a.origin <> 'backfill' then
    raise exception using errcode = 'P0001', message = 'achievement.side_required';
  end if;
  req := audit.begin('ui', 'achievement.changed', null, nullif(pg_catalog.btrim(p_reason), ''));
  perform perf.quiet_if_past(array[p_id]);
  if prospect and not was_ready and a.mou_status_id is null and a.origin <> 'backfill'
     and pid is not null and side is not null and day is not null then
    sid := perf.mou_prospect(p_id, a.number, pid, side, day);
  end if;
  begin
    update perf.achievement x set
      category_id = cat,
      partner_id = pid,
      happened_on = day,
      title = case when v ? 'title' then pg_catalog.btrim(v ->> 'title') else x.title end,
      notes = case when v ? 'notes' then nullif(pg_catalog.btrim(v ->> 'notes'), '') else x.notes end,
      count = case when v ? 'count' then (v ->> 'count')::int else x.count end,
      deal_value = case when v ? 'deal_value' then (v ->> 'deal_value')::numeric else x.deal_value end,
      value_report_kind = case when v ? 'deal_value' then null else x.value_report_kind end,
      value_report_period = case when v ? 'deal_value' then null else x.value_report_period end,
      use_as_example = case when v ? 'use_as_example' then coalesce((v ->> 'use_as_example')::boolean, false)
                            else x.use_as_example end,
      before_value = case when v ? 'before_value' then (v ->> 'before_value')::numeric else x.before_value end,
      after_value = case when v ? 'after_value' then (v ->> 'after_value')::numeric else x.after_value end,
      counts_for_kpi = counts,
      kpi_reason = case when counts then null
                        when v ? 'kpi_reason' then nullif(pg_catalog.btrim(v ->> 'kpi_reason'), '') else x.kpi_reason end,
      impact_id = case when v ? 'impact' then perf.impact_pick(v ->> 'impact', x.impact_id) else x.impact_id end,
      mou_side = side,
      mou_status_id = coalesce(sid, x.mou_status_id)
    where x.id = p_id;
  exception when check_violation or not_null_violation then
    get stacked diagnostics what = constraint_name;
    raise exception using errcode = 'P0001', message = perf.achievement_refused(coalesce(what, 'achievement_title_check'));
  end;
  -- Re-filed under a category that needs a reference, live work brings it first (V99).
  if exists (select 1 from perf.achievement y join perf.achievement_category c on c.id = y.category_id
             where y.id = p_id and y.origin <> 'backfill' and c.required_ref_system_id is not null
               and not exists (select 1 from perf.achievement_ref r where r.achievement_id = y.id
                               and r.system_id = c.required_ref_system_id and r.deleted_at is null)) then
    raise exception using errcode = 'P0001', message = 'achievement.ref_required',
      detail = (select s.key from perf.achievement y join perf.achievement_category c on c.id = y.category_id
                join work.ref_system s on s.id = c.required_ref_system_id where y.id = p_id);
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'version', (select x.version from perf.achievement x where x.id = p_id),
                                       'request_id', req);
end
$$;

create or replace function perf.achievement_row(a perf.achievement, p_reader uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'id', a.id, 'number', a.number, 'plan_id', a.plan_id, 'year', p.year, 'department_id', a.department_id,
    'repeat_of', a.repeat_of, 'repeat_of_number', (select e.number from perf.achievement e where e.id = a.repeat_of),
    'mou_side', a.mou_side,
    'category', c.code, 'category_en', c.name_en, 'category_ar', c.name_ar, 'parent_category', pc.code,
    'has_deal_value', c.has_deal_value, 'title', a.title, 'count', a.count, 'deal_value', a.deal_value,
    'value_report_kind', a.value_report_kind, 'value_report_period', a.value_report_period,
    'partner_id', a.partner_id, 'owner_id', a.owner_id, 'happened_on', a.happened_on, 'logged_at', a.logged_at,
    'origin', a.origin, 'source_kind', a.source_kind, 'source_period', a.source_period,
    'source_task_id', a.source_task_id,
    'source_task_number', case when a.source_task_id is null then null
      when work.row_level('work.task', a.source_task_id, p_reader) >= 'view'
      then (select t.number from work.task t where t.id = a.source_task_id) end,
    'counts_for_kpi', a.counts_for_kpi, 'kpi_reason', a.kpi_reason,
    'may_count', a.counts_for_kpi or perf.may_count_again(p_reader, a.kpi_off_by),
    'impact', i.key, 'impact_en', i.name_en, 'impact_ar', i.name_ar,
    'date_from_report', a.date_from_report, 'use_as_example', a.use_as_example, 'version', a.version,
    'line_en', perf.line_of(a.id, 'en'), 'line_ar', perf.line_of(a.id, 'ar'),
    'can_edit', perf.can_edit(p_reader, a),
    'participants', coalesce((select pg_catalog.jsonb_agg(x.person_id order by x.created_at, x.person_id)
                              from perf.achievement_participant x where x.achievement_id = a.id and x.deleted_at is null),
                             '[]'::jsonb)
  ) || perf.achievement_flags(a)
  from perf.plan p
  join perf.achievement_category c on c.id = a.category_id
  left join perf.achievement_category pc on pc.id = c.parent_id
  left join perf.impact_level i on i.id = a.impact_id
  where p.id = a.plan_id
$$;

-- ================================================================ the readers of a KPI's actual
-- Every one of them leaves out what does not count, by the same test: KPI pace, the plan's targets, the Overview, a
-- numbered report, and My KPIs with the appraisal's evidence.
create or replace function perf.kpi_pace(p_month date DEFAULT NULL::date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
  today date := core.riyadh_today();
  m date := pg_catalog.date_trunc('month', coalesce(p_month, today)::timestamp)::date;
  m_end date := (m + interval '1 month' - interval '1 day')::date;
  total int := perf.working_days(m, m_end);
  passed int := case when today < m then 0 else perf.working_days(m, least(today, m_end)) end;
  share numeric := case when total > 0 then passed::numeric / total else 0 end;
  rows jsonb;
  hidden int;
begin
  with ach as (
    select a.plan_id, a.category_id, ac.parent_id, a.happened_on, a.deal_value,
           coalesce(a.project_id, tk.project_id) as project_id
    from perf.achievement a
    join perf.achievement_category ac on ac.id = a.category_id
    left join work.task tk on tk.id = a.source_task_id and tk.deleted_at is null
    where a.deleted_at is null and not a.draft and a.counts_for_kpi and a.happened_on >= m and a.happened_on <= m_end
  ),
  tgt as (
    select t.id, t.plan_id, t.category_id, t.target_count, t.target_value, c.code, c.name_en, c.name_ar, c.sort,
           c.kpi_source, c.kpi_unit, c.kpi_direction, p.department_id, d.name_en as department_en, d.name_ar as department_ar
    from perf.target t
    join perf.plan p on p.id = t.plan_id and p.deleted_at is null and p.status <> 'draft'
    join perf.achievement_category c on c.id = t.category_id and c.scope <> 'personal' and not c.kpi_hidden
    join core.department d on d.id = p.department_id
    where t.deleted_at is null and t.month = m and perf.sees_department(me, p.department_id)
  ),
  kpi as (
    select t.*, x.measure, x.target,
           (select case x.measure when 'count' then pg_catalog.count(*)::numeric
                                  else coalesce(pg_catalog.sum(a.deal_value), 0) end
            from ach a
            where a.plan_id = t.plan_id and (a.category_id = t.category_id or a.parent_id = t.category_id)) as actual
    from tgt t
    cross join lateral (
      select 'count'::text as measure, t.target_count::numeric as target
      where t.kpi_source = 'counted' and (t.target_count > 0 or t.target_value is null)
      union all
      select case t.kpi_source when 'typed' then 'typed' else 'value' end, t.target_value where t.target_value is not null
    ) x
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', k.id::text || ':' || k.measure, 'target_id', k.id, 'plan_id', k.plan_id, 'category_id', k.category_id,
      'code', k.code, 'name_en', k.name_en, 'name_ar', k.name_ar, 'measure', k.measure,
      'department_id', k.department_id, 'department_en', k.department_en, 'department_ar', k.department_ar,
      'target', k.target, 'actual', case k.measure when 'typed' then f.actual else k.actual end,
      'pace', case k.measure when 'typed' then f.pace else perf.pace_pct(k.actual, k.target, share) end,
      'status', case k.measure when 'typed' then f.status
                               else perf.pace_status(perf.pace_pct(k.actual, k.target, share), k.target, share) end,
      'unit', case k.measure when 'typed' then k.kpi_unit end,
      'direction', case k.measure when 'typed' then k.kpi_direction end,
      'result', case when k.measure = 'typed' then (
        select pg_catalog.jsonb_build_object('id', r.id, 'version', r.version, 'value', r.value, 'as_of', r.as_of,
                                             'final', r.figure_state = 'final', 'note', r.note)
        from perf.kpi_reading r where r.category_id = k.category_id and r.month = m and r.deleted_at is null) end,
      'can_type', k.measure = 'typed' and m <= today and perf.may_type_result(me, k.plan_id, k.category_id),
      'reason_needed', k.measure = 'typed' and perf.kpi_result_needs_reason(k.plan_id, m),
      'responsible', (
        select pg_catalog.jsonb_build_object(
          'id', x.id, 'full_name_en', x.full_name_en, 'full_name_ar', x.full_name_ar, 'nickname_en', x.nickname_en,
          'display_name_en', pr.display_name_en, 'display_name_ar', pr.display_name_ar)
        from perf.kpi_responsible r
        join core.person x on x.id = r.person_id
        left join core.person_profile pr on pr.person_id = x.id
        where r.plan_id = k.plan_id and r.category_id = k.category_id and r.deleted_at is null),
      'daily', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('day', g.day, 'value', g.value) order by g.day)
        from (select a.happened_on as day,
                     case k.measure when 'count' then pg_catalog.count(*)::numeric
                                    else coalesce(pg_catalog.sum(a.deal_value), 0) end as value
              from ach a
              where k.measure <> 'typed' and a.plan_id = k.plan_id and (a.category_id = k.category_id or a.parent_id = k.category_id)
              group by a.happened_on) g), '[]'::jsonb),
      'initiatives', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', g.id, 'name', g.name, 'count', g.n)
                                    order by g.n desc, g.name)
        from (select pj.id, pj.name, pg_catalog.count(*)::int as n
              from ach a
              join work.project pj on pj.id = a.project_id and pj.deleted_at is null
              where k.measure <> 'typed' and a.plan_id = k.plan_id and (a.category_id = k.category_id or a.parent_id = k.category_id)
                and work.sees_department(me, pj.department_id)
              group by pj.id, pj.name) g), '[]'::jsonb))
      order by k.department_en, k.sort, k.code, k.measure), '[]'::jsonb)
  into rows
  from kpi k
  left join lateral perf.typed_figure(array[k.category_id], m, m) f on k.measure = 'typed';

  -- the month's targets that sit in a draft plan: not KPIs yet, and said so on the page
  select pg_catalog.count(*)::int into hidden
  from perf.target t
  join perf.plan p on p.id = t.plan_id and p.deleted_at is null and p.status = 'draft'
  join perf.achievement_category c on c.id = t.category_id and c.scope <> 'personal'
  where t.deleted_at is null and t.month = m and perf.sees_department(me, p.department_id);

  return pg_catalog.jsonb_build_object(
    'month', m, 'today', today, 'working_days', total, 'days_passed', passed, 'share', pg_catalog.round(share, 4),
    'bands', perf.pace_bands(),
    'years', (select pg_catalog.jsonb_agg(pg_catalog.date_part('year', today)::int - b order by b desc)
              from pg_catalog.generate_series(0, (core.setting_at('perf.years_back', null, today) ->> 'kpis')::int) b),
    'can_edit', authz.level('settings.performance') = 'full',
    'can_see_projects', authz.level('projects') <> 'none',
    'draft_hidden', hidden,
    'days', (
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'day', d::date, 'working', not core.is_weekend(d::date),
        'share', case when total > 0 then pg_catalog.round(perf.working_days(m, d::date)::numeric / total, 4) else 0 end)
        order by d)
      from pg_catalog.generate_series(m::timestamp, m_end::timestamp, interval '1 day') d),
    'counts', pg_catalog.jsonb_build_object(
      'on_track', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(rows) r where r ->> 'status' = 'on_track'),
      'at_risk', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(rows) r where r ->> 'status' = 'at_risk'),
      'behind', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(rows) r where r ->> 'status' = 'behind')),
    'rows', rows);
end
$$;

create or replace function perf.targets(p_plan uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'view');
begin
  if p_plan is null or not exists (select 1 from perf.plan p where p.id = p_plan and p.deleted_at is null
                                   and perf.sees_department(me, p.department_id)) then
    return '[]'::jsonb;
  end if;
  return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', t.id, 'plan_id', t.plan_id, 'category_id', t.category_id, 'category_code', c.code,
      'category_name_en', c.name_en, 'category_name_ar', c.name_ar, 'month', t.month,
      'target_count', t.target_count, 'target_value', t.target_value,
      'achieved_count', (select pg_catalog.count(*)::int from perf.achievement a
                         join perf.achievement_category ac on ac.id = a.category_id
                         where a.plan_id = t.plan_id and (a.category_id = t.category_id or ac.parent_id = t.category_id)
                           and a.deleted_at is null
                           and not a.draft and a.counts_for_kpi and a.happened_on >= t.month
                           and a.happened_on < (t.month + pg_catalog.make_interval(months => 1))::date),
      'typed_value', (select r.value from perf.kpi_reading r
                      where r.category_id = t.category_id and r.month = t.month and r.deleted_at is null),
      'achieved_value', (select coalesce(pg_catalog.sum(a.deal_value), 0) from perf.achievement a
                         join perf.achievement_category ac on ac.id = a.category_id
                         where a.plan_id = t.plan_id and (a.category_id = t.category_id or ac.parent_id = t.category_id)
                           and a.deleted_at is null
                           and not a.draft and a.counts_for_kpi and a.happened_on >= t.month
                           and a.happened_on < (t.month + pg_catalog.make_interval(months => 1))::date),
      'version', t.version)
      order by t.month, c.sort, c.code)
    from perf.target t
    join perf.achievement_category c on c.id = t.category_id
    where t.plan_id = p_plan and t.deleted_at is null), '[]'::jsonb);
end
$$;

create or replace function overview.kpi_quarter(p_year int, p_quarter int) returns jsonb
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
    select g.plan_id, g.category_id, c.name_en, c.name_ar, c.sort, c.code, c.kpi_unit, d.name_en as department_en,
           x.measure, pg_catalog.sum(x.target) as target, pg_catalog.sum(x.target * month.share) as due
    from perf.target g
    join month on month.m = g.month
    join perf.plan p on p.id = g.plan_id and p.deleted_at is null and p.status <> 'draft'
    join perf.achievement_category c on c.id = g.category_id and c.scope <> 'personal' and not c.kpi_hidden
    join core.department d on d.id = p.department_id
    cross join lateral (
      select 'count'::text as measure, g.target_count::numeric as target
      where c.kpi_source = 'counted' and (g.target_count > 0 or g.target_value is null)
      union all
      select case c.kpi_source when 'typed' then 'typed' else 'value' end, g.target_value where g.target_value is not null) x
    where g.deleted_at is null and perf.sees_department(me, p.department_id)
    group by g.plan_id, g.category_id, c.name_en, c.name_ar, c.sort, c.code, c.kpi_unit, d.name_en, x.measure
  ), v as (
    select k.*, case when k.target > 0 then k.due / k.target end as share,
           (select case k.measure when 'count' then pg_catalog.count(*)::numeric
                                  else coalesce(pg_catalog.sum(a.deal_value), 0) end
            from perf.achievement a join perf.achievement_category ac on ac.id = a.category_id
            where a.deleted_at is null and not a.draft and a.counts_for_kpi and a.plan_id = k.plan_id and a.happened_on between f and t
              and (a.category_id = k.category_id or ac.parent_id = k.category_id)) as actual
    from k
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', v.plan_id::text || ':' || v.category_id::text || ':' || v.measure, 'name_en', v.name_en,
      'name_ar', v.name_ar, 'measure', v.measure,
      'unit', case v.measure when 'typed' then v.kpi_unit end, 'measured', w.measured, 'months', w.months, 'provisional', w.provisional,
      'target', case v.measure when 'typed' then w.target else v.target end,
      'actual', case v.measure when 'typed' then w.actual else v.actual end,
      'pace', case v.measure when 'typed' then w.pace else perf.pace_pct(v.actual, v.target, v.share) end,
      'status', case v.measure when 'typed' then w.status
                               else perf.pace_status(perf.pace_pct(v.actual, v.target, v.share), v.target, v.share) end)
      order by v.department_en, v.sort, v.code, v.measure), '[]'::jsonb)
  into out_rows from v
  left join lateral perf.typed_figure(array[v.category_id], f, t) w on v.measure = 'typed';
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

create or replace function report.kpi_rows(p_department uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with today as (select core.riyadh_today() as d), month as (
    select m::date as m,
           case when today.d < m::date then 0
                else perf.working_days(m::date, least(today.d, (m + interval '1 month' - interval '1 day')::date))::numeric
                     / nullif(perf.working_days(m::date, (m + interval '1 month' - interval '1 day')::date), 0) end as share
    from today, pg_catalog.generate_series(p_from::timestamp, p_to::timestamp, interval '1 month') m
  ), k as (
    select c.code, x.measure, pg_catalog.max(c.name_en) as name_en, pg_catalog.max(c.name_ar) as name_ar,
           (pg_catalog.array_agg(c.kpi_unit order by p.year desc))[1] as kpi_unit, pg_catalog.min(c.sort) as sort, pg_catalog.sum(x.target) as target, pg_catalog.sum(x.target * month.share) as due,
           (pg_catalog.array_agg(q.person_id order by p.year desc) filter (where q.person_id is not null))[1] as person_id,
           pg_catalog.array_agg(distinct g.category_id) as categories
    from perf.target g
    join month on month.m = g.month
    join perf.plan p on p.id = g.plan_id and p.deleted_at is null and p.status <> 'draft' and p.department_id = p_department
    join perf.achievement_category c on c.id = g.category_id and c.scope <> 'personal' and not c.kpi_hidden
    left join perf.kpi_responsible q on q.plan_id = p.id and q.category_id = c.id and q.deleted_at is null
    cross join lateral (
      select 'count'::text as measure, g.target_count::numeric as target
      where c.kpi_source = 'counted' and (g.target_count > 0 or g.target_value is null)
      union all
      select case c.kpi_source when 'typed' then 'typed' else 'value' end, g.target_value where g.target_value is not null) x
    where g.deleted_at is null
    group by c.code, x.measure
  ), v as (
    select k.*, case when k.target > 0 then k.due / k.target end as share,
           (select case k.measure when 'count' then pg_catalog.count(*)::numeric else coalesce(pg_catalog.sum(a.deal_value), 0) end
            from perf.achievement a join perf.achievement_category ac on ac.id = a.category_id
            where a.deleted_at is null and not a.draft and a.counts_for_kpi and a.department_id = p_department and a.happened_on between p_from and p_to
              and (a.category_id = any (k.categories) or ac.parent_id = any (k.categories))) as actual
    from k
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'code', v.code, 'measure', v.measure, 'name_en', v.name_en, 'name_ar', v.name_ar, 'person_id', v.person_id,
      'unit', case v.measure when 'typed' then v.kpi_unit end, 'measured', w.measured, 'months', w.months, 'provisional', w.provisional,
      'target', case v.measure when 'typed' then w.target else v.target end,
      'actual', case v.measure when 'typed' then w.actual else v.actual end,
      'pace', case v.measure when 'typed' then w.pace else perf.pace_pct(v.actual, v.target, v.share) end,
      'status', case v.measure when 'typed' then w.status
                               else perf.pace_status(perf.pace_pct(v.actual, v.target, v.share), v.target, v.share) end)
      order by v.sort, v.code, v.measure), '[]'::jsonb)
  from v left join lateral perf.typed_figure(v.categories, p_from, p_to) w on v.measure = 'typed'
$$;

create or replace function perf.appraisal_evidence(p_person uuid DEFAULT NULL::uuid, p_cycle date DEFAULT NULL::date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  who uuid := coalesce(p_person, me);
  today date := core.riyadh_today();
  c_start date := perf.appraisal_cycle_start(coalesce(p_cycle, today));
  c_end date := perf.appraisal_end_of(pg_catalog.date_part('year', c_start)::int);
  back int := (core.setting_at('perf.years_back', null, today) ->> 'appraisal')::int;
  per core.person;
  achs jsonb;
  kpis jsonb;
  people jsonb;
begin
  select * into per from core.person p where p.id = who and p.deleted_at is null;
  -- V96: the person, their direct manager, and an admin — everyone else is told there is no such person
  if per.id is null or not (who = me or authz.reports_to(who) or authz.is_admin()) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;

  with a as (
    select x.*, c.code as cat_code, c.name_en as cat_en, c.name_ar as cat_ar, c.parent_id as cat_parent,
           c.scope as cat_scope, c.appraisal_section_code as section, perf.achievement_flags(x) as fl, perf.sees_achievement(me, x) as visible,
           coalesce(x.happened_on, (x.logged_at at time zone 'Asia/Riyadh')::date) as day
    from perf.achievement x
    join perf.achievement_category c on c.id = x.category_id
    where x.deleted_at is null and x.owner_id = who
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', a.id, 'number', a.number, 'title', a.title, 'happened_on', a.happened_on, 'day', a.day,
      'category_id', a.category_id, 'category_code', a.cat_code, 'category_en', a.cat_en, 'category_ar', a.cat_ar,
      'scope', a.cat_scope, 'section', a.section, 'deal_value', a.deal_value,
      'undated', a.draft, 'no_evidence', (a.fl ->> 'no_evidence')::boolean,
      'counted', not a.draft and not (a.fl ->> 'no_evidence')::boolean,
      'linkable', a.visible)
      order by a.day desc, a.number desc), '[]'::jsonb)
  into achs
  from a
  where a.day between c_start and c_end;

  -- the department's KPIs in this cycle (a plan in force or closed), with the person's own counted share
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'category_id', k.category_id, 'code', k.code, 'name_en', k.name_en, 'name_ar', k.name_ar, 'year', k.year,
      'unit', case k.kpi_source when 'typed' then k.kpi_unit end,
      'target', case k.kpi_source when 'typed' then f.target else k.target end,
      'actual', case k.kpi_source when 'typed' then f.actual else k.actual end,
      'mine', case k.kpi_source when 'counted' then k.mine end) order by k.sort, k.code), '[]'::jsonb)
  into kpis
  from (
    select t.category_id, c.code, c.name_en, c.name_ar, c.sort, c.kpi_source, c.kpi_unit, p.year,
           pg_catalog.sum(t.target_count)::int as target,
           (select pg_catalog.count(*)::int from perf.achievement x
            join perf.achievement_category xc on xc.id = x.category_id
            where x.deleted_at is null and not x.draft and x.counts_for_kpi and x.plan_id = t.plan_id
              and (x.category_id = t.category_id or xc.parent_id = t.category_id)
              and x.happened_on between c_start and c_end) as actual,
           (select pg_catalog.count(*)::int from perf.achievement x
            join perf.achievement_category xc on xc.id = x.category_id
            where x.deleted_at is null and not x.draft and x.counts_for_kpi and x.owner_id = who and x.plan_id = t.plan_id
              and (x.category_id = t.category_id or xc.parent_id = t.category_id)
              and x.happened_on between c_start and c_end
              and (x.source_kind is not null
                   or exists (select 1 from perf.achievement_ref r where r.achievement_id = x.id and r.deleted_at is null)
                   or exists (select 1 from core.file_link f where f.entity_table = 'perf.achievement'
                              and f.entity_id = x.id and f.deleted_at is null))) as mine
    from perf.target t
    join perf.plan p on p.id = t.plan_id and p.deleted_at is null and p.status <> 'draft'
    join perf.achievement_category c on c.id = t.category_id and c.scope <> 'personal'
    where t.deleted_at is null and t.month between c_start and c_end and p.department_id = per.department_id
    group by t.plan_id, t.category_id, c.code, c.name_en, c.name_ar, c.sort, c.kpi_source, c.kpi_unit, p.year
  ) k left join lateral perf.typed_figure(array[k.category_id], c_start, c_end) f on k.kpi_source = 'typed';

  -- who this reader may look at: themselves, their direct reports, and — for an admin — every live staff person
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'full_name_en', x.full_name_en,
      'full_name_ar', x.full_name_ar, 'me', x.id = me) order by (x.id = me) desc, x.full_name_en), '[]'::jsonb)
  into people
  from core.person x
  where x.deleted_at is null and x.active and x.kind = 'staff'
    and (x.id = me or x.manager_id = me or authz.is_admin());

  return pg_catalog.jsonb_build_object(
    'person', pg_catalog.jsonb_build_object('id', per.id, 'full_name_en', per.full_name_en,
      'full_name_ar', per.full_name_ar, 'job_title_en', per.job_title_en, 'job_title_ar', per.job_title_ar,
      'department_id', per.department_id, 'me', per.id = me),
    'cycle', pg_catalog.jsonb_build_object('start', c_start, 'end', c_end,
      'label', perf.appraisal_label(c_start)),
    'cycles', (select pg_catalog.jsonb_agg(perf.appraisal_start_of(
                 pg_catalog.date_part('year', perf.appraisal_cycle_start(today))::int - b) order by b)
               from pg_catalog.generate_series(0, back) b),
    'totals', pg_catalog.jsonb_build_object(
      'all', pg_catalog.jsonb_array_length(achs),
      'counted', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(achs) e where (e ->> 'counted')::boolean),
      'undated', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(achs) e where (e ->> 'undated')::boolean),
      'no_evidence', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(achs) e
                      where (e ->> 'no_evidence')::boolean and not (e ->> 'undated')::boolean),
      'deal_value', (select coalesce(pg_catalog.sum((e ->> 'deal_value')::numeric), 0) from pg_catalog.jsonb_array_elements(achs) e
                     where (e ->> 'counted')::boolean)),
    'achievements', achs, 'kpis', kpis, 'people', people);
end
$$;
