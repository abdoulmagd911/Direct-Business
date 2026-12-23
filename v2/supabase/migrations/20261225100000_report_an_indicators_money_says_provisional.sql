-- Landing 62f (V362, V572) - a report's plan indicators say when their money may still change.
--
-- The Results and the Finance summary are marked Provisional while a row of the period has no known cost. The plan
-- indicators read the same revenue, cost and profit and said nothing. Each of the three now carries "provisional": true
-- while that is so, and nothing otherwise, so a report whose costs are known reads exactly as before. The number of
-- bookings does not wait on a cost and is never marked. Replaced whole from its newest version (20261224230000).
-- Forward-only (V103). A report already issued keeps what it was issued with.

create or replace function report.indicators(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r report.report;
  money boolean := authz.level('finance') >= 'view'::core.level;
  fin jsonb;
  kpis jsonb;
  share numeric;
  today date := core.riyadh_today();
begin
  select * into r from report.report x where x.id = p_id;
  if money and exists (select 1 from report.indicator i where i.kind_id = r.kind_id and i.shown and i.deleted_at is null
                       and i.source in ('revenue', 'cost', 'profit', 'bookings')) then
    fin := finance.period_figures(r.period_start, r.period_end);
  end if;
  kpis := report.kpi_rows(r.department_id, r.period_start, r.period_end);
  share := case when today < r.period_start then 0
                else perf.working_days(r.period_start, least(today, r.period_end))::numeric
                     / nullif(perf.working_days(r.period_start, r.period_end), 0) end;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', v.id, 'source', v.source, 'name_en', v.name_en, 'name_ar', v.name_ar, 'percent', v.percent or coalesce(v.kpi ->> 'unit' = 'percent', false),
        'finance', v.finance, 'hidden', v.finance and not money,
        'target', case when v.finance and not money then null else v.target end, 'actual', v.actual,
        'pace', case when v.finance and not money then null else v.pace end,
        'status', case when v.finance and not money then 'not_measured' else v.status end)
        || case when v.kpi ->> 'unit' is null then '{}'::jsonb
                else pg_catalog.jsonb_build_object('unit', v.kpi -> 'unit', 'measured', v.kpi -> 'measured',
                       'months', v.kpi -> 'months', 'provisional', v.kpi -> 'provisional') end
        || case when money and v.source in ('revenue', 'cost', 'profit') and (fin #>> '{provisional,units}')::int > 0
                then '{"provisional": true}'::jsonb else '{}'::jsonb end order by v.sort, v.id)
    from (
      select x.*, case when x.kpi is not null then (x.kpi ->> 'pace')::int else perf.pace_pct(x.actual, x.target, share, x.percent) end as pace,
             case when x.kpi is not null then x.kpi ->> 'status'
                  when x.source in ('kpi_count', 'kpi_value') then 'not_measured'
                  else perf.pace_status(perf.pace_pct(x.actual, x.target, share, x.percent), x.target, share, x.percent) end as status
      from (
        select i.id, i.source, i.sort, i.percent, k.v as kpi, i.source in ('revenue', 'cost', 'profit', 'bookings') as finance,
               coalesce(i.name_en, k.v ->> 'name_en', c.name_en, i.category_code) as name_en,
               coalesce(i.name_ar, k.v ->> 'name_ar', c.name_ar) as name_ar,
               case when i.category_code is not null then (k.v ->> 'target')::numeric else f.target end as target,
               case i.source when 'revenue' then (fin ->> 'revenue')::numeric when 'cost' then (fin ->> 'cost')::numeric
                             when 'profit' then (fin ->> 'profit')::numeric when 'bookings' then (fin ->> 'units')::numeric
                             when 'typed' then f.actual else (k.v ->> 'actual')::numeric end as actual
        from report.indicator i
        left join report.figure f on f.indicator_id = i.id and f.report_id = r.id and f.deleted_at is null
        left join lateral (select e.v from pg_catalog.jsonb_array_elements(kpis) e (v)
                           where e.v ->> 'code' = i.category_code
                             and e.v ->> 'measure' in ('typed', case i.source when 'kpi_value' then 'value' else 'count' end) limit 1) k on true
        left join lateral (select x.name_en, x.name_ar from perf.achievement_category x join perf.plan p on p.id = x.plan_id
                           where x.code = i.category_code and x.deleted_at is null and p.department_id = r.department_id
                           order by p.year desc limit 1) c on true
        where i.kind_id = r.kind_id and i.shown and i.deleted_at is null) x) v), '[]'::jsonb);
end
$$;
