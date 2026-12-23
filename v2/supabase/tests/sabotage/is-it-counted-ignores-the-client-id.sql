-- Sabotage: is-it-counted-ignores-the-client-id
-- Breaks: sql:LFT-01
-- Expect: under a Client ID it adds up what the Ledger adds up for that Client ID: difference 0
-- The rows recorded here are never asked for their Client ID.
create or replace function finance.counted_by_month_filtered(p_from date, p_to date, p_partner uuid default null,
  p_client_id text default null, p_kind text default null, p_code text default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  client_key text := case when pg_catalog.btrim(coalesce(p_client_id, '')) = '' then null
                          else norm.digits_key(p_client_id, true) end;
  wanted_code text := case when pg_catalog.btrim(coalesce(p_code, '')) = '' then null
                         else norm.code_key(p_code) end;
  code_view boolean := p_code is not null and pg_catalog.btrim(p_code) <> '';
begin
  perform authz.require('finance', 'view');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'period';
  end if;
  if p_kind is not null and p_kind not in ('transaction', 'standalone', 'billing', 'credit_note', 'wallet_topup') then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'kind';
  end if;
  if pg_catalog.btrim(coalesce(p_client_id, '')) <> '' and client_key is null then
    raise exception using errcode = 'P0001', message = 'finance.client_id_not_a_number',
      detail = pg_catalog.left(pg_catalog.btrim(p_client_id), 60);
  end if;
  return (
    with mr as materialized (select m.* from finance.money_row m),
    u as (
      select m.month_on, m.revenue,
             case when m.counted then 'counted' when m.excluded_by is not null then 'excluded' else 'not_paid' end as state
      from mr m
      join finance.invoice i on i.id = m.invoice_id
      left join lateral (
        select g.partner_id from finance.merge_rule g
        where g.deleted_at is null
          and ((g.kind = 'discount_code' and g.value_key = i.code_key)
               or (g.kind = 'client_id' and g.value_key = i.client_id_key))
        order by case g.kind when 'discount_code' then 0 else 1 end
        limit 1) mg on true
      where m.created_on between p_from and p_to
        and (p_partner is null or coalesce(mg.partner_id, m.partner_id) = p_partner)
        and (client_key is null or true or i.client_id_key = client_key
             or exists (select 1 from partner.identifier d where d.deleted_at is null
                        and d.kind = 'payments_client_id' and d.value_key = client_key
                        and d.partner_id = m.partner_id))
        and (wanted_code is null or i.code_key = wanted_code)
        and (p_kind is null
             or (p_kind = 'transaction' and m.unit_kind = 'transaction')
             or (p_kind = 'standalone' and m.unit_kind = 'standalone')
             or (p_kind = 'billing' and (m.unit_kind = 'monthly_fee' or exists (
                   select 1 from finance.billing_link bl
                   where bl.transaction_invoice_id = m.invoice_id and bl.deleted_at is null))))
      union all
      select pg_catalog.date_trunc('month', i.record_date::timestamp)::date, i.revenue_sar,
             case when i.excluded_by is not null then 'excluded'
                  when not i.fully_paid then 'not_paid'
                  when i.promo_pool then 'promo_pool'
                  else 'counted' end
      from finance.import_unit i
      where i.record_date between p_from and p_to
        and i.excluded_mode is distinct from 'hide'
        and (p_partner is null or i.eff_partner_id = p_partner)
        and (client_key is null or exists (select 1 from partner.identifier d where d.deleted_at is null
             and d.kind = 'payments_client_id' and d.value_key = client_key and d.partner_id = i.partner_id))
        and (p_kind is null
             or (p_kind = 'transaction' and i.mapped_kind = 'transaction')
             or (p_kind = 'standalone' and i.mapped_kind = 'standalone'))
        and (not code_view or i.source_promo = p_code or norm.code_key(i.source_promo) = wanted_code)
        and not exists (select 1 from mr m where (m.counted or m.excluded_by is not null)
                        and m.partner_id = i.partner_id and m.unit_kind = i.mapped_kind and m.ref = i.number)
    ),
    months as (
      select u.month_on,
             pg_catalog.count(*) filter (where u.state = 'counted')::int as counted_units,
             coalesce(sum(u.revenue) filter (where u.state = 'counted'), 0) as counted_revenue,
             pg_catalog.count(*) filter (where u.state <> 'counted')::int as not_counted_units,
             coalesce(sum(u.revenue) filter (where u.state <> 'counted'), 0) as not_counted_revenue,
             pg_catalog.count(*) filter (where u.state = 'excluded')::int as excluded_units,
             coalesce(sum(u.revenue) filter (where u.state = 'excluded'), 0) as excluded_revenue,
             pg_catalog.count(*) filter (where u.state = 'not_paid')::int as not_paid_units,
             coalesce(sum(u.revenue) filter (where u.state = 'not_paid'), 0) as not_paid_revenue,
             pg_catalog.count(*) filter (where u.state = 'promo_pool')::int as promo_pool_units,
             coalesce(sum(u.revenue) filter (where u.state = 'promo_pool'), 0) as promo_pool_revenue
      from u where u.month_on is not null group by u.month_on
    )
    select pg_catalog.jsonb_build_object(
      'from', p_from, 'to', p_to,
      'months', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m) order by m.month_on) from months m), '[]'::jsonb),
      'years', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(y) order by y.year) from (
        select pg_catalog.date_part('year', m.month_on)::int as year,
               sum(m.counted_units)::int as counted_units, sum(m.counted_revenue) as counted_revenue,
               sum(m.not_counted_units)::int as not_counted_units, sum(m.not_counted_revenue) as not_counted_revenue,
               sum(m.excluded_units)::int as excluded_units, sum(m.excluded_revenue) as excluded_revenue,
               sum(m.not_paid_units)::int as not_paid_units, sum(m.not_paid_revenue) as not_paid_revenue,
               sum(m.promo_pool_units)::int as promo_pool_units, sum(m.promo_pool_revenue) as promo_pool_revenue
        from months m group by 1) y), '[]'::jsonb))
  );
end
$$;
