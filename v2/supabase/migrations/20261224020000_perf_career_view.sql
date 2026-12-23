-- Landing 75 (V673) — the Career view: one person's appraisal cycles side by side, the company KPIs of each, and their
-- strength points (the owner's order of 22 Dec, step 5; design boards 25 and 26). Nothing is stored and nothing is
-- changed here: this is one read, perf.career_view(person).
--
--   who sees it   the person, their direct manager today, and an admin — nobody else (V96), and only with a level on
--                 both the page `career` and Appraisal; everyone else is told there is no such person;
--   what shows    the setting `career.view` (Settings → Targets), one list: the blocks in order, their names, how many
--                 lines each holds, and whether it shows. A block nobody is shown is not read or sent;
--   a result      is a whole one: a locked appraisal's final % and grade as they were locked; before that, only where
--                 the appraisal itself shows this reader the manager's figures, and only once no item is missing. Until
--                 then the cycle says its step and no figure. The person's own scoring is never shown as a result;
--   strengths     are read, never typed: in the newest cycle with a result, the person's own items (not the company's)
--                 whose score reached `career.strength_from_pct`, the highest first. Beside one stands the newest
--                 counted achievement whose category feeds that item or the group it sits in, and each only once.
--
-- Forward-only (V103). Reads only.

-- may this reader see the manager's figures of this appraisal? As appraisal.get answers it; a locked one is on record.
create function perf.career_result_shown(a appraisal.appraisal) returns boolean
language sql stable security definer set search_path = ''
as $$
  select a.step = 'locked'
      or coalesce(appraisal.reader(a) in ('evaluator', 'admin'), false)
      or coalesce(appraisal.reader(a) = 'person', false) and a.step in ('calibration', 'acknowledged')
$$;
comment on function perf.career_result_shown(appraisal.appraisal) is
  'Landing 75 (V673): may the reader see the manager''s figures of this appraisal; a locked one is on record.';

create function perf.career_view(p_person uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('career', 'own');
  who uuid := coalesce(p_person, me);
  per core.person;
  blocks jsonb;
  most jsonb;
  cycles jsonb := '[]'::jsonb;
  strengths jsonb;
  best appraisal.appraisal;
  best_cycle text;
  best_start date;
  best_nodes jsonb;
  total int;
  r record;
  a appraisal.appraisal;
  scored jsonb;
  ev jsonb;
  res jsonb;
  strong numeric;
begin
  perform authz.require('appraisal', 'own');
  select * into per from core.person p where p.id = who and p.deleted_at is null;
  if per.id is null or not (who = me or authz.reports_to(who) or authz.is_admin()) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;

  select coalesce(pg_catalog.jsonb_agg(e.v - 'shown' order by e.ord), '[]'::jsonb) into blocks
  from pg_catalog.jsonb_array_elements(
    coalesce(core.setting_at('career.view', per.department_id, core.riyadh_today()), '[]'::jsonb)) with ordinality e(v, ord)
  where (e.v ->> 'shown')::boolean;
  select coalesce(pg_catalog.jsonb_object_agg(x.k, x.n), '{}'::jsonb) into most
  from (select b ->> 'type' as k, pg_catalog.max((b ->> 'rows')::int) as n
        from pg_catalog.jsonb_array_elements(blocks) b group by 1) x;

  select pg_catalog.count(*)::int into total
  from appraisal.appraisal x join appraisal.cycle c on c.id = x.cycle_id and c.deleted_at is null
  where x.person_id = who and x.deleted_at is null;

  -- ------------------------------------------------------------------ the cycles, the newest first
  for r in
    select x.id, c.id as cycle_id, c.name, c.starts_on, c.ends_on, c.pass_mark
    from appraisal.appraisal x join appraisal.cycle c on c.id = x.cycle_id and c.deleted_at is null
    where x.person_id = who and x.deleted_at is null
    order by c.starts_on desc, c.name desc
  loop
    select * into a from appraisal.appraisal x where x.id = r.id;
    res := null;
    scored := null;
    if perf.career_result_shown(a) then
      scored := appraisal.compute(a.id, 'manager');
      if a.step = 'locked' then
        res := pg_catalog.jsonb_build_object('pct', a.final_pct_locked, 'grade', a.grade_locked,
                 'passed', a.final_pct_locked >= r.pass_mark);
      elsif (scored ->> 'missing')::int = 0 and scored ->> 'final_pct' is not null then
        res := pg_catalog.jsonb_build_object('pct', scored -> 'final_pct', 'grade', scored -> 'grade',
                 'passed', (scored ->> 'final_pct')::numeric >= r.pass_mark);
      end if;
      if res is not null and best.id is null then
        best := a;
        best_cycle := r.name;
        best_start := r.starts_on;
        best_nodes := scored -> 'nodes';
      end if;
    end if;
    if pg_catalog.jsonb_array_length(cycles) < coalesce((most ->> 'cycles')::int, (most ->> 'company_kpis')::int) then
      ev := case when most ? 'cycles' then perf.appraisal_evidence(who, r.starts_on) end;
      cycles := cycles || pg_catalog.jsonb_build_object(
        'id', a.id, 'name', r.name, 'starts_on', r.starts_on, 'ends_on', r.ends_on, 'step', a.step, 'result', res,
        'counted', (ev -> 'totals' ->> 'counted')::int, 'evidence_from', ev -> 'cycle' -> 'start',
        -- the company's figures, entered once for everyone and scored as each cycle scores them
        'company_kpis', case when most ? 'company_kpis' then coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'title_en', k.title_en,
                   'title_ar', k.title_ar, 'unit', k.unit, 'scoring', k.scoring, 'rating_max', k.rating_max,
                   'target', k.target, 'actual', k.actual, 'pct', k.pct) order by k.at)
          from (
            select n.id, n.title_en, n.title_ar, n.unit, n.scoring, n.rating_max, i.v -> 'target' as target,
                   i.v -> 'actual' as actual,
                   case when pg_catalog.jsonb_typeof(i.v -> 'actual') = 'number' then i.v -> 'pct' end as pct,
                   pg_catalog.row_number() over (order by coalesce(g.sort, p.sort), p.sort, n.sort, n.code) as at
            from pg_catalog.jsonb_array_elements(coalesce(scored, appraisal.compute(a.id, 'self')) -> 'nodes') i(v)
            join appraisal.cycle_node n on n.id = (i.v ->> 'id')::uuid
            left join appraisal.cycle_node p on p.id = n.parent_id
            left join appraisal.cycle_node g on g.id = p.parent_id
            where n.kind = 'item' and n.source = 'corporate') k
          where k.at <= (most ->> 'company_kpis')::int), '[]'::jsonb) end);
    end if;
  end loop;

  -- ------------------------------------------------------------------ the strength points
  if most ? 'strengths' and best.id is not null then
    strong := (core.setting_at('career.strength_from_pct', per.department_id, core.riyadh_today()) #>> '{}')::numeric;
    ev := perf.appraisal_evidence(who, best_start);
    with item as (
      select n.id, n.code, n.title_en, n.title_ar, n.unit, n.scoring, n.direction, n.rating_max, i.v -> 'target' as target,
             i.v -> 'actual' as actual, (i.v ->> 'pct')::numeric as pct, p.code as parent_code,
             pg_catalog.row_number() over (order by (i.v ->> 'pct')::numeric desc, n.weight desc, n.sort, n.code) as at
      from pg_catalog.jsonb_array_elements(best_nodes) i(v)
      join appraisal.cycle_node n on n.id = (i.v ->> 'id')::uuid
      left join appraisal.cycle_node p on p.id = n.parent_id
      where n.kind = 'item' and n.source <> 'corporate'
        and pg_catalog.jsonb_typeof(i.v -> 'actual') = 'number' and (i.v ->> 'pct')::numeric >= strong
    ),
    kept as (select * from item where item.at <= (most ->> 'strengths')::int),
    ach as (
      select e.v, e.ord, e.v ->> 'section' as section
      from pg_catalog.jsonb_array_elements(ev -> 'achievements') with ordinality e(v, ord)
      where (e.v ->> 'counted')::boolean and (e.v ->> 'linkable')::boolean and e.v ->> 'section' is not null
    ),
    -- an achievement stands under one strength: the item it names first, then the highest scored of its group
    claimed as (
      select distinct on (ach.ord) ach.ord, ach.v, kept.id
      from ach join kept on pg_catalog.upper(ach.section) in (pg_catalog.upper(kept.code), pg_catalog.upper(kept.parent_code))
      order by ach.ord, (pg_catalog.upper(ach.section) = pg_catalog.upper(kept.code)) desc, kept.at
    ),
    proof as (select distinct on (claimed.id) claimed.id, claimed.v from claimed order by claimed.id, claimed.ord)
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'title_en', k.title_en,
             'title_ar', k.title_ar, 'unit', k.unit, 'scoring', k.scoring, 'direction', k.direction,
             'rating_max', k.rating_max, 'target', k.target, 'actual', k.actual, 'pct', k.pct,
             'achievement', case when p.id is not null then pg_catalog.jsonb_build_object('id', p.v -> 'id',
               'number', p.v -> 'number', 'title', p.v -> 'title', 'happened_on', p.v -> 'happened_on') end)
             order by k.at), '[]'::jsonb)
    into strengths
    from kept k left join proof p on p.id = k.id;
  end if;

  return pg_catalog.jsonb_build_object(
    'person', pg_catalog.jsonb_build_object('id', per.id, 'full_name_en', per.full_name_en,
      'full_name_ar', per.full_name_ar, 'me', per.id = me),
    'people', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id,
                 'full_name_en', x.full_name_en, 'full_name_ar', x.full_name_ar, 'me', x.id = me)
                 order by (x.id = me) desc, x.full_name_en), '[]'::jsonb)
               from core.person x
               where x.deleted_at is null and x.active and x.kind = 'staff'
                 and (x.id = me or x.manager_id = me or authz.is_admin())),
    'can_edit', authz.level('settings.performance') = 'full',
    'blocks', blocks, 'cycles_on_record', total, 'cycles', cycles,
    'strengths', strengths, 'strengths_cycle', best_cycle);
end
$$;
comment on function perf.career_view(uuid) is
  'Landing 75 (V673): one person''s appraisal cycles, the company KPIs of each and their strength points; the person, their direct manager and admins only.';

create function api.career_view(p_person uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select perf.career_view(p_person) $$;
comment on function api.career_view(uuid) is 'Landing 75 (V673): the Career view, read only.';

revoke all on function perf.career_result_shown(appraisal.appraisal), perf.career_view(uuid), api.career_view(uuid) from public;
grant execute on function perf.career_view(uuid), api.career_view(uuid) to authenticated;
