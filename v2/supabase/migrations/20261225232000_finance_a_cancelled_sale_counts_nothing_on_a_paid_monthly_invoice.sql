-- V896: a sale recorded here whose own row is cancelled or void counts nothing, also when the monthly invoice that bills it is
-- paid. V543 and V549 say so for every sale; only the imported ones were read that way. When the monthly invoice still
-- comes to more than its sales that are left, Checks lists the difference, as V835 does for imported ones. A month already
-- closed keeps what it was closed with (V540, V620), and lists the cancelled sale as a late change.

-- As in 20261122090100 but for the last condition of `counted`.
create or replace view finance.money_row_live with (security_invoker = true) as
 WITH units AS (
         SELECT f.id AS invoice_id,
            f.kind AS unit_kind,
            f.ref,
            f.dpin,
            f.partner_id,
            f.match_state,
            f.month_on,
            f.created_on,
            f.paid_on,
            f.channel,
            f.channel_credits_owner,
            f.pay_state,
            f.audit_required,
            f.commission,
            f.total_sar - f.wallet_sar AS revenue,
            c.cost_sar AS cost,
            c.cost_status,
            f.code_key,
            c.estimate_sar AS estimate
           FROM finance.invoice_fact f
             JOIN finance.invoice_cost c ON c.id = f.id
        UNION ALL
         SELECT b.id,
            'monthly_fee'::text AS text,
            b.ref,
            b.dpin,
            b.partner_id,
            b.match_state,
            b.month_on,
            b.created_on,
            b.paid_on,
            b.channel,
            b.channel_credits_owner,
            b.pay_state,
            b.audit_required,
            false,
            b.total_sar - t.linked_sar,
            0::numeric AS "numeric",
            'ready'::text AS text,
            b.code_key,
            NULL::numeric AS "numeric"
           FROM finance.invoice_fact b
             JOIN LATERAL ( SELECT sum(x_1.total_sar) AS linked_sar
                   FROM finance.billing_link l
                     JOIN finance.invoice x_1 ON x_1.id = l.transaction_invoice_id
                  WHERE l.billing_invoice_id = b.id AND l.deleted_at IS NULL AND x_1.deleted_at IS NULL) t ON true
          WHERE b.kind = 'billing'::text AND t.linked_sar IS NOT NULL AND b.total_sar > t.linked_sar AND NOT (EXISTS ( SELECT 1
                   FROM finance.billing_proposal p
                  WHERE p.billing_invoice_id = b.id AND p.deleted_at IS NULL AND p.state = 'open'::text))
        )
 SELECT u.invoice_id,
    u.unit_kind,
    u.ref,
    u.dpin,
    u.partner_id,
    u.match_state,
    u.month_on,
    date_trunc('quarter'::text, u.month_on::timestamp without time zone)::date AS quarter_on,
    u.created_on,
    u.paid_on,
    u.channel,
    u.channel_credits_owner,
    u.pay_state,
    u.pay_state = 'paid'::text AS paid,
    u.audit_required,
    u.commission,
    COALESCE(((norm.fold(inv.status_raw) = ANY (ARRAY['invoice fully paid'::text, 'fully paid'::text, 'fully paid receivables'::text, 'fully paid audit required'::text, 'paid'::text])) OR u.pay_state = 'paid'::text OR (bil.billing_word = ANY (ARRAY['invoice fully paid'::text, 'fully paid'::text, 'fully paid receivables'::text, 'fully paid audit required'::text, 'paid'::text])) OR bil.billing_maps_to = 'paid'::text OR (bl.billing_invoice_id IS NOT NULL AND bil.billing_total IS NOT NULL AND br.received >= bil.billing_total OR bl.billing_invoice_id IS NULL AND inv.total_sar IS NOT NULL AND ur.received >= inv.total_sar) AND (COALESCE(norm.fold(inv.status_raw), ''::text) <> ALL (ARRAY['draft'::text, 'cancelled'::text, 'void'::text, 'partially paid'::text, 'waiting'::text, 'unpaid'::text, 'overdue'::text, 'issued waiting for settlement'::text])) AND (COALESCE(bil.billing_word, ''::text) <> ALL (ARRAY['draft'::text, 'cancelled'::text, 'void'::text, 'partially paid'::text, 'waiting'::text, 'unpaid'::text, 'overdue'::text, 'issued waiting for settlement'::text])) OR (bl.billing_invoice_id IS NOT NULL AND bil.billing_total IS NOT NULL AND (bil.billing_total - br.received) = 0::numeric OR bl.billing_invoice_id IS NULL AND inv.total_sar IS NOT NULL AND (inv.total_sar - ur.received) = 0::numeric) AND (COALESCE(norm.fold(inv.status_raw), ''::text) <> ALL (ARRAY['draft'::text, 'cancelled'::text, 'void'::text, 'partially paid'::text, 'waiting'::text, 'unpaid'::text, 'overdue'::text, 'issued waiting for settlement'::text])) AND (COALESCE(bil.billing_word, ''::text) <> ALL (ARRAY['draft'::text, 'cancelled'::text, 'void'::text, 'partially paid'::text, 'waiting'::text, 'unpaid'::text, 'overdue'::text, 'issued waiting for settlement'::text]))) AND x.id IS NULL
      -- its own row is cancelled: it counts nothing, also when its monthly invoice is paid (V896, as V549 for an imported one)
      AND NOT (COALESCE(u.pay_state, ''::text) IN ('cancelled', 'void') OR COALESCE(norm.fold(inv.status_raw), ''::text) IN ('cancelled', 'canceled', 'void', 'voided')), false) AS counted,
    x.kind AS excluded_by,
    x.reason AS excluded_reason,
    u.revenue,
    u.cost,
    u.cost_status,
    u.cost_status = 'provisional'::text AS provisional,
    u.revenue - u.cost AS profit,
    (u.revenue - u.cost) < 0::numeric AS loss,
    u.unit_kind = 'monthly_fee'::text AS fee_on_monthly_invoice,
    COALESCE(pt.subkind,
        CASE
            WHEN u.code_key IS NOT NULL THEN 'code'::text
            ELSE NULL::text
        END) AS payment_type,
    u.estimate,
    ( SELECT t.key
           FROM partner.side_type t
          WHERE t.id = sg.segment_id) AS segment,
    sg.segment_id
   FROM units u
     CROSS JOIN LATERAL ( SELECT measure.client_segment(u.partner_id) AS segment_id
         OFFSET 0) sg
     LEFT JOIN LATERAL finance.exclusion_of(u.invoice_id) x(id, kind, value_raw, value_key, mode, reason, created_at, created_by, updated_at, updated_by, version, deleted_at, deleted_by, delete_reason, partner_id) ON x.id IS NOT NULL
     LEFT JOIN LATERAL ( SELECT d.subkind
           FROM finance.invoice i
             JOIN partner.identifier d ON d.deleted_at IS NULL AND d.kind = 'payments_client_id'::text AND d.value_key = i.client_id_key
          WHERE i.id = u.invoice_id
         LIMIT 1) pt ON true
     LEFT JOIN LATERAL ( SELECT i.status_raw,
            i.total_sar
           FROM finance.invoice i
          WHERE i.id = u.invoice_id) inv ON true
     LEFT JOIN LATERAL ( SELECT bl_1.billing_invoice_id
           FROM finance.billing_link bl_1
          WHERE bl_1.transaction_invoice_id = u.invoice_id AND bl_1.deleted_at IS NULL
         LIMIT 1) bl ON true
     LEFT JOIN LATERAL ( SELECT bi.total_sar AS billing_total,
            norm.fold(bi.status_raw) AS billing_word,
            bsm.maps_to AS billing_maps_to
           FROM finance.invoice bi
             LEFT JOIN finance.status_map bsm ON bsm.id = bi.status_id
          WHERE bi.id = bl.billing_invoice_id) bil ON true
     LEFT JOIN LATERAL ( SELECT COALESCE(sum(r.amount_sar), 0::numeric) AS received
           FROM finance.receipt r
          WHERE r.deleted_at IS NULL AND r.invoice_id = u.invoice_id) ur ON true
     LEFT JOIN LATERAL ( SELECT COALESCE(sum(r.amount_sar), 0::numeric) AS received
           FROM finance.receipt r
          WHERE r.deleted_at IS NULL AND r.invoice_id = bl.billing_invoice_id) br ON true
  WHERE x.mode IS DISTINCT FROM 'hide'::text;

-- As in 20261225205100 but for the list of monthly invoices recorded here; the money rows are worked out once.
CREATE OR REPLACE FUNCTION finance.held_rows(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
begin
  perform authz.require('finance', 'view');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'period';
  end if;
  return (
    with mr as materialized (select m.* from finance.money_row m),  -- worked out once, not once a list
    manual as (
      select 'manual'::text as source, m.ref as number, m.unit_kind, m.partner_id, m.created_on,
             m.revenue as amount, m.counted, i.client_id_key
      from mr m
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
      select distinct m.ref as number, pg_catalog.upper(m.ref) as own, m.partner_id from mr m
      where m.excluded_by is null and m.pay_state in ('cancelled', 'void')
    ),
    sold as materialized (
      select c.number, pg_catalog.upper(c.number) as own, c.unit_kind, c.partner_id, c.day, c.revenue
      from finance.counted_unit c where c.source = 'import' and exists (select 1 from cancelled)
    ),
    typed as materialized (
      select m.ref, m.unit_kind, m.partner_id, m.cost from mr m where m.counted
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
        and not exists (select 1 from typed t where t.partner_id = x.partner_id and t.ref = x.transaction_ref)
      -- its sale is recorded here, and only what is recorded here counts: listed while the two costs are not one amount
      union all
      select 'cost_typed_here', 'import', c.number, c.unit_kind, c.partner_id, c.day, c.cost, false
      from (select u.number, u.mapped_kind as unit_kind, u.partner_id, u.record_date as day, u.cost_sar as cost
            from finance.import_unit u
            where u.fully_paid and u.excluded_by is null and not u.frozen and not u.promo_pool
            union all
            select x.transaction_ref, null, x.partner_id, coalesce(x.record_date, (x.created_at at time zone 'Asia/Riyadh')::date), x.cost_sar
            from work.import_record x
            where x.deleted_at is null and x.kind = 'expense'
              and not exists (select 1 from work.import_record s where s.deleted_at is null and s.partner_id = x.partner_id
                              and s.invoice_ref = x.transaction_ref)) c
      join lateral (select t.cost from typed t where t.partner_id = c.partner_id and t.ref = c.number
                      and (c.unit_kind is null or t.unit_kind = c.unit_kind) limit 1) t on true
      where c.day between p_from and p_to and coalesce(c.cost, 0) <> 0 and c.cost <> coalesce(t.cost, 0)
      -- expenses equal to a counted one that nothing in the file tells apart (V834)
      union all
      select 'cost_alike', 'import', u.number, u.mapped_kind, u.partner_id, u.record_date, a.amount, false
      from (select l.partner_id, l.number, pg_catalog.sum(l.amount_sar * l.alike) as amount
            from work.import_line l where l.kind = 'expense' and l.deleted_at is null and l.alike > 0 group by l.partner_id, l.number) a
      join finance.import_unit u on u.partner_id = a.partner_id and a.number = coalesce(u.transaction_ref, u.invoice_ref)
      where u.record_date between p_from and p_to and u.excluded_by is null
      -- a paid invoice of more than the sales the list gives it: the rest is in no figure (V835)
      union all
      select 'billing_over', 'import', o.number, 'billing', o.partner_id, o.day, o.amount - o.listed, false
      from (select s.number, coalesce(b.partner_id, s.partner_id) as partner_id, coalesce(b.record_date, s.day) as day, s.listed,
                   coalesce(b.fully_paid, s.paid) as paid,
                   -- in files read before that was kept, its lines say it
                   coalesce(b.amount_sar, s.total, (select pg_catalog.sum(n.amount_sar) from work.import_line n
                     where n.partner_id = s.partner_id and n.number = s.number and n.kind = 'item' and n.deleted_at is null)) as amount
            from (select r.invoice_ref as number, (pg_catalog.array_agg(r.partner_id order by r.record_date, r.id))[1] as partner_id,
                         pg_catalog.max(r.record_date) as day, pg_catalog.bool_or(r.fully_paid) as paid, pg_catalog.max(r.invoice_total_sar) as total,
                         coalesce(pg_catalog.sum(r.amount_sar) filter (where w.id is null), 0) as listed
                  from work.import_record r
                  -- a sale its own row cancels counts nothing (V543)
                  left join work.import_record w on w.partner_id = r.partner_id and w.deleted_at is null and w.kind = 'invoice'
                    and w.transaction_ref is null and w.invoice_ref = r.transaction_ref
                    and norm.fold(w.status_text) in ('cancelled', 'canceled', 'void', 'voided')
                  where r.deleted_at is null and r.transaction_ref is not null and r.invoice_ref <> r.transaction_ref
                  group by r.invoice_ref having pg_catalog.count(*) = pg_catalog.count(r.amount_sar)) s
            left join lateral (select i.id, i.partner_id, i.record_date, i.fully_paid, i.amount_sar from work.import_record i
                               where i.deleted_at is null and i.kind = 'invoice' and i.transaction_ref is null and i.invoice_ref = s.number
                               order by i.partner_id = s.partner_id desc, i.id limit 1) b on true
            where not exists (select 1 from finance.import_exclusion e where e.record_id = b.id)) o
      where o.paid and o.day between p_from and p_to and o.amount - o.listed >= 1
      -- the same for a monthly invoice recorded here: the part of its cancelled sales is in no figure (V896). What it adds to
      -- all its sales counts as its fee; a sale a closed month has kept, or whose imported copy counts, is in a figure
      union all
      select 'billing_over', 'manual', b.ref, 'billing', k.partner_id, b.created_on, least(k.gone, b.total_sar - k.stays), false
      from finance.invoice b
      join finance.status_map s on s.id = b.status_id and s.maps_to = 'paid'
      join lateral (
        select coalesce(pg_catalog.sum(i.total_sar) filter (where not g.gone), 0) as stays,
               coalesce(pg_catalog.sum(i.total_sar) filter (where g.gone), 0) as gone,
               (pg_catalog.array_agg(m.partner_id order by m.ref))[1] as partner_id
        from finance.billing_link l
        join finance.invoice i on i.id = l.transaction_invoice_id and i.deleted_at is null
        left join mr m on m.invoice_id = i.id
        cross join lateral (select not coalesce(m.counted, false) and m.excluded_by is null
          and (coalesce(m.pay_state, '') in ('cancelled', 'void') or coalesce(norm.fold(i.status_raw), '') in ('cancelled', 'canceled', 'void', 'voided'))
          -- its imported copy counts in its place (V811): then its part is in the figures
          and not exists (select 1 from sold c where c.own = pg_catalog.upper(i.ref)) as gone) g
        where l.billing_invoice_id = b.id and l.deleted_at is null) k on true
      where b.deleted_at is null and b.created_on between p_from and p_to
        and least(k.gone, b.total_sar - k.stays) >= 1
        and not exists (select 1 from finance.exclusion_of(b.id) x where x.id is not null)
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
$function$;
