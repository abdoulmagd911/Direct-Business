-- Landing 62 — the appraisal, first version: a person's evidence for an appraisal cycle (the owner's yes, 15 Dec 2026;
-- V625 personal credit, V68 what counts, V96 who sees it, P6-3/P6-4 self-registration).
--
-- Until now /appraisal was a placeholder: nothing read the achievements into an appraisal. This adds the READ the
-- first version of the page is built on — "my achievements in this cycle", the self-registration view of P6-4 — and
-- nothing else of the appraisal cycle (no scales, template, scores, steps or HR export: those wait for the template the
-- owner hands over, P6-3). It writes nothing.
--
--   cycle       Riyadh's appraisal year, 1 April to 31 March (the page offers this year's and the two before);
--   whose       the person's own achievements (V625: the credit is the owner's), dated by `happened_on`;
--   what counts a dated achievement with evidence (V68); an undated one (a draft) and one with no file, reference or
--               source report are listed with a flag and never counted;
--   who sees    the person, their direct manager, and an admin — nobody else (V96): another colleague, a manager
--               further up, a head and a viewer are refused as if the person were not there;
--   beside it   the person's department KPIs in that cycle: for each department category with a target in a plan in
--               force or closed (never a draft, Landing 60), the cycle's target, the department's actual, and the
--               person's own counted share.
-- Forward-only (V103). Reads only; no row changes; no money touched (a deal value is a typed figure, V505).

create function perf.appraisal_cycle_start(p_day date) returns date
language sql immutable security invoker set search_path = ''
as $$
  select case when pg_catalog.date_part('month', p_day) >= 4
              then pg_catalog.make_date(pg_catalog.date_part('year', p_day)::int, 4, 1)
              else pg_catalog.make_date(pg_catalog.date_part('year', p_day)::int - 1, 4, 1) end
$$;

create function perf.appraisal_evidence(p_person uuid default null, p_cycle date default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
  who uuid := coalesce(p_person, me);
  today date := core.riyadh_today();
  c_start date := perf.appraisal_cycle_start(coalesce(p_cycle, today));
  c_end date := (c_start + interval '1 year' - interval '1 day')::date;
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
    join perf.plan p on p.id = t.plan_id and p.deleted_at is null and p.status <> 'draft'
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
      'label', pg_catalog.date_part('year', c_start)::int || '-' || pg_catalog.right(
        (pg_catalog.date_part('year', c_start)::int + 1)::text, 2)),
    'cycles', pg_catalog.jsonb_build_array(perf.appraisal_cycle_start(today),
      (perf.appraisal_cycle_start(today) - interval '1 year')::date,
      (perf.appraisal_cycle_start(today) - interval '2 years')::date),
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

create function api.appraisal_evidence(p_person uuid default null, p_cycle date default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select perf.appraisal_evidence(p_person, p_cycle) $$;

grant execute on function perf.appraisal_cycle_start(date), perf.appraisal_evidence(uuid, date) to authenticated;
grant execute on function api.appraisal_evidence(uuid, date) to authenticated;
