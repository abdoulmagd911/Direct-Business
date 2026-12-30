-- Landing 93 (V549): one sale counts once, and its cost with it. A real month of Direct Payments files showed that a
-- transaction comes in twice: as a line of the transaction list, and as a row of its own in the invoice export, under the
-- same number. Its expenses are keyed to that number too. The rows are stored as the files gave them, so Undo and reading
-- a file again work as before; these views read them as the one sale they are, whatever order the files came in.
-- No row is rewritten: one column is added, empty for what is already stored, and the rest is views and functions.

-- The invoice export marks a billing invoice itself: it has a tax invoice number and no sale branch, where a sale has a
-- branch. The import says so with the row, and only for a file that has both columns.
alter table work.import_record add column billing boolean not null default false;
comment on column work.import_record.billing is 'V549: the invoice file marks this row as a billing invoice. It bills sales and is never one.';

-- ================================================================ the imported units
-- A unit is the transaction (V1). Its own row in the invoice export says when it was made, what it is worth and whether
-- it is paid; the billing invoice that carries it says so only while the transaction's own row is not known. Without the
-- list, the row of the invoice export stands for the sale and takes the expenses keyed to its number.
create or replace view finance.import_unit_live with (security_invoker = true) as
select r.id, r.partner_id, r.batch_id, r.kind, r.transaction_ref, r.invoice_ref,
       coalesce(r.tax_no, o.tax_no) as tax_no,
       coalesce(o.record_date, r.record_date) as record_date,
       coalesce(o.amount_sar, r.amount_sar) as amount_sar,
       m.revenue_sar, m.cost_sar,
       case when o.id is null and x.id is null then r.profit_sar else m.revenue_sar - m.cost_sar end::numeric(19,2) as profit_sar,
       coalesce(r.promo_discount_sar, o.promo_discount_sar) as promo_discount_sar,
       m.source_promo, m.attribution_promo,
       r.missing_transaction and x.id is null as missing_transaction, r.missing_invoice,
       case when o.id is null and x.id is null then r.cost_pending else m.cost_sar is null end as cost_pending,
       case when o.id is null then r.provisional else not m.fully_paid and (r.provisional or o.provisional) end as provisional,
       m.fully_paid,
       case when o.id is null or (r.fully_paid and m.fully_paid and not o.fully_paid) then r.status_text
            else coalesce(o.status_text, r.status_text) end as status_text,
       r.direct_url,
       case when r.kind = 'transaction' or r.transaction_ref is not null then 'transaction' else 'standalone' end as mapped_kind,
       coalesce(r.transaction_ref, r.invoice_ref) as number,
       e.rule_id, e.kind as excluded_by, e.reason as excluded_reason, e.mode as excluded_mode,
       coalesce(e.row_level, false) as excluded_row_level,
       coalesce(mc.partner_id, mp.partner_id, r.partner_id) as eff_partner_id,
       case when mc.partner_id is not null then 'discount_code' when mp.partner_id is not null then 'client_id' end as merged_by,
       m.attribution_promo and mc.partner_id is null as promo_pool
from work.import_record r
-- the transaction's own row in the invoice export
left join work.import_record o on r.transaction_ref is not null and o.partner_id = r.partner_id and o.deleted_at is null
  and o.kind = 'invoice' and o.transaction_ref is null and o.invoice_ref = r.transaction_ref
-- the expenses of a sale the transaction list has not brought yet
left join work.import_record x on r.transaction_ref is null and x.partner_id = r.partner_id and x.deleted_at is null
  and x.kind = 'expense' and x.transaction_ref = r.invoice_ref
cross join lateral (
  select coalesce(o.revenue_sar, r.revenue_sar) as revenue_sar, coalesce(r.cost_sar, x.cost_sar) as cost_sar,
         coalesce(r.source_promo, o.source_promo) as source_promo,
         r.attribution_promo or coalesce(o.attribution_promo, false) as attribution_promo,
         case when o.id is null then r.fully_paid
              when coalesce(norm.fold(o.status_text), '') in ('cancelled', 'canceled', 'void', 'voided') then false
              else o.fully_paid or r.fully_paid end as fully_paid) m
left join finance.import_exclusion er on er.record_id = r.id
left join finance.import_exclusion eo on eo.record_id = o.id
-- a rule on either row holds; the one that hides comes first
left join lateral (
  select v.* from (values (er.rule_id, er.kind, er.reason, er.mode, er.row_level, 0),
                          (eo.rule_id, eo.kind, eo.reason, eo.mode, eo.row_level, 1)) v(rule_id, kind, reason, mode, row_level, o)
  where v.rule_id is not null order by v.mode is distinct from 'hide', v.o limit 1) e on true
left join lateral (
  select g.partner_id from finance.merge_rule g
  where g.deleted_at is null and g.kind = 'discount_code' and m.source_promo is not null
    and g.value_key = norm.code_key(m.source_promo) limit 1) mc on true
left join lateral (
  select g.partner_id from finance.merge_rule g
  join partner.identifier d on d.deleted_at is null and d.kind = 'payments_client_id' and d.partner_id = r.partner_id
    and d.value_key = g.value_key
  where g.deleted_at is null and g.kind = 'client_id'
    and not exists (select 1 from partner.identifier d2
                    where d2.deleted_at is null and d2.kind = 'payments_client_id' and d2.partner_id = r.partner_id
                      and not exists (select 1 from finance.merge_rule m2
                                      where m2.deleted_at is null and m2.kind = 'client_id' and m2.value_key = d2.value_key
                                        and m2.partner_id = g.partner_id)) limit 1) mp on true
where r.deleted_at is null and r.kind in ('transaction', 'invoice') and m.revenue_sar is not null
  -- a billing invoice, marked by its file or named by the list, and the transaction's own row are not units of their own
  and not (r.transaction_ref is null and r.billing)
  and not (r.kind = 'invoice' and r.transaction_ref is null
           and exists (select 1 from work.import_record t
                       where t.deleted_at is null and t.partner_id = r.partner_id and t.transaction_ref is not null
                         and t.invoice_ref = r.invoice_ref))
  and not (r.kind = 'invoice' and r.transaction_ref is null
           and exists (select 1 from work.import_record t
                       where t.deleted_at is null and t.partner_id = r.partner_id and t.kind <> 'expense'
                         and t.transaction_ref = r.invoice_ref));

-- ================================================================ across a close
-- A sale a closed month kept never counts again when its other row arrives.
create or replace view finance.import_again with (security_invoker = true) as
 WITH recorded AS MATERIALIZED (
         SELECT c.month,
            ((e.value ->> 'invoice_id'::text))::uuid AS id,
            ((e.value ->> 'partner_id'::text))::uuid AS partner_id,
            (e.value ->> 'unit_kind'::text) AS unit_kind,
            r.id AS record_id
           FROM ((finance.month_close c
             CROSS JOIN LATERAL jsonb_array_elements(c.snapshot) e(value))
             JOIN work.import_record r ON (((r.deleted_at IS NULL) AND (r.kind = ANY (ARRAY['transaction'::text, 'invoice'::text])) AND (r.partner_id IS DISTINCT FROM ((e.value ->> 'partner_id'::text))::uuid) AND (COALESCE(r.transaction_ref, r.invoice_ref) = (e.value ->> 'ref'::text)) AND ((r.transaction_ref IS NOT NULL) = ((e.value ->> 'unit_kind'::text) = 'transaction'::text)))))
          WHERE (c.deleted_at IS NULL)
        ), kept AS MATERIALIZED (
         SELECT k.id,
            k.month,
            k.partner_id,
            k.mapped_kind,
            k.transaction_ref,
            k.invoice_ref,
            k.number
           FROM finance.import_kept k
        ), gone AS MATERIALIZED (
         SELECT k.id,
            k.month,
            k.partner_id,
            k.mapped_kind,
            k.transaction_ref,
            k.invoice_ref,
            k.number
           FROM kept k
          WHERE (NOT (EXISTS ( SELECT 1
                   FROM finance.import_unit_live o
                  WHERE ((o.id = k.id) AND o.fully_paid AND (o.excluded_by IS NULL) AND (NOT o.promo_pool)))))
        ), rec AS MATERIALIZED (
         SELECT r.id,
            r.partner_id,
            r.transaction_ref,
            r.invoice_ref
           FROM work.import_record r
          WHERE ((r.deleted_at IS NULL) AND (r.kind = ANY (ARRAY['transaction'::text, 'invoice'::text])) AND (EXISTS ( SELECT 1
                   FROM finance.month_close c
                  WHERE ((c.deleted_at IS NULL) AND (c.import_snapshot IS NOT NULL)))))
        ), part AS MATERIALIZED (
         SELECT r.id,
            r.partner_id,
            r.invoice_ref
           FROM rec r
          WHERE (r.transaction_ref IS NOT NULL)
        ), same AS (
         SELECT r.id,
            g.id AS kept_id
           FROM (gone g
             JOIN rec r ON (((r.transaction_ref = g.number) AND (g.mapped_kind = 'transaction'::text))))
        UNION ALL
         SELECT r.id,
            g.id
           FROM (gone g
             JOIN rec r ON (((r.invoice_ref = g.invoice_ref) AND ((r.transaction_ref IS NULL) OR (g.transaction_ref IS NULL)))))
        UNION ALL
         -- the sale was kept as its own row of the invoice export, and the list brought the transaction later; or the
         -- transaction was kept, and only its own row is left
         SELECT r.id,
            g.id
           FROM (gone g
             JOIN rec r ON (((g.transaction_ref IS NULL) AND (r.transaction_ref = g.invoice_ref))))
        UNION ALL
         SELECT r.id,
            g.id
           FROM (gone g
             JOIN rec r ON (((r.transaction_ref IS NULL) AND (r.invoice_ref = g.transaction_ref))))
        UNION ALL
         SELECT r.id,
            k.id
           FROM (kept k
             JOIN part r ON (((r.partner_id = k.partner_id) AND (r.invoice_ref = k.invoice_ref) AND (k.transaction_ref IS NULL))))
        )
 SELECT r.id,
    r.kept_id,
    r.month,
    r.same_partner
   FROM ( SELECT DISTINCT ON (r_1.id) r_1.id,
            k.id AS kept_id,
            k.month,
            (k.partner_id = r_1.partner_id) AS same_partner
           FROM ((same s
             JOIN rec r_1 ON ((r_1.id = s.id)))
             JOIN kept k ON ((k.id = s.kept_id)))
          WHERE (NOT (EXISTS ( SELECT 1
                   FROM kept o
                  WHERE (o.id = r_1.id))))
          ORDER BY r_1.id, (k.partner_id = r_1.partner_id) DESC, k.month, k.id) r
UNION ALL
 SELECT DISTINCT ON (d.record_id) d.record_id AS id,
    d.id AS kept_id,
    d.month,
    false AS same_partner
   FROM recorded d
  WHERE ((NOT (EXISTS ( SELECT 1
           FROM finance.money_row_live o
          WHERE (o.counted AND (o.invoice_id = d.id) AND (o.unit_kind = d.unit_kind))))) AND (NOT (EXISTS ( SELECT 1
           FROM same s
          WHERE (s.id = d.record_id)))) AND (NOT (EXISTS ( SELECT 1
           FROM kept k
          WHERE (k.id = d.record_id)))))
  ORDER BY 1, 3, 2;

-- ================================================================ the self-check
create or replace view finance.counts_twice with (security_invoker = true) as
 WITH mr AS MATERIALIZED (
         SELECT m.invoice_id,
            m.unit_kind,
            m.ref,
            m.dpin,
            m.partner_id,
            m.match_state,
            m.month_on,
            m.quarter_on,
            m.created_on,
            m.paid_on,
            m.channel,
            m.channel_credits_owner,
            m.pay_state,
            m.paid,
            m.audit_required,
            m.commission,
            m.counted,
            m.excluded_by,
            m.excluded_reason,
            m.revenue,
            m.cost,
            m.cost_status,
            m.provisional,
            m.profit,
            m.loss,
            m.fee_on_monthly_invoice,
            m.payment_type,
            m.estimate,
            m.segment,
            m.segment_id
           FROM finance.money_row m
        ), unit AS MATERIALIZED (
         SELECT 'recorded'::text AS source,
            m.invoice_id AS id,
            m.partner_id,
            m.created_on AS day,
            m.revenue,
                CASE
                    WHEN (m.unit_kind = 'transaction'::text) THEN upper(m.ref)
                    ELSE NULL::text
                END AS txn,
                CASE
                    WHEN (m.unit_kind <> 'transaction'::text) THEN upper(m.ref)
                    ELSE NULL::text
                END AS inv
           FROM mr m
          WHERE m.counted
        UNION ALL
         SELECT 'import'::text,
            i.id,
            i.eff_partner_id,
            i.record_date,
            i.revenue_sar,
            upper(i.transaction_ref) AS upper,
            upper(i.invoice_ref) AS upper
           FROM finance.import_unit i
          WHERE (i.fully_paid AND (i.excluded_by IS NULL) AND (NOT i.promo_pool) AND (i.record_date IS NOT NULL) AND (i.frozen OR (NOT (EXISTS ( SELECT 1
                   FROM mr m
                  WHERE ((m.counted OR (m.excluded_by IS NOT NULL)) AND (m.partner_id = i.partner_id) AND (m.unit_kind = i.mapped_kind) AND (m.ref = i.number)))))))
        ), twice AS (
         SELECT a.txn AS number,
            a.source,
            a.id,
            a.partner_id,
            a.day,
            a.revenue,
            b.source AS other_source,
            b.id AS other_id,
            b.partner_id AS other_partner_id
           FROM (unit a
             JOIN unit b ON (((b.txn = a.txn) AND ((b.source <> a.source) OR (b.id <> a.id)))))
        UNION ALL
         SELECT a.inv,
            a.source,
            a.id,
            a.partner_id,
            a.day,
            a.revenue,
            b.source,
            b.id,
            b.partner_id
           FROM (unit a
             JOIN unit b ON (((b.inv = a.inv) AND ((b.source <> a.source) OR (b.id <> a.id)) AND ((a.txn IS NULL) OR (b.txn IS NULL) OR ((a.txn <> b.txn) AND (a.partner_id IS DISTINCT FROM b.partner_id))))))
        UNION ALL
         -- a transaction and its own row of the invoice export share the number: whichever door they came by, one sale
         SELECT coalesce(a.txn, a.inv),
            a.source,
            a.id,
            a.partner_id,
            a.day,
            a.revenue,
            b.source,
            b.id,
            b.partner_id
           FROM (unit a
             JOIN unit b ON ((((a.txn IS NULL) AND (b.txn = a.inv)) OR ((b.txn IS NULL) AND (b.inv = a.txn)))))
        )
 SELECT number,
    source,
    id,
    partner_id,
    day,
    revenue,
    other_source,
    other_id,
    other_partner_id
   FROM twice t;
