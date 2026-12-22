-- Landing 67 — the Finance reading screens (the fix plan of 2 Dec 2026: A6, A7, A9).
--   A6  The Ledger's Client ID filter. A Client ID is a number; text with no digit in it used to be read as "no
--       filter", so Apply answered every row as if nothing had been typed. It is now refused in words.
--   A7  "Is it counted?" ignored the Ledger's filters: with a partner, a Client ID, an invoice type or a discount code
--       chosen, the table under the Ledger still added up everything. finance.counted_by_month_filtered answers the
--       same table for the same view; with no filter it is the statement of 20261122090200, which is left as it is.
--   A9  Two import columns were named by their raw field words in Settings → Finance ("is_consolidated",
--       "consolidated_proforma_id"). They get names a person reads, only where nobody has renamed them since. The
--       header the import matches is not touched.
-- No figure that counts is redefined. Forward-only.

-- ---------------------------------------------------------------- A6: a Client ID is a number
-- The statement of 20261124100000, word for word, with the one marked block added.
create or replace function finance.unified_ledger(p_from date, p_to date, p_partner uuid default null, p_client_id text default null,
  p_kind text default null, p_code text default null, p_project text default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  answer jsonb;
begin
  perform authz.require('finance', 'view');
  -- Landing 67 (A6): a Client ID with no digit in it names no client — refused, never read as "no filter"
  if pg_catalog.btrim(coalesce(p_client_id, '')) <> '' and norm.digits_key(p_client_id, true) is null then
    raise exception using errcode = 'P0001', message = 'finance.client_id_not_a_number',
      detail = pg_catalog.left(pg_catalog.btrim(p_client_id), 60);
  end if;
  answer := finance.unified_ledger_core(p_from, p_to, p_partner, p_client_id, p_kind, p_code, p_project);
  return answer || finance.ledger_marks(answer);
end
$$;

-- ---------------------------------------------------------------- A7: "Is it counted?" for the Ledger's own view
-- The statement of finance.counted_by_month (20261122090200) with the Ledger's filters, applied the way the unified
-- Ledger applies them: the partner is the organisation a row COUNTS under (after the merge list); the Client ID is
-- the row's own or one of its organisation's; the invoice type is the unit's; the code is the row's own.
create function finance.counted_by_month_filtered(p_from date, p_to date, p_partner uuid default null,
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
        and (client_key is null or i.client_id_key = client_key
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
comment on function finance.counted_by_month_filtered(date, date, uuid, text, text, text) is 'Landing 67 (A7): "Is it counted?" by month for the Ledger''s own view — the same table as finance.counted_by_month, under the Ledger''s partner, Client ID, invoice type and discount code filters.';

create function api.finance_counted_by_month_filtered(p_from date, p_to date, p_partner uuid default null,
  p_client_id text default null, p_kind text default null, p_code text default null) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select finance.counted_by_month_filtered(p_from, p_to, p_partner, p_client_id, p_kind, p_code) $$;
comment on function api.finance_counted_by_month_filtered(date, date, uuid, text, text, text) is 'Landing 67: "Is it counted?" under the Ledger''s filters.';

revoke all on function finance.counted_by_month_filtered(date, date, uuid, text, text, text),
  api.finance_counted_by_month_filtered(date, date, uuid, text, text, text) from public;
grant execute on function finance.counted_by_month_filtered(date, date, uuid, text, text, text),
  api.finance_counted_by_month_filtered(date, date, uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------- A9: two import columns named in words
-- Only the name on screen, and only where it is still the raw word it was seeded with: a name a person has typed
-- since is theirs and stays. The header the import matches (`header`) is the export's own word and is not touched.
select audit.begin('system', 'finance.import_map_named');
update finance.import_map m
set name_en = x.name_en, name_ar = x.name_ar, updated_at = now(), version = m.version + 1
from (values
  ('inv_is_consolidated', 'is_consolidated', 'Monthly invoice (yes or no)', 'فاتورة شهرية (نعم أو لا)'),
  ('inv_consolidated_ref', 'consolidated_proforma_id', 'Monthly invoice no.', 'رقم الفاتورة الشهرية')
) as x(key, raw, name_en, name_ar)
where m.key = x.key and m.deleted_at is null and m.name_en = x.raw and m.name_ar = x.raw;
select audit.end();
