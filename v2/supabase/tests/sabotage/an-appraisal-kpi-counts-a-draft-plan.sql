-- Sabotage: an-appraisal-kpi-counts-a-draft-plan
-- Breaks: sql:APR-01
-- Expect: a draft plan's targets are not shown as KPIs
-- A draft plan's targets are shown as KPIs.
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
      'target', k.target, 'actual', k.actual, 'mine', k.mine) order by k.sort, k.code), '[]'::jsonb)
  into kpis
  from (
    select t.category_id, c.code, c.name_en, c.name_ar, c.sort, p.year,
           pg_catalog.sum(t.target_count)::int as target,
           (select pg_catalog.count(*)::int from perf.achievement x
            join perf.achievement_category xc on xc.id = x.category_id
            where x.deleted_at is null and not x.draft and x.plan_id = t.plan_id
              and (x.category_id = t.category_id or xc.parent_id = t.category_id)
              and x.happened_on between c_start and c_end) as actual,
           (select pg_catalog.count(*)::int from perf.achievement x
            join perf.achievement_category xc on xc.id = x.category_id
            where x.deleted_at is null and not x.draft and x.owner_id = who and x.plan_id = t.plan_id
              and (x.category_id = t.category_id or xc.parent_id = t.category_id)
              and x.happened_on between c_start and c_end
              and (x.source_kind is not null
                   or exists (select 1 from perf.achievement_ref r where r.achievement_id = x.id and r.deleted_at is null)
                   or exists (select 1 from core.file_link f where f.entity_table = 'perf.achievement'
                              and f.entity_id = x.id and f.deleted_at is null))) as mine
    from perf.target t
    join perf.plan p on p.id = t.plan_id and p.deleted_at is null
    join perf.achievement_category c on c.id = t.category_id and c.scope <> 'personal'
    where t.deleted_at is null and t.month between c_start and c_end and p.department_id = per.department_id
    group by t.plan_id, t.category_id, c.code, c.name_en, c.name_ar, c.sort, p.year
  ) k;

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
