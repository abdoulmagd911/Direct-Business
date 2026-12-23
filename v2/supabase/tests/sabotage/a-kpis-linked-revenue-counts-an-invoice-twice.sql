-- Sabotage: a-kpis-linked-revenue-counts-an-invoice-twice
-- Breaks: sql:ACH-18
-- Expect: the one two achievements name counted once
-- An invoice two achievements of a KPI name is added up twice.
create or replace function perf.kpi_linked_revenue(p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off
as $$
declare
  me uuid := authz.require('kpis', 'view');
  m date := pg_catalog.date_trunc('month', coalesce(p_month, core.riyadh_today())::timestamp)::date;
begin
  if authz.level_of(me, 'finance') < 'view' then
    return '[]'::jsonb;
  end if;
  return coalesce((
    with a as (
      select x.id, x.plan_id, x.category_id, c.parent_id
      from perf.achievement x join perf.achievement_category c on c.id = x.category_id
      where x.deleted_at is null and not x.draft and x.counts_for_kpi
        and x.happened_on >= m and x.happened_on < (m + interval '1 month')::date
        and perf.sees_department(me, x.department_id)
        and exists (select 1 from perf.achievement_invoice l where l.achievement_id = x.id and l.deleted_at is null)
    ), k as (
      select a.id, a.plan_id, a.category_id from a
      union select a.id, a.plan_id, a.parent_id from a where a.parent_id is not null
    ), docs as (
      select k.plan_id, k.category_id, pg_catalog.count(distinct coalesce(l.invoice_id, l.import_record_id))::int as invoices
      from k join perf.linked_invoices(array(select a.id from a)) l on l.achievement_id = k.id
      group by k.plan_id, k.category_id
    ), units as (
      select k.plan_id, k.category_id, u.unit, u.revenue, u.provisional
      from k join perf.linked_units(array(select a.id from a)) u on u.achievement_id = k.id
    ), money as (
      select n.plan_id, n.category_id, pg_catalog.sum(n.revenue) as revenue, pg_catalog.bool_or(n.provisional) as provisional
      from units n group by n.plan_id, n.category_id
    )
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'plan_id', d.plan_id, 'category_id', d.category_id, 'invoices', d.invoices,
             'revenue', coalesce(y.revenue, 0), 'provisional', coalesce(y.provisional, false)) order by d.plan_id, d.category_id)
    from docs d left join money y on y.plan_id = d.plan_id and y.category_id = d.category_id), '[]'::jsonb);
end
$$;
