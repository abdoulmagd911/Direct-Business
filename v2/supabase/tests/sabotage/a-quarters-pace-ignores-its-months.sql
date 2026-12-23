-- Sabotage: a-quarters-pace-ignores-its-months
-- Breaks: sql:OVW-02
-- Expect: three of ten in the quarter, against October whole and November's share
-- The whole quarter's target is due from its first day (V713).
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
    select k.*, case when k.target > 0 then 1::numeric end as share,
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
