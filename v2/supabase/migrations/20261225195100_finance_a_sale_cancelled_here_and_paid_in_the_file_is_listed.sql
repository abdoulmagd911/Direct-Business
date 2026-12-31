-- V811: a sale recorded here as cancelled, whose imported row is paid, goes on counting by the imported row as before, and is
-- listed in Checks for a person. No figure changes.

create or replace function finance.held_rows(p_from date, p_to date)
 returns jsonb
language plpgsql
 stable security definer
 set search_path = ''
 set jit = off
as $$
begin
  perform authz.require('finance', 'view');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'period';
  end if;
  return (
    with manual as (
      select 'manual'::text as source, m.ref as number, m.unit_kind, m.partner_id, m.created_on,
             m.revenue as amount, m.counted, i.client_id_key
      from finance.money_row m
      join finance.invoice i on i.id = m.invoice_id
      where m.created_on between p_from and p_to and m.excluded_by is null
        and coalesce(m.pay_state, '') not in ('cancelled', 'void')
    ),
    imported as (
      select 'import'::text as source, u.number, u.mapped_kind as unit_kind, u.partner_id, u.record_date as created_on,
             coalesce(u.revenue_sar, u.amount_sar) as amount, u.fully_paid as counted
      from finance.import_unit u
      where u.record_date between p_from and p_to and u.excluded_by is null
        and coalesce(norm.fold(u.status_text), '') not in ('cancelled', 'canceled', 'void', 'voided')
        -- the same document recorded here is listed once, as the row recorded here (L18)
        and not exists (select 1 from manual x where x.partner_id is not distinct from u.partner_id
                        and x.unit_kind = u.mapped_kind and norm.fold(x.number) = norm.fold(u.number))
    ),
    every as (
      select source, number, unit_kind, partner_id, created_on, amount, counted from manual
      union all
      select source, number, unit_kind, partner_id, created_on, amount, counted from imported
    ),
    cancelled as materialized (
      select distinct m.ref as number, pg_catalog.upper(m.ref) as own, m.partner_id from finance.money_row m
      where m.excluded_by is null and m.pay_state in ('cancelled', 'void')
    ),
    sold as materialized (
      select c.number, pg_catalog.upper(c.number) as own, c.unit_kind, c.partner_id, c.day, c.revenue
      from finance.counted_unit c where c.source = 'import' and exists (select 1 from cancelled)
    ),
    held as (
      select 'no_organisation'::text as reason, e.* from every e where e.partner_id is null
      union all
      select 'no_client_id', m.source, m.number, m.unit_kind, m.partner_id, m.created_on, m.amount, m.counted
      from manual m where m.partner_id is not null and m.client_id_key is null
      union all
      select 'no_client_id', u.* from imported u
      where not exists (select 1 from partner.identifier d where d.partner_id = u.partner_id and d.deleted_at is null
                        and d.kind = 'payments_client_id')
      union all
      select 'same_number', e.* from every e
      where e.number is not null and exists (
        select 1 from every o where norm.fold(o.number) = norm.fold(e.number)
          and (o.partner_id is distinct from e.partner_id or o.unit_kind is distinct from e.unit_kind))
      -- an approved expense that is in no figure, and why: its sale is in no file yet, or is not paid, or it is
      -- keyed to a billing invoice
      union all
      select case when k.bills then 'cost_billing' else 'cost_no_sale' end, 'import', x.transaction_ref, 'expense', x.partner_id, x.on_day, x.cost_sar, false
      from (select r.*, coalesce(r.record_date, (r.created_at at time zone 'Asia/Riyadh')::date) as on_day
            from work.import_record r where r.deleted_at is null and r.kind = 'expense') x
      cross join lateral (
        -- keyed to a billing invoice, marked by its file or named by the list: that is no sale and takes no cost
        select exists (select 1 from work.import_record s
                       where s.deleted_at is null and s.partner_id = x.partner_id and s.invoice_ref = x.transaction_ref
                         and (s.transaction_ref is not null or (s.kind = 'invoice' and s.billing))) as bills,
               exists (select 1 from work.import_record s
                       where s.deleted_at is null and s.partner_id = x.partner_id and s.kind = 'invoice'
                         and s.transaction_ref is null and s.invoice_ref = x.transaction_ref) as here) k
      where x.on_day between p_from and p_to and coalesce(x.cost_sar, 0) <> 0 and (k.bills or not k.here)
      union all
      select 'cost_not_paid', 'import', u.number, u.mapped_kind, u.partner_id, u.record_date, u.cost_sar, false
      from finance.import_unit u
      where u.record_date between p_from and p_to and not u.fully_paid and not u.late_paid and u.excluded_by is null
        and coalesce(u.cost_sar, 0) <> 0
      -- a billing invoice counts nothing: one whose sales are not found may stand for sales that are missing
      union all
      select 'billing_alone', 'import', b.number, 'billing', b.partner_id, b.day, b.revenue, false
      from finance.import_billing b where b.day between p_from and p_to and not b.found
      -- a sale still paid by its own row, though the invoice that bills it was cancelled: it counts, and a person looks
      union all
      select 'billing_cancelled', 'import', u.number, u.mapped_kind, u.partner_id, u.record_date, u.revenue_sar, true
      from finance.import_unit u
      join work.import_record r on r.id = u.id
      where u.record_date between p_from and p_to and u.fully_paid and u.excluded_by is null
        and r.transaction_ref is not null and r.invoice_ref <> r.transaction_ref
        and case when exists (select 1 from work.import_record b where b.deleted_at is null and b.partner_id = r.partner_id
                              and b.kind = 'invoice' and b.transaction_ref is null and b.invoice_ref = r.invoice_ref)
                 then exists (select 1 from work.import_record b where b.deleted_at is null and b.partner_id = r.partner_id
                              and b.kind = 'invoice' and b.transaction_ref is null and b.invoice_ref = r.invoice_ref
                              and norm.fold(b.status_text) in ('cancelled', 'canceled', 'void', 'voided'))
                 else coalesce(norm.fold(r.status_text), '') in ('cancelled', 'canceled', 'void', 'voided')
                   -- cancelled before the list named it: the import that read it remembers (V546)
                   or (r.status_text is null
                       and exists (select 1 from work.import_batch i cross join lateral pg_catalog.jsonb_array_elements(i.refused) f
                                   where i.partner_id = r.partner_id and i.deleted_at is null and i.status = 'confirmed'
                                     and i.refused is not null and f ->> 'number' = pg_catalog.upper(r.invoice_ref)
                                     and norm.fold(f ->> 'status') in ('cancelled', 'canceled', 'void', 'voided'))) end
      -- recorded here as cancelled, while the imported sale of that number is paid and counts: a person says which is right.
      -- A cancelled copy of another organisation is how a wrong one is put right (V542), and is not listed.
      union all
      select distinct 'cancelled_here', 'import', c.number, c.unit_kind, c.partner_id, c.day, c.revenue, true
      from cancelled m join sold c on c.own = m.own and (m.partner_id is null or m.partner_id = c.partner_id)
      where c.day between p_from and p_to
      -- a billing invoice cancelled here is listed once, under its own number, with the sales it bills that count
      union all
      select 'cancelled_here', 'import', m.number, 'billing', l.partner_id, pg_catalog.max(c.day), pg_catalog.sum(c.revenue), true
      from cancelled m
      join (select b.number, b.sale, b.partner_id from finance.listed_billing b where b.number in (select x.own from cancelled x)
            union
            select pg_catalog.upper(r.invoice_ref), pg_catalog.upper(coalesce(i.transaction_ref, i.invoice_ref)), r.partner_id
            from finance.billing_sales() s join work.import_record r on r.id = s.bill join work.import_record i on i.id = s.sale
            where exists (select 1 from work.import_record x join cancelled y on y.own = pg_catalog.upper(x.invoice_ref)
                          where x.deleted_at is null and x.billing)) l on l.number = m.own and (m.partner_id is null or m.partner_id = l.partner_id)
      join sold c on c.own = l.sale and c.day between p_from and p_to
      where not exists (select 1 from sold o where o.own = m.own)
        -- cancelled in the file too, it is said there (V549)
        and not exists (select 1 from work.import_record r where r.deleted_at is null and r.transaction_ref is null
                        and pg_catalog.upper(r.invoice_ref) = m.own
                        and norm.fold(r.status_text) in ('cancelled', 'canceled', 'void', 'voided'))
      group by m.number, l.partner_id
    ),
    named as (
      select h.*, p.number as partner_number, p.trade_name_en, p.trade_name_ar,
             pg_catalog.row_number() over (order by h.reason, h.created_on desc nulls last, h.number, h.source) as o
      from held h left join partner.partner p on p.id = h.partner_id
    )
    select pg_catalog.jsonb_build_object(
      'from', p_from, 'to', p_to,
      'totals', coalesce((select pg_catalog.jsonb_object_agg(g.reason, pg_catalog.jsonb_build_object('units', g.units, 'amount', g.amount))
                          from (select reason, pg_catalog.count(*)::int as units, coalesce(pg_catalog.sum(amount), 0) as amount
                                from named group by reason) g), '{}'::jsonb),
      'units', (select pg_catalog.count(*)::int from named),
      'rows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'reason', n.reason, 'source', n.source, 'number', n.number, 'unit_kind', n.unit_kind,
          'partner_id', n.partner_id, 'partner_number', n.partner_number,
          'trade_name_en', n.trade_name_en, 'trade_name_ar', n.trade_name_ar,
          'created_on', n.created_on, 'amount', n.amount, 'counted', n.counted) order by n.o)
        from named n where n.o <= 500), '[]'::jsonb),
      'truncated', (select pg_catalog.count(*) > 500 from named))
  );
end
$$;
