-- Landing 93 — a locked appraisal keeps the whole of its result (V753).
--
-- The final % and the grade were stored at the lock; the scores of the sections and items, and the evidence list of the
-- HR file, were worked out again on every read, from a points table, dates and a pass mark an admin could still change.
-- Forward-only (V103); no row is written by this file.
--
--   stored    at the lock: both columns as scored, the grade bands and the HR file's evidence list. Every read of a
--             locked appraisal takes them from there. One locked before this file has none stored and is read as before.
--   refused   by any road, Undo included: a change to the name, dates or pass mark of a cycle with a locked appraisal,
--             and to a points table such a cycle is scored by. Whether the cycle takes new appraisals may still change.
--             Grade bands belong to no cycle: a change is for what is not locked yet (V668).
alter table appraisal.appraisal add column result_locked jsonb;

create function appraisal.hr_evidence(a appraisal.appraisal) returns text
language sql stable security definer set search_path = ''
as $$
  select case when a.step = 'locked' and a.result_locked ? 'hr_evidence' then a.result_locked ->> 'hr_evidence' else (
    select coalesce(pg_catalog.string_agg(x.happened_on::text || ' · ' || x.title || ' · ' || x.number, E'\n' order by x.happened_on, x.number), '')
    from perf.achievement x
    join appraisal.cycle c on c.id = a.cycle_id
    where x.deleted_at is null and x.owner_id = a.person_id and not x.draft
      and x.happened_on between c.starts_on and c.ends_on
      and not (perf.achievement_flags(x) ->> 'no_evidence')::boolean) end
$$;
revoke all on function appraisal.hr_evidence(appraisal.appraisal) from public;

create or replace function appraisal.compute(p_appraisal uuid, p_column text) returns jsonb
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
  if a.step = 'locked' and a.result_locked ? p_column then
    return a.result_locked -> p_column;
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
      'acknowledge', mine and a.step = 'calibration',
      'lock', leads and a.step = 'acknowledged'));
end
$$;

create or replace function appraisal.hr_export(p_cycle uuid, p_person uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
begin
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'hr_number', p.hr_number, 'name_en', p.full_name_en, 'name_ar', p.full_name_ar, 'cycle', c.name,
      'sections', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code', n ->> 'code', 'title_en', n ->> 'title_en',
                                     'pct', n -> 'pct') order by ord), '[]'::jsonb)
                   from pg_catalog.jsonb_array_elements(appraisal.compute(a.id, 'manager') -> 'nodes') with ordinality t(n, ord)
                   where n ->> 'kind' = 'section' and n ->> 'parent_id' is null),
      'final_pct', a.final_pct_locked, 'grade', a.grade_locked, 'locked_at', a.locked_at,
      'evidence', appraisal.hr_evidence(a)) order by p.full_name_en)
    from appraisal.appraisal a
    join appraisal.cycle c on c.id = a.cycle_id and c.deleted_at is null
    join core.person p on p.id = a.person_id
    where a.deleted_at is null and a.cycle_id = p_cycle and a.step = 'locked'
      and (p_person is null or a.person_id = p_person) and appraisal.reader(a) is not null), '[]'::jsonb);
end
$$;

-- a table a locked appraisal of any cycle was scored by
create function appraisal.points_table_locked(p_table uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from appraisal.cycle_node n
                 join appraisal.appraisal a on a.cycle_id = n.cycle_id and a.deleted_at is null and a.step = 'locked'
                 where n.points_table_id = p_table and n.deleted_at is null)
$$;
revoke all on function appraisal.points_table_locked(uuid) from public;

create function appraisal.basis_frozen() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'cycle' then
    if (new.name, new.starts_on, new.ends_on, new.pass_mark, new.deleted_at)
         is distinct from (old.name, old.starts_on, old.ends_on, old.pass_mark, old.deleted_at)
       and exists (select 1 from appraisal.appraisal a where a.cycle_id = new.id and a.deleted_at is null and a.step = 'locked') then
      raise exception using errcode = 'P0001', message = 'appraisal.cycle_has_locked';
    end if;
  elsif tg_table_name = 'points_table' then
    if appraisal.points_table_locked(new.id) then
      raise exception using errcode = 'P0001', message = 'appraisal.points_table_locked';
    end if;
  elsif appraisal.points_table_locked(new.table_id) then
    raise exception using errcode = 'P0001', message = 'appraisal.points_table_locked';
  end if;
  return new;
end
$$;
revoke all on function appraisal.basis_frozen() from public;
create trigger frozen before update on appraisal.cycle for each row execute function appraisal.basis_frozen();
create trigger frozen before update on appraisal.points_table for each row execute function appraisal.basis_frozen();
create trigger frozen before insert or update on appraisal.points_band for each row execute function appraisal.basis_frozen();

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
