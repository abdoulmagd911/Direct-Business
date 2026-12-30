-- Landing 92 (V594) after Landing 93 (V549): what an achievement's linked invoices earned is read from
-- finance.counted_unit, the one place that says which sales count. The rule is no longer copied here. A function only.
create or replace function perf.linked_units(p_achievements uuid[])
returns table (link_id uuid, achievement_id uuid, unit text, revenue numeric, provisional boolean)
language sql stable security definer set search_path = '' set jit = off
as $$
  with l as materialized (select * from perf.linked_invoices(p_achievements)),
  cu as materialized (select u.*, u.id::text || ':' || u.unit_kind as unit from finance.counted_unit u where exists (select 1 from l)),
  doc as (
    select l.link_id, l.achievement_id, l.invoice_id from l where l.invoice_id is not null
    union
    -- a monthly invoice is its own fee and the transactions it bills
    select l.link_id, l.achievement_id, b.transaction_invoice_id
    from l join finance.billing_link b on b.billing_invoice_id = l.invoice_id and b.deleted_at is null
  )
  select d.link_id, d.achievement_id, u.unit, u.revenue, u.provisional
  from doc d join cu u on u.source = 'recorded' and u.id = d.invoice_id
  union
  -- recorded here as well after its month was closed: the month still counts the imported one
  select d.link_id, d.achievement_id, u.unit, u.revenue, u.provisional
  from doc d join finance.money_row m on m.invoice_id = d.invoice_id and not m.counted
  join cu u on u.source = 'import' and u.frozen and u.partner_id = m.partner_id and u.unit_kind = m.unit_kind and u.number = m.ref
  union
  -- an imported row stands for the sale it is: itself, the sales it bills, or the sale it repeats under the same number
  select l.link_id, l.achievement_id, u.unit, u.revenue, u.provisional
  from l join work.import_record w on w.id = l.import_record_id
  join cu u on u.partner_id = w.partner_id
           and ((u.source = 'import' and u.id = w.id)
                or (w.transaction_ref is null and ((u.source = 'import' and u.invoice_ref = w.invoice_ref)
                                                   or u.transaction_ref = w.invoice_ref)))
$$;
revoke all on function perf.linked_units(uuid[]) from public;
