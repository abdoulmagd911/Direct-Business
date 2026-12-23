-- Sabotage: a-linked-invoice-of-a-closed-month-reads-the-later-news
-- Breaks: sql:ACH-18
-- Expect: earns what the month was closed with
-- A kept unit gives way to the invoice recorded later with its number.
create or replace function perf.linked_units(p_achievements uuid[])
returns table (link_id uuid, achievement_id uuid, unit text, revenue numeric, provisional boolean)
language sql stable security definer set search_path = '' set jit = off
as $$
  with l as materialized (select * from perf.linked_invoices(p_achievements)),
  mr as materialized (select m.* from finance.money_row m where exists (select 1 from l)),
  iu as materialized (
    select u.* from finance.import_unit u
    where exists (select 1 from l) and u.fully_paid and u.excluded_by is null and not u.promo_pool
      and (not exists (select 1 from mr m where (m.counted or m.excluded_by is not null)
                      and m.partner_id = u.partner_id and m.unit_kind = u.mapped_kind and m.ref = u.number))
  ),
  doc as (
    select l.link_id, l.achievement_id, l.invoice_id from l where l.invoice_id is not null
    union
    select l.link_id, l.achievement_id, b.transaction_invoice_id
    from l join finance.billing_link b on b.billing_invoice_id = l.invoice_id and b.deleted_at is null
  )
  select d.link_id, d.achievement_id, m.invoice_id::text || ':' || m.unit_kind, m.revenue, m.provisional
  from doc d join mr m on m.invoice_id = d.invoice_id and m.counted
  union
  -- recorded here as well after its month was closed: the month still counts the imported one
  select d.link_id, d.achievement_id, u.id::text, u.revenue_sar, u.cost_sar is null
  from doc d join mr m on m.invoice_id = d.invoice_id and not m.counted
  join iu u on u.frozen and u.partner_id = m.partner_id and u.mapped_kind = m.unit_kind and u.number = m.ref
  union
  -- an imported invoice whose transactions came later is counted as those transactions
  select l.link_id, l.achievement_id, u.id::text, u.revenue_sar, u.cost_sar is null
  from l join work.import_record w on w.id = l.import_record_id
  join iu u on u.partner_id = w.partner_id
           and (u.id = w.id or (w.transaction_ref is null and u.invoice_ref = w.invoice_ref))
$$;
