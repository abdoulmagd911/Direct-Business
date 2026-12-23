-- Landing 87 (V540): closing a month locks every unit it counted, the imported ones too. V610 and V620 say a closed month
-- keeps what it counted and never changes, and that later news is a dated note. Until now the close kept only the
-- invoices recorded here; an imported invoice changed, added, excluded or removed afterwards moved the closed month's
-- figures and nothing said so. The close now keeps both, every figure of a closed month reads what was kept, and every
-- later difference is listed under the month. Forward only (V103); no row is rewritten: a month closed before this
-- migration keeps the snapshot it has, and its imported units go on being read as they are.

-- ================================================================ what a close keeps of the imported units
alter table finance.month_close add column import_snapshot jsonb;
comment on column finance.month_close.import_snapshot is
  'V540: the imported units the month counted, as at the close; it never changes. Empty (null) for a month closed before Landing 87.';

create or replace function finance.month_close_fixed() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if TG_OP = 'DELETE' or new.deleted_at is distinct from old.deleted_at then
    raise exception using errcode = 'P0001', message = 'finance.month_never_reopens', detail = old.month::text;
  end if;
  if new.snapshot is distinct from old.snapshot or new.import_snapshot is distinct from old.import_snapshot
     or new.month is distinct from old.month then
    raise exception using errcode = 'P0001', message = 'finance.snapshot_never_changes';
  end if;
  return new;
end
$$;

-- ================================================================ the imported units as they are now
-- The view the figures read until today, unchanged, under a name that says what it is.
create view finance.import_unit_live with (security_invoker = true) as
 SELECT r.id,
    r.partner_id,
    r.batch_id,
    r.kind,
    r.transaction_ref,
    r.invoice_ref,
    r.tax_no,
    r.record_date,
    r.amount_sar,
    r.revenue_sar,
    r.cost_sar,
    r.profit_sar,
    r.promo_discount_sar,
    r.source_promo,
    r.attribution_promo,
    r.missing_transaction,
    r.missing_invoice,
    r.cost_pending,
    r.provisional,
    r.fully_paid,
    r.status_text,
    r.direct_url,
        CASE
            WHEN r.kind = 'transaction'::text THEN 'transaction'::text
            WHEN r.transaction_ref IS NOT NULL THEN 'transaction'::text
            ELSE 'standalone'::text
        END AS mapped_kind,
    COALESCE(r.transaction_ref, r.invoice_ref) AS number,
    e.rule_id,
    e.kind AS excluded_by,
    e.reason AS excluded_reason,
    e.mode AS excluded_mode,
    COALESCE(e.row_level, false) AS excluded_row_level,
    COALESCE(mc.partner_id, mp.partner_id, r.partner_id) AS eff_partner_id,
        CASE
            WHEN mc.partner_id IS NOT NULL THEN 'discount_code'::text
            WHEN mp.partner_id IS NOT NULL THEN 'client_id'::text
            ELSE NULL::text
        END AS merged_by,
    r.attribution_promo AND mc.partner_id IS NULL AS promo_pool
   FROM work.import_record r
     LEFT JOIN finance.import_exclusion e ON e.record_id = r.id
     LEFT JOIN LATERAL ( SELECT m.partner_id
           FROM finance.merge_rule m
          WHERE m.deleted_at IS NULL AND m.kind = 'discount_code'::text AND r.source_promo IS NOT NULL AND m.value_key = norm.code_key(r.source_promo)
         LIMIT 1) mc ON true
     LEFT JOIN LATERAL ( SELECT m.partner_id
           FROM finance.merge_rule m
             JOIN partner.identifier d ON d.deleted_at IS NULL AND d.kind = 'payments_client_id'::text AND d.partner_id = r.partner_id AND d.value_key = m.value_key
          WHERE m.deleted_at IS NULL AND m.kind = 'client_id'::text AND NOT (EXISTS ( SELECT 1
                   FROM partner.identifier d2
                  WHERE d2.deleted_at IS NULL AND d2.kind = 'payments_client_id'::text AND d2.partner_id = r.partner_id AND NOT (EXISTS ( SELECT 1
                           FROM finance.merge_rule m2
                          WHERE m2.deleted_at IS NULL AND m2.kind = 'client_id'::text AND m2.value_key = d2.value_key AND m2.partner_id = m.partner_id))))
         LIMIT 1) mp ON true
  WHERE r.deleted_at IS NULL AND (r.kind = ANY (ARRAY['transaction'::text, 'invoice'::text])) AND r.revenue_sar IS NOT NULL AND NOT (r.kind = 'invoice'::text AND r.transaction_ref IS NULL AND (EXISTS ( SELECT 1
           FROM work.import_record t
          WHERE t.deleted_at IS NULL AND t.partner_id = r.partner_id AND t.transaction_ref IS NOT NULL AND t.invoice_ref = r.invoice_ref)));

-- ================================================================ what the closed months kept of them
create view finance.import_kept with (security_invoker = true) as
select c.month, k.*
from finance.month_close c
cross join lateral pg_catalog.jsonb_to_recordset(c.import_snapshot) as k(
    id uuid, partner_id uuid, kind text, transaction_ref text, invoice_ref text, tax_no text, record_date date,
    amount_sar numeric(19,2), revenue_sar numeric(19,2), cost_sar numeric(19,2), profit_sar numeric(19,2),
    promo_discount_sar numeric(19,2), source_promo text, mapped_kind text, number text,
    eff_partner_id uuid, merged_by text)
where c.deleted_at is null and c.import_snapshot is not null;
comment on view finance.import_kept is 'V540: the imported units the closed months kept, one row each, as at the close.';

-- One sale counts once, across a close too. A row that arrives after the close and is the same document as a kept unit
-- (the transactions of an invoice kept whole; an import undone and read again; an invoice excluded there and imported
-- where it belongs) stands for the kept unit: it never counts a second time, whatever month it is dated in. Two
-- organisations' rows whose own kept row still counts are left as they are (V542).
create view finance.import_again with (security_invoker = true) as
with kept as materialized (
  select k.id, k.month, k.partner_id, k.mapped_kind, k.transaction_ref, k.invoice_ref, k.number from finance.import_kept k
),
gone as materialized (
  select k.* from kept k
  where not exists (select 1 from finance.import_unit_live o
                    where o.id = k.id and o.fully_paid and o.excluded_by is null and not o.promo_pool)
),
-- read once: joined straight to the table, the planner reads the table again for every kept unit
rec as materialized (
  select r.id, r.partner_id, r.transaction_ref, r.invoice_ref from work.import_record r
  where r.deleted_at is null and r.kind in ('transaction', 'invoice')
    and exists (select 1 from finance.month_close c where c.deleted_at is null and c.import_snapshot is not null)
),
part as materialized (select r.id, r.partner_id, r.invoice_ref from rec r where r.transaction_ref is not null),
same as (
  select r.id, g.id as kept_id from gone g join rec r
    on r.transaction_ref = g.number and g.mapped_kind = 'transaction'
  union all
  select r.id, g.id from gone g join rec r
    on r.invoice_ref = g.invoice_ref and (r.transaction_ref is null or g.transaction_ref is null)
  union all
  -- an invoice kept whole: its first transaction fills the kept row, and every other one is a part of what was kept
  select r.id, k.id from kept k join part r
    on r.partner_id = k.partner_id and r.invoice_ref = k.invoice_ref and k.transaction_ref is null
)
select distinct on (r.id) r.id, k.id as kept_id, k.month, k.partner_id = r.partner_id as same_partner
from same s
join rec r on r.id = s.id
join kept k on k.id = s.kept_id
where not exists (select 1 from kept o where o.id = r.id)
order by r.id, k.partner_id = r.partner_id desc, k.month, k.id;
comment on view finance.import_again is
  'V540: the imported rows that are the same document as a unit a closed month kept, and which unit that is.';

-- ================================================================ the imported units the figures read
-- One place decides it, so every tile, list and total follows (V611): a unit a closed month kept is answered as it was
-- kept, in that month and in no other; a unit that is new to a closed month, or that stands for a kept one, does not
-- count (`late_paid`: it is paid, and it is listed as late); everything else is as it is now. `frozen` marks a kept
-- unit: an invoice recorded here later with the same number never takes it out of its closed month.
create or replace view finance.import_unit with (security_invoker = true) as
with kept as (
  select * from finance.import_kept
),
closed as (
  select c.month from finance.month_close c where c.deleted_at is null and c.import_snapshot is not null
)
select r.id, r.partner_id, r.batch_id, r.kind, r.transaction_ref, r.invoice_ref, r.tax_no, r.record_date, r.amount_sar,
       r.revenue_sar, r.cost_sar, r.profit_sar, r.promo_discount_sar, r.source_promo, r.attribution_promo,
       r.missing_transaction, r.missing_invoice, r.cost_pending, r.provisional,
       r.fully_paid and cl.month is null and g.id is null as fully_paid,
       r.status_text, r.direct_url, r.mapped_kind, r.number, r.rule_id, r.excluded_by, r.excluded_reason, r.excluded_mode,
       r.excluded_row_level, r.eff_partner_id, r.merged_by, r.promo_pool,
       false as frozen,
       r.fully_paid and (cl.month is not null or g.id is not null) as late_paid
from finance.import_unit_live r
left join closed cl on cl.month = pg_catalog.date_trunc('month', r.record_date::timestamp)::date
left join finance.import_again g on g.id = r.id
where not exists (select 1 from kept k where k.id = r.id)
union all
select k.id, k.partner_id, r.batch_id, k.kind, k.transaction_ref, k.invoice_ref, k.tax_no, k.record_date, k.amount_sar,
       k.revenue_sar, k.cost_sar, k.profit_sar, k.promo_discount_sar, k.source_promo, false,
       k.transaction_ref is null, k.invoice_ref is null, k.cost_sar is null, k.cost_sar is null,
       true,
       r.status_text, r.direct_url, k.mapped_kind, k.number, null::uuid, null::text, null::text, null::text,
       false, k.eff_partner_id, k.merged_by, false,
       true, false
from kept k
join work.import_record r on r.id = k.id;

-- ================================================================ closing a month (V620)
create or replace function finance.month_close_do(p_month date, p_note text)
 returns jsonb
language plpgsql
 security definer
 set search_path = ''
as $$
declare
  me uuid := authz.require('finance', 'full');
  m date := pg_catalog.date_trunc('month', p_month::timestamp)::date;
  snap jsonb;
  imported jsonb;
  rid uuid;
begin
  if m >= pg_catalog.date_trunc('month', core.riyadh_today()::timestamp)::date then
    raise exception using errcode = 'P0001', message = 'finance.month_not_over', detail = m::text;
  end if;
  if exists (select 1 from finance.month_close c where c.month = m and c.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'finance.month_closed', detail = m::text;
  end if;
  perform audit.begin('ui', 'finance.month_closed', pg_catalog.jsonb_build_object('month', m), p_note);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('invoice_id', r.invoice_id, 'unit_kind', r.unit_kind,
                                                                    'ref', r.ref, 'revenue', r.revenue, 'cost', r.cost,
                                                                    'cost_status', r.cost_status,
                                                                    'partner_id', r.partner_id,
                                                                    'channel_credits_owner', r.channel_credits_owner,
                                                                    'segment_id', r.segment_id,
                                                                    'created_on', r.created_on)
                                       order by r.ref, r.unit_kind), '[]'::jsonb)
  into snap from finance.money_row_live r where r.counted and r.month_on = m
    -- a unit a month closed earlier has kept stays there, whatever its date says now
    and not exists (select 1 from finance.month_close c cross join pg_catalog.jsonb_array_elements(c.snapshot) e
                    where c.deleted_at is null and e ->> 'invoice_id' = r.invoice_id::text and e ->> 'unit_kind' = r.unit_kind)
    -- nor one that is the same document as a kept unit: the figures do not count it either
    and exists (select 1 from finance.money_row x where x.counted and x.invoice_id = r.invoice_id and x.unit_kind = r.unit_kind);
  -- the imported units the month counts, by the very test its figures use
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', r.id, 'partner_id', r.partner_id, 'kind', r.kind, 'transaction_ref', r.transaction_ref,
           'invoice_ref', r.invoice_ref, 'tax_no', r.tax_no, 'record_date', r.record_date, 'amount_sar', r.amount_sar,
           'revenue_sar', r.revenue_sar, 'cost_sar', r.cost_sar, 'profit_sar', r.profit_sar,
           'promo_discount_sar', r.promo_discount_sar, 'source_promo', r.source_promo, 'mapped_kind', r.mapped_kind,
           'number', r.number, 'eff_partner_id', r.eff_partner_id, 'merged_by', r.merged_by)
         order by r.number, r.id), '[]'::jsonb)
  into imported from finance.import_unit r
  where r.fully_paid and r.excluded_by is null and not r.promo_pool and not r.frozen
    and r.record_date >= m and r.record_date < (m + interval '1 month')::date
    and not exists (select 1 from finance.money_row x where (x.counted or x.excluded_by is not null)
                    and x.partner_id = r.partner_id and x.unit_kind = r.mapped_kind and x.ref = r.number);
  insert into finance.month_close (month, closed_by, snapshot, import_snapshot, note, created_by)
  values (m, me, snap, imported, p_note, me) returning id into rid;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', rid, 'month', m, 
    'units', pg_catalog.jsonb_array_length(snap) + pg_catalog.jsonb_array_length(imported));
end
$$;

-- ================================================================ the money rows of a closed month
-- Three gaps of the invoices recorded here, closed in the one view everything reads: an invoice removed or given another
-- date after the close keeps its day, so the figures asked for by dates still find it; one given another date does not
-- count a second time in its new month; and one excluded after the close still counts where it was kept.
create or replace view finance.money_row_calc with (security_invoker = true) as
 WITH live AS MATERIALIZED (
         SELECT l.*
           FROM finance.money_row_live l
        ), closed AS (
         SELECT c.month
           FROM finance.month_close c
          WHERE c.deleted_at IS NULL
        ), snap AS (
         SELECT c.month,
            (e.value ->> 'invoice_id'::text)::uuid AS invoice_id,
            e.value ->> 'unit_kind'::text AS unit_kind,
            e.value ->> 'ref'::text AS ref,
            (e.value ->> 'revenue'::text)::numeric AS revenue,
            (e.value ->> 'cost'::text)::numeric AS cost,
            e.value ->> 'cost_status'::text AS cost_status,
            e.value ? 'partner_id'::text AS kept_who,
            (e.value ->> 'partner_id'::text)::uuid AS partner_id,
            (e.value ->> 'channel_credits_owner'::text)::boolean AS channel_credits_owner,
            e.value ? 'segment_id'::text AS kept_segment,
            (e.value ->> 'segment_id'::text)::uuid AS segment_id,
            COALESCE((e.value ->> 'created_on'::text)::date, c.month) AS created_on
           FROM finance.month_close c
             CROSS JOIN LATERAL jsonb_array_elements(c.snapshot) e(value)
          WHERE c.deleted_at IS NULL
        ), again AS MATERIALIZED (
         -- typed again after the close: the same document as an imported unit a closed month kept, or as one recorded
         -- here that a closed month kept and that was removed since
         SELECT r.invoice_id, r.unit_kind
           FROM live r
             JOIN finance.import_kept k ON k.partner_id = r.partner_id AND k.mapped_kind = r.unit_kind AND k.number = r.ref
        UNION
         SELECT r.invoice_id, r.unit_kind
           FROM live r
             JOIN snap k ON k.unit_kind = r.unit_kind AND k.ref = r.ref AND k.invoice_id <> r.invoice_id
              AND NOT k.partner_id IS DISTINCT FROM r.partner_id
             LEFT JOIN live o ON o.invoice_id = k.invoice_id AND o.unit_kind = k.unit_kind AND o.counted
          WHERE o.invoice_id IS NULL
        )
 SELECT r.invoice_id,
    r.unit_kind,
    r.ref,
    r.dpin,
        CASE
            WHEN s.kept_who THEN s.partner_id
            ELSE r.partner_id
        END AS partner_id,
    r.match_state,
    r.month_on,
    r.quarter_on,
    r.created_on,
    r.paid_on,
    r.channel,
        CASE
            WHEN s.kept_who THEN s.channel_credits_owner
            ELSE r.channel_credits_owner
        END AS channel_credits_owner,
    r.pay_state,
    r.paid,
    r.audit_required,
    r.commission,
        CASE
            WHEN s.invoice_id IS NOT NULL THEN true
            ELSE r.counted AND cl.month IS NULL AND ag.invoice_id IS NULL AND NOT (EXISTS ( SELECT 1
               FROM snap k
              WHERE k.invoice_id = r.invoice_id AND k.unit_kind = r.unit_kind))
        END AS counted,
    CASE WHEN s.invoice_id IS NULL THEN r.excluded_by END AS excluded_by,
    CASE WHEN s.invoice_id IS NULL THEN r.excluded_reason END AS excluded_reason,
        CASE
            WHEN s.invoice_id IS NULL THEN r.revenue
            ELSE s.revenue
        END AS revenue,
        CASE
            WHEN s.invoice_id IS NULL THEN r.cost
            ELSE s.cost
        END AS cost,
        CASE
            WHEN s.invoice_id IS NULL THEN r.cost_status
            ELSE s.cost_status
        END AS cost_status,
        CASE
            WHEN s.invoice_id IS NULL THEN r.provisional
            ELSE s.cost_status = 'provisional'::text
        END AS provisional,
        CASE
            WHEN s.invoice_id IS NULL THEN r.profit
            ELSE s.revenue - s.cost
        END AS profit,
        CASE
            WHEN s.invoice_id IS NULL THEN r.loss
            ELSE (s.revenue - s.cost) < 0::numeric
        END AS loss,
    r.fee_on_monthly_invoice,
    r.payment_type,
    r.estimate,
    ( SELECT t.key
           FROM partner.side_type t
          WHERE t.id = g.segment_id) AS segment,
    g.segment_id
   FROM live r
     LEFT JOIN closed cl ON cl.month = r.month_on
     LEFT JOIN again ag ON ag.invoice_id = r.invoice_id AND ag.unit_kind = r.unit_kind
     LEFT JOIN snap s ON s.month = r.month_on AND s.invoice_id = r.invoice_id AND s.unit_kind = r.unit_kind
     CROSS JOIN LATERAL ( SELECT
                CASE
                    WHEN s.kept_segment THEN s.segment_id
                    WHEN s.kept_who THEN measure.client_segment(s.partner_id)
                    ELSE r.segment_id
                END AS segment_id
         OFFSET 0) g
UNION ALL
 SELECT s.invoice_id,
    s.unit_kind,
    s.ref,
    NULL::text AS dpin,
    s.partner_id,
    NULL::text AS match_state,
    s.month AS month_on,
    date_trunc('quarter'::text, s.month::timestamp without time zone)::date AS quarter_on,
    s.created_on,
    NULL::date AS paid_on,
    NULL::text AS channel,
    s.channel_credits_owner,
    NULL::text AS pay_state,
    true AS paid,
    NULL::boolean AS audit_required,
    NULL::boolean AS commission,
    true AS counted,
    NULL::text AS excluded_by,
    NULL::text AS excluded_reason,
    s.revenue,
    s.cost,
    s.cost_status,
    s.cost_status = 'provisional'::text AS provisional,
    s.revenue - s.cost AS profit,
    (s.revenue - s.cost) < 0::numeric AS loss,
    s.unit_kind = 'monthly_fee'::text AS fee_on_monthly_invoice,
    NULL::text AS payment_type,
    NULL::numeric AS estimate,
    ( SELECT t.key
           FROM partner.side_type t
          WHERE t.id =
                CASE
                    WHEN s.kept_segment THEN s.segment_id
                    ELSE measure.client_segment(s.partner_id)
                END) AS segment,
        CASE
            WHEN s.kept_segment THEN s.segment_id
            ELSE measure.client_segment(s.partner_id)
        END AS segment_id
   FROM snap s
  WHERE NOT (EXISTS ( SELECT 1
           FROM live r
          WHERE r.month_on = s.month AND r.invoice_id = s.invoice_id AND r.unit_kind = s.unit_kind));

-- ================================================================ what changed after a close (V610, V620)
-- The same list for both kinds of unit. `moved` is new: the unit's date is now in another month, and it stays where it
-- was counted.
create or replace view finance.late_change with (security_invoker = true) as
with snap as (
  select c.month, (e ->> 'invoice_id')::uuid as invoice_id, e ->> 'unit_kind' as unit_kind, e ->> 'ref' as ref,
         (e ->> 'revenue')::numeric as revenue, (e ->> 'cost')::numeric as cost
  from finance.month_close c cross join lateral pg_catalog.jsonb_array_elements(c.snapshot) e
  where c.deleted_at is null
),
live as materialized (
  select r.month_on, r.invoice_id, r.unit_kind, r.ref, r.partner_id, r.revenue, r.cost, r.counted, r.excluded_by
  from finance.money_row_live r where r.counted or r.excluded_by is not null
),
recorded as (
  select s.month, s.invoice_id, s.unit_kind, s.ref,
         case when n.invoice_id is null then 'dropped' when n.month_on <> s.month then 'moved'
              when s.revenue is distinct from n.revenue then 'revenue_changed' else 'cost_changed' end as change,
         coalesce(n.revenue, 0) - coalesce(s.revenue, 0) as revenue_change,
         coalesce(n.cost, 0) - coalesce(s.cost, 0) as cost_change
  from snap s
  left join live n on n.invoice_id = s.invoice_id and n.unit_kind = s.unit_kind and n.counted
  where n.invoice_id is null or n.month_on <> s.month
     or s.revenue is distinct from n.revenue or s.cost is distinct from n.cost
  union all
  select n.month_on, n.invoice_id, n.unit_kind, n.ref, 'late_paid', coalesce(n.revenue, 0), coalesce(n.cost, 0)
  from live n
  where n.counted and n.month_on in (select c.month from finance.month_close c where c.deleted_at is null)
    and not exists (select 1 from snap s where s.invoice_id = n.invoice_id and s.unit_kind = n.unit_kind)
    -- typed again with a kept imported unit's number: it is that unit's own later change, listed there
    and not exists (select 1 from finance.import_kept k where k.partner_id = n.partner_id and k.mapped_kind = n.unit_kind and k.number = n.ref)
),
kept as materialized (
  select k.month, k.id, k.partner_id, k.mapped_kind, k.number, k.revenue_sar as revenue, k.cost_sar as cost
  from finance.import_kept k
),
import_live as materialized (
  select pg_catalog.date_trunc('month', r.record_date::timestamp)::date as month_on, r.id, r.mapped_kind, r.number,
         r.revenue_sar as revenue, r.cost_sar as cost,
         coalesce(o.id, case when g.same_partner then g.kept_id end) as kept_id,
         case when not g.same_partner then g.month end as kept_month
  from finance.import_unit_live r
  left join kept o on o.id = r.id
  left join finance.import_again g on g.id = r.id
  where r.fully_paid and r.excluded_by is null and not r.promo_pool and r.record_date is not null
    and not exists (select 1 from live m where m.partner_id = r.partner_id and m.unit_kind = r.mapped_kind and m.ref = r.number)
),
-- what stands for each kept imported unit now: its own row, the transactions that took its place, or the invoice typed
-- here with its number
now_kept as (
  select x.kept_id, sum(x.revenue) as revenue,
         case when bool_and(x.cost is not null) then sum(x.cost) end as cost, bool_or(x.moved) as moved
  from (select i.kept_id, i.revenue, i.cost, i.month_on <> k.month as moved
        from import_live i join kept k on k.id = i.kept_id
        union all
        select k.id, m.revenue, m.cost, m.month_on <> k.month
        from live m join kept k on k.partner_id = m.partner_id and k.mapped_kind = m.unit_kind and k.number = m.ref
        where m.counted) x
  group by x.kept_id
),
imported as (
  select k.month, k.id as invoice_id, k.mapped_kind as unit_kind, k.number as ref,
         case when n.kept_id is null then 'dropped' when k.revenue is distinct from n.revenue then 'revenue_changed'
              when n.moved then 'moved' else 'cost_changed' end as change,
         coalesce(n.revenue, 0) - coalesce(k.revenue, 0) as revenue_change,
         coalesce(n.cost, 0) - coalesce(k.cost, 0) as cost_change
  from kept k
  left join now_kept n on n.kept_id = k.id
  where n.kept_id is null or n.moved
     or k.revenue is distinct from n.revenue or k.cost is distinct from n.cost
  union all
  select coalesce(n.kept_month, n.month_on), n.id, n.mapped_kind, n.number, 'late_paid', coalesce(n.revenue, 0), coalesce(n.cost, 0)
  from import_live n
  where n.kept_id is null
    and (n.kept_month is not null
         or n.month_on in (select c.month from finance.month_close c
                           where c.deleted_at is null and c.import_snapshot is not null))
)
select x.month, x.invoice_id, x.unit_kind, x.ref, x.change, x.revenue_change, x.cost_change,
       case x.change
         when 'late_paid' then i.paid_on
         when 'dropped' then (coalesce(i.updated_at, i.created_at) at time zone 'Asia/Riyadh')::date
         when 'moved' then (coalesce(i.updated_at, i.created_at) at time zone 'Asia/Riyadh')::date
         when 'revenue_changed' then (greatest(coalesce(i.updated_at, i.created_at),
                (select max(greatest(l.created_at, l.updated_at, l.deleted_at)) from finance.billing_link l
                 where l.billing_invoice_id = i.id)) at time zone 'Asia/Riyadh')::date
         else (select (max(coalesce(e.updated_at, e.created_at)) at time zone 'Asia/Riyadh')::date
               from finance.expense_line e where e.invoice_id = i.id)
       end as changed_on
from recorded x
left join finance.invoice i on i.id = x.invoice_id
union all
select x.month, x.invoice_id, x.unit_kind, x.ref, x.change, x.revenue_change, x.cost_change,
       (coalesce(r.deleted_at, r.updated_at, r.created_at) at time zone 'Asia/Riyadh')::date
from imported x
left join work.import_record r on r.id = x.invoice_id;

-- the closed months: what each kept, of both kinds, and what changed since
create or replace function finance.closed_months()
 returns jsonb
language plpgsql
 stable security definer
 set search_path = ''
 set jit = off
as $$
begin
  perform authz.require('finance', 'view');
  return coalesce((
    with late as materialized (select l.* from finance.late_change l)  -- worked out once, not once a month
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'month', c.month, 'closed_on', c.closed_on, 'closed_by', c.closed_by, 'note', c.note,
      'frozen', (select pg_catalog.jsonb_build_object(
                   'units', pg_catalog.count(*),
                   'revenue', coalesce(sum(u.revenue), 0),
                   'cost', coalesce(sum(u.cost), 0),
                   'profit', coalesce(sum(u.profit), 0))
                 from (select (e ->> 'revenue')::numeric as revenue, (e ->> 'cost')::numeric as cost,
                              (e ->> 'revenue')::numeric - (e ->> 'cost')::numeric as profit
                       from pg_catalog.jsonb_array_elements(c.snapshot) e
                       union all
                       select (e ->> 'revenue_sar')::numeric, (e ->> 'cost_sar')::numeric, (e ->> 'profit_sar')::numeric
                       from pg_catalog.jsonb_array_elements(coalesce(c.import_snapshot, '[]'::jsonb)) e) u),
      'late_changes', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                  'invoice_id', l.invoice_id, 'ref', l.ref, 'unit_kind', l.unit_kind, 'change', l.change,
                                  'revenue_change', l.revenue_change, 'cost_change', l.cost_change,
                                  'changed_on', l.changed_on) order by l.ref)
                                from late l where l.month = c.month), '[]'::jsonb))
      order by c.month desc)
    from finance.month_close c where c.deleted_at is null), '[]'::jsonb);
end
$$;

-- ================================================================ the figures: a kept unit stays in its closed month
-- An invoice recorded here hides the imported row with its number, so one sale counts once; it never hides a unit a
-- closed month has kept. The definitions are otherwise as they stood.
create or replace function finance.period_figures(p_from date, p_to date)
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
    with mr as materialized (select m.* from finance.money_row m),
    import_base as (
      select r.id, r.record_date, r.revenue_sar, r.cost_sar, r.profit_sar
      from finance.import_unit r
      where r.fully_paid and r.excluded_by is null and not r.promo_pool
        and r.record_date between p_from and p_to
        and (r.frozen or not exists (select 1 from mr m where (m.counted or m.excluded_by is not null)
                        and m.partner_id = r.partner_id and m.unit_kind = r.mapped_kind and m.ref = r.number))
    ),
    r as (
      select x.month_on, x.revenue, x.cost, x.profit, x.provisional, x.loss, x.estimate
      from mr x where x.counted and x.created_on between p_from and p_to
      union all
      select pg_catalog.date_trunc('month', i.record_date::timestamp)::date as month_on,
             i.revenue_sar as revenue, i.cost_sar as cost, i.profit_sar as profit,
             (i.cost_sar is null) as provisional, (i.profit_sar < 0) as loss, null::numeric as estimate
      from import_base i
    ),
    months as (
      select r.month_on, count(*)::int as units, sum(r.revenue) as revenue,
             coalesce(sum(r.cost) filter (where not r.provisional), 0) as cost,
             coalesce(sum(r.profit) filter (where not r.provisional), 0) as profit,
             count(*) filter (where r.provisional)::int as provisional_units,
             coalesce(sum(r.revenue) filter (where r.provisional), 0) as provisional_revenue,
             coalesce(sum(r.profit) filter (where r.provisional), 0) as provisional_profit,
             count(*) filter (where r.loss)::int as losses
      from r group by r.month_on
    )
    select pg_catalog.jsonb_build_object(
      'from', p_from, 'to', p_to,
      'units', (select pg_catalog.count(*) from r),
      'revenue', (select coalesce(sum(r.revenue), 0) from r),
      'cost', (select coalesce(sum(r.cost) filter (where not r.provisional), 0) from r),
      'profit', (select coalesce(sum(r.profit) filter (where not r.provisional), 0) from r),
      'provisional', pg_catalog.jsonb_build_object(
        'units', (select pg_catalog.count(*) from r where r.provisional),
        'revenue', (select coalesce(sum(r.revenue), 0) from r where r.provisional),
        'cost', (select case when pg_catalog.count(*) filter (where r.provisional) = 0 then 0::numeric
                             else null::numeric end from r),
        'profit', (select coalesce(sum(r.profit), 0) from r where r.provisional)),
      'losses', (select pg_catalog.count(*) from r where r.loss),
      'estimate', (select sum(r.estimate) from r where r.estimate is not null),
      'estimated_units', (select pg_catalog.count(*) from r where r.estimate is not null),
      'months', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m) order by m.month_on)
                          from months m), '[]'::jsonb))
  );
end
$$;

create or replace function finance.counted_by_month(p_from date, p_to date)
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
    with mr as materialized (select m.* from finance.money_row m),
    u as (
      select m.month_on, m.revenue,
             case when m.counted then 'counted' when m.excluded_by is not null then 'excluded' else 'not_paid' end as state
      from mr m
      where m.created_on between p_from and p_to
      union all
      select pg_catalog.date_trunc('month', i.record_date::timestamp)::date, i.revenue_sar,
             case when not i.fully_paid then 'not_paid'
                  when i.excluded_by is not null then 'excluded'
                  when i.promo_pool then 'promo_pool'
                  else 'counted' end
      from finance.import_unit i
      where i.record_date between p_from and p_to
        and i.excluded_mode is distinct from 'hide'
        and (i.frozen or not exists (select 1 from mr m where (m.counted or m.excluded_by is not null)
                        and m.partner_id = i.partner_id and m.unit_kind = i.mapped_kind and m.ref = i.number))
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

create or replace function finance.counted_by_month_filtered(p_from date, p_to date, p_partner uuid default null::uuid, p_client_id text default null::text, p_kind text default null::text, p_code text default null::text)
 returns jsonb
language plpgsql
 stable security definer
 set search_path = ''
 set jit = off
as $$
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
             case when not i.fully_paid then 'not_paid'
                  when i.excluded_by is not null then 'excluded'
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
        and (i.frozen or not exists (select 1 from mr m where (m.counted or m.excluded_by is not null)
                        and m.partner_id = i.partner_id and m.unit_kind = i.mapped_kind and m.ref = i.number))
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

create or replace view finance.money_service_row with (security_invoker = true) as
 WITH mr AS MATERIALIZED (
         SELECT m.*
           FROM finance.money_row m
        ), u AS (
         SELECT r.invoice_id,
            r.unit_kind,
            r.ref,
            r.month_on,
            r.revenue,
            r.cost,
            r.provisional
           FROM mr r
          WHERE r.counted
        UNION ALL
         SELECT i.id AS invoice_id,
            i.mapped_kind AS unit_kind,
            i.number AS ref,
            date_trunc('month'::text, i.record_date::timestamp without time zone)::date AS month_on,
            i.revenue_sar AS revenue,
            i.cost_sar AS cost,
            i.cost_sar IS NULL AS provisional
           FROM finance.import_unit i
          WHERE i.fully_paid AND i.excluded_by IS NULL AND NOT i.promo_pool AND i.record_date IS NOT NULL AND (i.frozen OR NOT (EXISTS ( SELECT 1
                   FROM mr m
                  WHERE (m.counted OR m.excluded_by IS NOT NULL) AND m.partner_id = i.partner_id AND m.unit_kind = i.mapped_kind AND m.ref = i.number)))
        ), lines AS (
         SELECT u.invoice_id,
            u.unit_kind,
                CASE
                    WHEN x.service_id IS NULL THEN 'no_service'::text
                    WHEN x.counts_as_income THEN 'service'::text
                    ELSE 'not_income'::text
                END AS part,
            x.service_id,
            x.total_sar
           FROM u
             JOIN finance.line_service x ON x.invoice_id = u.invoice_id AND NOT x.wallet
          WHERE u.unit_kind <> 'monthly_fee'::text
        ), parts AS (
         SELECT l.invoice_id,
            l.unit_kind,
            l.part,
            l.service_id,
            sum(l.total_sar) AS revenue
           FROM lines l
          GROUP BY l.invoice_id, l.unit_kind, l.part, l.service_id
        UNION ALL
         SELECT u.invoice_id,
            u.unit_kind,
            'not_split'::text AS text,
            NULL::uuid AS uuid,
            u.revenue - COALESCE(( SELECT sum(l.total_sar) AS sum
                   FROM lines l
                  WHERE l.invoice_id = u.invoice_id AND l.unit_kind = u.unit_kind), 0::numeric)
           FROM u
        ), shared AS (
         SELECT p.invoice_id,
            p.unit_kind,
            p.part,
            p.service_id,
            p.revenue,
            u.ref,
            u.month_on,
            u.provisional,
            u.cost AS unit_cost,
            u.revenue AS unit_revenue,
            round(u.cost *
                CASE
                    WHEN u.revenue = 0::numeric THEN 0::numeric
                    ELSE p.revenue / u.revenue
                END, 2) AS cost_part,
            row_number() OVER (PARTITION BY p.invoice_id, p.unit_kind ORDER BY (abs(p.revenue)) DESC, p.part, p.service_id) AS k
           FROM parts p
             JOIN u ON u.invoice_id = p.invoice_id AND u.unit_kind = p.unit_kind
          WHERE p.part <> 'not_split'::text OR p.revenue <> 0::numeric OR NOT (EXISTS ( SELECT 1
                   FROM lines l
                  WHERE l.invoice_id = p.invoice_id AND l.unit_kind = p.unit_kind))
        )
 SELECT invoice_id,
    unit_kind,
    ref,
    month_on,
    provisional,
    part,
    service_id,
    revenue,
    cost_part +
        CASE
            WHEN k = 1 THEN unit_cost - sum(cost_part) OVER (PARTITION BY invoice_id, unit_kind)
            ELSE 0::numeric
        END AS cost
   FROM shared s;
create or replace view finance.money_month with (security_invoker = true) as
 WITH import_base AS (
         SELECT r_1.id,
            r_1.record_date,
            r_1.revenue_sar,
            r_1.cost_sar,
            r_1.profit_sar
           FROM finance.import_unit r_1
          WHERE r_1.fully_paid AND r_1.excluded_by IS NULL AND NOT r_1.promo_pool AND r_1.record_date IS NOT NULL AND (r_1.frozen OR NOT (EXISTS ( SELECT 1
                   FROM finance.money_row m
                  WHERE (m.counted OR m.excluded_by IS NOT NULL) AND m.partner_id = r_1.partner_id AND m.unit_kind = r_1.mapped_kind AND m.ref = r_1.number)))
        ), r AS (
         SELECT x.month_on,
            x.revenue,
            x.cost,
            x.profit,
            x.provisional,
            x.loss
           FROM finance.money_row x
          WHERE x.counted
        UNION ALL
         SELECT date_trunc('month'::text, i.record_date::timestamp without time zone)::date AS month_on,
            i.revenue_sar AS revenue,
            i.cost_sar AS cost,
            i.profit_sar AS profit,
            i.cost_sar IS NULL AS provisional,
            i.profit_sar < 0::numeric AS loss
           FROM import_base i
        )
 SELECT month_on,
    count(*)::integer AS units,
    sum(revenue) AS revenue,
    COALESCE(sum(cost) FILTER (WHERE NOT provisional), 0::numeric) AS cost,
    COALESCE(sum(profit) FILTER (WHERE NOT provisional), 0::numeric) AS profit,
    count(*) FILTER (WHERE provisional)::integer AS provisional_units,
    COALESCE(sum(revenue) FILTER (WHERE provisional), 0::numeric) AS provisional_revenue,
    COALESCE(sum(profit) FILTER (WHERE provisional), 0::numeric) AS provisional_profit,
    count(*) FILTER (WHERE loss)::integer AS losses
   FROM r
  GROUP BY month_on;
create or replace function finance.reconciliation(p_from date, p_to date)
 returns jsonb
language plpgsql
 stable security definer
 set search_path = ''
 set jit = off
as $$
declare
  ov jsonb;
  ul jsonb;
  gaps jsonb := '[]'::jsonb;
  fig text;
  a numeric;
  b numeric;
begin
  perform authz.require('finance', 'view');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'period';
  end if;
  ov := finance.period_figures(p_from, p_to);
  ul := finance.unified_ledger_core(p_from, p_to, null, null, null, null, null);
  -- 1. the two sides, figure by figure (an empty cost is no cost: it agrees with 0)
  foreach fig in array array['units', 'revenue', 'cost', 'profit'] loop
    a := coalesce((ov ->> fig)::numeric, 0);
    b := coalesce((ul -> 'totals' ->> fig)::numeric, 0);
    if a <> b then
      gaps := gaps || pg_catalog.jsonb_build_object('kind', 'sides', 'figure', fig, 'left', a, 'right', b,
        'difference', a - b, 'failing', fig = 'units' or pg_catalog.abs(a - b) >= 1);
    end if;
  end loop;
  -- 2. a counted row whose profit is not its revenue less its cost
  gaps := gaps || coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', 'row_profit', 'number', r ->> 'number',
             'source', r ->> 'source', 'partner_id', r ->> 'partner_id',
             'left', (r ->> 'profit')::numeric, 'right', (r ->> 'revenue')::numeric - (r ->> 'cost')::numeric,
             'difference', (r ->> 'profit')::numeric - ((r ->> 'revenue')::numeric - (r ->> 'cost')::numeric),
             'failing', pg_catalog.abs((r ->> 'profit')::numeric - ((r ->> 'revenue')::numeric - (r ->> 'cost')::numeric)) >= 1)
           order by r ->> 'number')
    from pg_catalog.jsonb_array_elements(ul -> 'rows') r
    where coalesce((r ->> 'counted')::boolean, true)
      and (r ->> 'revenue') is not null and (r ->> 'cost') is not null and (r ->> 'profit') is not null
      and (r ->> 'profit')::numeric <> (r ->> 'revenue')::numeric - (r ->> 'cost')::numeric), '[]'::jsonb);
  -- 3. an imported row whose cost is not the sum of its own expense lines
  gaps := gaps || coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', 'cost_lines', 'number', u.number, 'source', 'import',
             'partner_id', u.partner_id, 'left', u.cost_sar, 'right', k.lines,
             'difference', coalesce(u.cost_sar, 0) - k.lines,
             'failing', pg_catalog.abs(coalesce(u.cost_sar, 0) - k.lines) >= 1) order by u.number)
    from finance.import_unit u
    join work.import_record c on c.id = u.id
    join lateral (select pg_catalog.sum(pg_catalog.split_part(x, '|', 1)::numeric) as lines
                  from pg_catalog.unnest(c.expense_keys) x) k on true
    -- a closed month's row keeps the cost it was closed with; its later expense lines are a late change, not a gap
    where not u.frozen and u.record_date between p_from and p_to and pg_catalog.cardinality(c.expense_keys) > 0
      and coalesce(u.cost_sar, 0) <> k.lines), '[]'::jsonb);
  -- 4. the organisations' lines add up to the Ledger's own total
  for fig in select pg_catalog.unnest(array['revenue', 'cost', 'profit']) loop
    a := coalesce((select pg_catalog.sum((c ->> fig)::numeric) from pg_catalog.jsonb_array_elements(ul -> 'by_company') c), 0);
    b := coalesce((ul -> 'totals' ->> fig)::numeric, 0);
    if a <> b then
      gaps := gaps || pg_catalog.jsonb_build_object('kind', 'organisations', 'figure', fig, 'left', a, 'right', b,
        'difference', a - b, 'failing', pg_catalog.abs(a - b) >= 1);
    end if;
  end loop;
  return pg_catalog.jsonb_build_object(
    'from', p_from, 'to', p_to,
    'overview', pg_catalog.jsonb_build_object('units', (ov ->> 'units')::int, 'revenue', (ov ->> 'revenue')::numeric,
      'cost', (ov ->> 'cost')::numeric, 'profit', (ov ->> 'profit')::numeric),
    'ledger', pg_catalog.jsonb_build_object('units', (ul -> 'totals' ->> 'units')::int,
      'revenue', (ul -> 'totals' ->> 'revenue')::numeric, 'cost', (ul -> 'totals' ->> 'cost')::numeric,
      'profit', (ul -> 'totals' ->> 'profit')::numeric),
    'gaps', gaps,
    'agrees', pg_catalog.jsonb_array_length(gaps) = 0,
    'failing', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(gaps) g where (g ->> 'failing')::boolean),
    'rows_truncated', coalesce((ul ->> 'truncated')::boolean, false));
end
$$;

create or replace function finance.ageing(p_partner uuid default null::uuid, p_all boolean default false)
 returns jsonb
language plpgsql
 stable security definer
 set search_path = ''
 set jit = off
as $$
declare
  today date := core.riyadh_today();
  steps jsonb := core.setting_at('finance.ageing_days', null, today);
  first_step int := (steps ->> 'first')::int;
  second_step int := (steps ->> 'second')::int;
  third_step int := (steps ->> 'third')::int;
begin
  perform authz.require('finance', 'view');
  return (
    with owed as (
      -- recorded here: what finance.receivable says is still owed
      select 'manual'::text as source, r.ref as number, r.kind, r.partner_id, r.issued_on, r.due_date,
             r.outstanding, (select d.deal_type from finance.invoice_deal(r.invoice_id, r.partner_id) d) as deal_type
      from finance.receivable r
      where r.outstanding > 0 and (p_partner is null or r.partner_id = p_partner)
      union all
      -- imported: a row not confirmed paid owes its amount (its receipts are not read), as it stands today:
      -- a closed month is about what counted, never about what is owed
      select 'import', u.number, u.mapped_kind, u.eff_partner_id, u.record_date, null::date,
             u.amount_sar, (select d.deal_type from finance.import_deal(u.id) d)
      from finance.import_unit_live u
      where not u.fully_paid and u.excluded_by is null and coalesce(u.amount_sar, 0) > 0
        and coalesce(norm.fold(u.status_text), '') not in ('cancelled', 'canceled', 'void', 'voided', 'draft')
        and (p_partner is null or u.eff_partner_id = p_partner)
        and not exists (select 1 from finance.invoice i where i.deleted_at is null and norm.fold(i.ref) = norm.fold(u.number))
    ),
    aged as (
      select o.*, greatest(today - o.issued_on, 0) as age_days,
             case when o.issued_on is null then 'no_date'
                  when today - o.issued_on <= first_step then 'days_0_30'
                  when today - o.issued_on <= second_step then 'days_31_60'
                  when today - o.issued_on <= third_step then 'days_61_90'
                  else 'days_over_90' end as bucket
      from owed o
      where p_all or o.deal_type = 'postpaid' or o.deal_type is null
    ),
    named as (
      select a.*, p.number as partner_number, p.trade_name_en, p.trade_name_ar,
             pg_catalog.row_number() over (order by a.age_days desc nulls last, a.outstanding desc, a.number) as o
      from aged a left join partner.partner p on p.id = a.partner_id
    )
    select pg_catalog.jsonb_build_object(
      'as_of', today, 'partner', p_partner, 'all', p_all, 'steps', steps,
      'outstanding', coalesce((select pg_catalog.sum(outstanding) from named), 0),
      'units', (select pg_catalog.count(*)::int from named),
      'buckets', coalesce((select pg_catalog.jsonb_object_agg(b.bucket, b.amount)
                           from (select bucket, pg_catalog.sum(outstanding) as amount from named group by bucket) b), '{}'::jsonb),
      'companies', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'partner_id', c.partner_id, 'partner_number', c.partner_number,
          'trade_name_en', c.trade_name_en, 'trade_name_ar', c.trade_name_ar,
          'units', c.units, 'outstanding', c.outstanding, 'oldest_days', c.oldest_days,
          'days_0_30', c.b1, 'days_31_60', c.b2, 'days_61_90', c.b3, 'days_over_90', c.b4)
          order by c.oldest_days desc nulls last, c.outstanding desc)
        from (select partner_id, pg_catalog.min(partner_number) as partner_number,
                     pg_catalog.min(trade_name_en) as trade_name_en, pg_catalog.min(trade_name_ar) as trade_name_ar,
                     pg_catalog.count(*)::int as units, pg_catalog.sum(outstanding) as outstanding,
                     pg_catalog.max(age_days) as oldest_days,
                     coalesce(pg_catalog.sum(outstanding) filter (where bucket = 'days_0_30'), 0) as b1,
                     coalesce(pg_catalog.sum(outstanding) filter (where bucket = 'days_31_60'), 0) as b2,
                     coalesce(pg_catalog.sum(outstanding) filter (where bucket = 'days_61_90'), 0) as b3,
                     coalesce(pg_catalog.sum(outstanding) filter (where bucket = 'days_over_90'), 0) as b4
              from named group by partner_id) c), '[]'::jsonb),
      'rows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'source', n.source, 'number', n.number, 'kind', n.kind, 'partner_id', n.partner_id,
          'partner_number', n.partner_number, 'trade_name_en', n.trade_name_en, 'trade_name_ar', n.trade_name_ar,
          'issued_on', n.issued_on, 'due_date', n.due_date, 'outstanding', n.outstanding,
          'age_days', n.age_days, 'bucket', n.bucket, 'deal_type', n.deal_type) order by n.o)
        from named n where n.o <= 500), '[]'::jsonb),
      'truncated', (select pg_catalog.count(*) > 500 from named))
  );
end
$$;

create or replace function finance.unified_ledger_core(p_from date, p_to date, p_partner uuid default null::uuid, p_client_id text default null::text, p_kind text default null::text, p_code text default null::text, p_project text default null::text)
 returns jsonb
language plpgsql
 stable security definer
 set search_path = ''
 set jit = off
as $$
declare
  mrows finance.money_row[];
  manual jsonb;
  extra jsonb;
  m_rows jsonb;
  m_invoices jsonb;
  m_truncated boolean;
  rule record;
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
  -- the money rows, worked out once for everything below
  mrows := array(select m from finance.money_row m);
  manual := finance.ledger_calc(mrows, p_from, p_to, p_partner, p_client_id, p_kind, p_code, p_project);
  m_rows := coalesce(manual -> 'rows', '[]'::jsonb);
  m_invoices := coalesce(manual -> 'invoices', '[]'::jsonb);
  m_truncated := coalesce((manual ->> 'truncated')::boolean, false);
  -- the rows recorded here that the merge list brings INTO the organisation asked for
  if p_partner is not null then
    for rule in select m.kind, m.value_raw from finance.merge_rule m
                where m.deleted_at is null and m.partner_id = p_partner loop
      if rule.kind = 'client_id' and client_key is null then
        extra := finance.ledger_calc(mrows, p_from, p_to, null, rule.value_raw, p_kind, p_code, p_project);
      elsif rule.kind = 'discount_code' and not code_view then
        extra := finance.ledger_calc(mrows, p_from, p_to, null, null, p_kind, rule.value_raw, p_project);
      else
        continue;
      end if;
      m_rows := m_rows || coalesce(extra -> 'rows', '[]'::jsonb);
      m_invoices := m_invoices || coalesce(extra -> 'invoices', '[]'::jsonb);
      m_truncated := m_truncated or coalesce((extra ->> 'truncated')::boolean, false);
    end loop;
  end if;

  return (
    with
    -- the organisation an invoice recorded here counts under: its code's merge, else its client ID's
    manual_merge as (
      select i.id as invoice_id, mg.partner_id as merged_partner_id, mg.kind as merged_by
      from finance.invoice i
      join lateral (
        select m.partner_id, m.kind from finance.merge_rule m
        where m.deleted_at is null
          and ((m.kind = 'discount_code' and m.value_key = i.code_key)
               or (m.kind = 'client_id' and m.value_key = i.client_id_key))
        order by case m.kind when 'discount_code' then 0 else 1 end
        limit 1) mg on true
      where i.deleted_at is null
    ),
    manual_counted as (
      select distinct on (r ->> 'invoice_id', r ->> 'unit_kind')
             (r ->> 'invoice_id') as invoice_id, (r ->> 'unit_kind') as unit_kind,
             (r ->> 'transaction_number') as transaction_number, (r ->> 'invoice_number') as invoice_number,
             (r ->> 'partner_id')::uuid as source_partner_id, (r ->> 'created_on')::date as created_on,
             (r ->> 'revenue')::numeric as revenue, (r ->> 'cost')::numeric as cost,
             (r ->> 'profit')::numeric as profit, (r ->> 'dpin') as dpin,
             (select pg_catalog.array_agg(x) from pg_catalog.jsonb_array_elements_text(r -> 'flags') x) as flags
      from pg_catalog.jsonb_array_elements(m_rows) r
      order by r ->> 'invoice_id', r ->> 'unit_kind'
    ),
    -- the units recorded here that a rule or the Admin excluded: listed, never counted. The same filters as
    -- the counted ones (finance.ledger), read from money_row itself, which finance.ledger leaves out.
    manual_excluded as (
      select r.invoice_id::text as invoice_id, r.unit_kind,
             case when r.unit_kind = 'transaction' then r.ref end as transaction_number,
             case when r.unit_kind <> 'transaction' then r.ref end as invoice_number,
             r.partner_id as source_partner_id, r.created_on, r.revenue,
             r.excluded_by, r.excluded_reason, x.partner_id is not null as excluded_row_level
      from pg_catalog.unnest(mrows) r
      join finance.invoice i on i.id = r.invoice_id
      left join lateral finance.exclusion_of(r.invoice_id) x on x.id is not null
      where r.excluded_by is not null
        and r.created_on between p_from and p_to
        and (client_key is null or i.client_id_key = client_key
             or exists (select 1 from partner.identifier d where d.deleted_at is null
                        and d.kind = 'payments_client_id' and d.value_key = client_key
                        and d.partner_id = r.partner_id))
        and (wanted_code is null or i.code_key = wanted_code)
        and (p_kind is null
             or (p_kind = 'transaction' and r.unit_kind = 'transaction')
             or (p_kind = 'standalone' and r.unit_kind = 'standalone')
             or (p_kind = 'billing' and r.unit_kind = 'monthly_fee'))
        and p_project is null
    ),
    manual_rows as (
      select c.invoice_id, c.unit_kind, c.transaction_number, c.invoice_number, c.source_partner_id,
             coalesce(g.merged_partner_id, c.source_partner_id) as partner_id, g.merged_by,
             c.created_on, c.revenue, c.cost, c.profit, c.dpin, c.flags,
             'manual'::text as source, false as is_promo, null::numeric as discount_sar, null::numeric as amount_sar,
             true as counted, null::text as excluded_by, null::text as not_counted_reason,
             false as excluded_row_level, null::text as code_state
      from manual_counted c
      left join manual_merge g on g.invoice_id::text = c.invoice_id
      union all
      select e.invoice_id, e.unit_kind, e.transaction_number, e.invoice_number, e.source_partner_id,
             coalesce(g.merged_partner_id, e.source_partner_id), g.merged_by,
             e.created_on, e.revenue, null::numeric, null::numeric, null::text, null::text[],
             'manual', false, null::numeric, null::numeric,
             false, e.excluded_by, e.excluded_reason, e.excluded_row_level, null::text
      from manual_excluded e
      left join manual_merge g on g.invoice_id::text = e.invoice_id
    ),
    manual_invoices as (
      select distinct on (v ->> 'invoice_id')
             (v ->> 'invoice_id') as invoice_id, (v ->> 'invoice_number') as invoice_number,
             (v ->> 'kind') as kind,
             coalesce(g.merged_partner_id, (v ->> 'partner_id')::uuid) as partner_id,
             (v ->> 'total_sar')::numeric as total_sar, (v ->> 'received_sar')::numeric as received_sar,
             (v ->> 'remaining_sar')::numeric as remaining_sar, (v ->> 'dpin') as dpin,
             (select pg_catalog.array_agg(x) from pg_catalog.jsonb_array_elements_text(v -> 'transactions') x) as transactions
      from pg_catalog.jsonb_array_elements(m_invoices) v
      left join manual_merge g on g.invoice_id::text = (v ->> 'invoice_id')
      order by v ->> 'invoice_id'
    ),
    -- Imported money rows: fully paid, a rule's hidden rows left out, the filters asked for. The organisation
    -- filter is on the organisation the row COUNTS under; the client filter on the one it is recorded under.
    import_base as (
      select r.id, r.partner_id as source_partner_id, r.eff_partner_id as partner_id, r.merged_by,
             r.mapped_kind, r.transaction_ref, r.invoice_ref, r.tax_no, r.record_date, r.amount_sar,
             r.revenue_sar, r.cost_sar, r.profit_sar, r.promo_discount_sar, r.source_promo,
             r.attribution_promo, r.promo_pool, r.excluded_by, r.excluded_reason, r.excluded_row_level, r.frozen,
             c.code_state,
             (select pg_catalog.array_agg(f) from pg_catalog.unnest(array[
                case when r.missing_transaction then 'missing_transaction' end,
                case when r.missing_invoice then 'missing_invoice' end,
                case when r.cost_pending then 'cost_pending' end,
                case when r.provisional then 'waiting_for_issuing' end,
                case when c.code_state = 'not_found' then 'code_not_found' end,
                case when c.code_state = 'ambiguous' then 'code_held' end
              ]) f where f is not null) as flags
      from finance.import_unit r
      join work.import_record c on c.id = r.id
      -- the invoice recorded here comes first whatever its month, as in every other figure
      left join (select distinct m.partner_id, m.unit_kind, m.ref from pg_catalog.unnest(mrows) m
                 where m.counted or m.excluded_by is not null) h
        on h.partner_id = r.partner_id and h.unit_kind = r.mapped_kind and h.ref = r.number and not r.frozen
      where r.fully_paid and h.ref is null
        and r.excluded_mode is distinct from 'hide'
        and r.record_date between p_from and p_to
        and (p_partner is null or r.eff_partner_id = p_partner)
        and (client_key is null or exists (select 1 from partner.identifier d where d.deleted_at is null
             and d.kind = 'payments_client_id' and d.value_key = client_key and d.partner_id = r.partner_id))
        and (p_kind is null
             or (p_kind = 'transaction' and r.mapped_kind = 'transaction')
             or (p_kind = 'standalone' and r.mapped_kind = 'standalone'))
    ),
    import_rows as (
      select * from import_base where not code_view and not promo_pool
      union all
      select * from import_base
      where code_view and (source_promo = p_code or norm.code_key(source_promo) = wanted_code)
    ),
    combined_rows as (
      select invoice_id, unit_kind, transaction_number, invoice_number, source_partner_id, partner_id, merged_by,
             created_on, revenue, cost, profit, dpin, flags, source, is_promo, discount_sar, amount_sar,
             counted, excluded_by, not_counted_reason, excluded_row_level, code_state, false as frozen
      from manual_rows
      where p_partner is null or partner_id = p_partner
      union all
      select 'import:' || coalesce(invoice_ref, transaction_ref, id::text), mapped_kind, transaction_ref,
             invoice_ref, source_partner_id, partner_id, merged_by, record_date,
             revenue_sar,
             case when excluded_by is null then cost_sar end, case when excluded_by is null then profit_sar end,
             tax_no, flags, 'import'::text, attribution_promo, promo_discount_sar, amount_sar,
             excluded_by is null, excluded_by, excluded_reason, excluded_row_level, code_state, frozen
      from import_rows
    ),
    -- (d) one row per document across the two stores: organisation recorded under + kind + number, the row
    -- recorded here first (L18); a row a closed month has kept stays beside it (V540). Two documents that only share a number are two rows (FND-09).
    deduped as (
      select distinct on (source_partner_id, unit_kind, coalesce(transaction_number, invoice_number), frozen)
             *
      from combined_rows
      order by source_partner_id, unit_kind, coalesce(transaction_number, invoice_number) nulls last, frozen,
               case when source = 'manual' then 0 else 1 end, invoice_id
    ),
    counted_rows as (select * from deduped where counted),
    promo_rows as (
      select r.id, r.partner_id, r.transaction_ref, r.invoice_ref, r.record_date,
             r.source_promo as code, r.promo_discount_sar as discount_sar,
             r.revenue_sar as revenue, r.cost_sar as cost, r.profit_sar as profit,
             r.fully_paid as counted, r.direct_url, r.code_state
      from work.import_record r
      where r.deleted_at is null and not code_view
        and (r.attribution_promo or r.kind = 'promo')
        -- a code merged into an organisation has left the pool
        and not exists (select 1 from finance.merge_rule m where m.deleted_at is null and m.kind = 'discount_code'
                        and r.source_promo is not null and m.value_key = norm.code_key(r.source_promo))
        and r.record_date between p_from and p_to
        and (p_partner is null or r.partner_id = p_partner)
        and (client_key is null or exists (select 1 from partner.identifier d where d.deleted_at is null
             and d.kind = 'payments_client_id' and d.value_key = client_key and d.partner_id = r.partner_id))
    ),
    -- Invoices of the counted imported rows (never of every imported row): the invoice amount itself; a fully
    -- paid invoice has all of it received and nothing remaining.
    import_invoices as (
      select 'import:' || invoice_number as invoice_id, invoice_number,
             pg_catalog.min(unit_kind) as kind, partner_id,
             coalesce(pg_catalog.max(case when transaction_number is null then amount_sar end),
                      pg_catalog.sum(amount_sar)) as total_sar,
             coalesce(pg_catalog.max(case when transaction_number is null then amount_sar end),
                      pg_catalog.sum(amount_sar)) as received_sar,
             0::numeric as remaining_sar, pg_catalog.max(dpin) as dpin,
             coalesce(pg_catalog.array_agg(transaction_number) filter (where transaction_number is not null), '{}') as transactions
      from counted_rows
      where source = 'import' and invoice_number is not null
      group by partner_id, invoice_number
    ),
    invoices as (
      select * from manual_invoices where p_partner is null or partner_id = p_partner
      union all
      select * from import_invoices
    ),
    by_inv as (
      select partner_id, pg_catalog.sum(received_sar) as received, pg_catalog.sum(remaining_sar) as remaining
      from invoices group by partner_id
    ),
    -- A5: cost and profit are the sum over the rows that HAVE one — empty when none has, never 0.
    by_row as (
      select partner_id, pg_catalog.count(*)::int as units,
             coalesce(pg_catalog.sum(revenue), 0) as revenue,
             pg_catalog.sum(cost) filter (where cost is not null) as cost,
             pg_catalog.sum(profit) filter (where profit is not null) as profit,
             pg_catalog.count(*) filter (where cost is null)::int as without_cost
      from counted_rows group by partner_id
    ),
    by_company as (
      select coalesce(r.partner_id, v.partner_id) as partner_id, coalesce(r.units, 0) as units,
             coalesce(r.revenue, 0) as revenue, r.cost, r.profit, coalesce(r.without_cost, 0) as without_cost,
             coalesce(v.received, 0) as received, coalesce(v.remaining, 0) as remaining
      from by_row r
      full join by_inv v on coalesce(v.partner_id, '00000000-0000-0000-0000-000000000000'::uuid)
                          = coalesce(r.partner_id, '00000000-0000-0000-0000-000000000000'::uuid)
    ),
    companies as (
      select c.partner_id, p.number as partner_number, p.trade_name_en, p.trade_name_ar, c.units
      from (select partner_id, pg_catalog.count(*)::int as units from deduped group by partner_id) c
      left join partner.partner p on p.id = c.partner_id
    ),
    unconfirmed as (
      select pg_catalog.count(*)::int as units
      from work.import_record r
      where r.deleted_at is null and r.kind in ('transaction', 'invoice') and not r.fully_paid
        and r.record_date between p_from and p_to
        and (p_partner is null or r.partner_id = p_partner)
    ),
    -- Landing 37 (A6): the documents that are not fully paid yet — Pending, Draft, part paid. They are LISTED,
    -- apart, with their amount; no figure above reads them, so Revenue and every total stay as they were until
    -- the document is paid. A cancelled or void document waits for nothing and is not listed; an excluded one is
    -- already listed under "Not counted". The same filters as the counted rows.
    pending_manual as (
      select r.invoice_id::text as invoice_id, r.unit_kind,
             case when r.unit_kind = 'transaction' then r.ref end as transaction_number,
             case when r.unit_kind <> 'transaction' then r.ref end as invoice_number,
             r.partner_id as source_partner_id, coalesce(g.merged_partner_id, r.partner_id) as partner_id,
             r.created_on, r.revenue as amount, coalesce(rc.received, 0) as received,
             case when i.total_sar is null then null else i.total_sar - coalesce(rc.received, 0) end as remaining,
             i.status_raw as status, 'manual'::text as source, null::text as direct_url
      from pg_catalog.unnest(mrows) r
      join finance.invoice i on i.id = r.invoice_id
      left join manual_merge g on g.invoice_id = r.invoice_id
      left join lateral (select pg_catalog.sum(x.amount_sar) as received from finance.receipt x
                         where x.invoice_id = r.invoice_id and x.deleted_at is null) rc on true
      where not r.counted and r.excluded_by is null and r.revenue is not null
        and coalesce(r.pay_state, '') not in ('cancelled', 'void')
        and r.created_on between p_from and p_to
        and (client_key is null or i.client_id_key = client_key
             or exists (select 1 from partner.identifier d where d.deleted_at is null
                        and d.kind = 'payments_client_id' and d.value_key = client_key
                        and d.partner_id = r.partner_id))
        and (wanted_code is null or i.code_key = wanted_code)
        and (p_kind is null
             or (p_kind = 'transaction' and r.unit_kind = 'transaction')
             or (p_kind = 'standalone' and r.unit_kind = 'standalone')
             or (p_kind = 'billing' and r.unit_kind = 'monthly_fee'))
        and p_project is null
    ),
    pending_import as (
      select 'import:' || coalesce(r.invoice_ref, r.transaction_ref, r.id::text) as invoice_id,
             r.mapped_kind as unit_kind, r.transaction_ref as transaction_number, r.invoice_ref as invoice_number,
             r.partner_id as source_partner_id, r.eff_partner_id as partner_id,
             r.record_date as created_on, coalesce(r.revenue_sar, r.amount_sar) as amount,
             null::numeric as received, case when r.late_paid then 0 else r.amount_sar end as remaining,
             r.status_text as status, 'import'::text as source, r.direct_url
      from finance.import_unit r
      where not r.fully_paid and r.excluded_by is null
        and r.kind in ('transaction', 'invoice')
        and coalesce(r.revenue_sar, r.amount_sar) is not null
        and norm.fold(coalesce(r.status_text, '')) not in ('cancelled', 'canceled', 'void', 'voided')
        and r.record_date between p_from and p_to
        and (p_partner is null or r.eff_partner_id = p_partner)
        and (client_key is null or exists (select 1 from partner.identifier d where d.deleted_at is null
             and d.kind = 'payments_client_id' and d.value_key = client_key and d.partner_id = r.partner_id))
        and (p_kind is null
             or (p_kind = 'transaction' and r.mapped_kind = 'transaction')
             or (p_kind = 'standalone' and r.mapped_kind = 'standalone'))
        and ((not code_view and not r.promo_pool)
             or (code_view and (r.source_promo = p_code or norm.code_key(r.source_promo) = wanted_code)))
    ),
    -- One row per document, the row recorded here first; a document that already counts (or is listed as
    -- excluded) is never also waiting. Worked out in one sorted pass over both lists — the listed documents first
    -- under each key — so the cost grows with the rows, never with rows times rows (a join here was planned row
    -- by row: a thousand waiting documents cost a second).
    pending as (
      select y.invoice_id, y.unit_kind, y.transaction_number, y.invoice_number, y.source_partner_id, y.partner_id,
             y.created_on, y.amount, y.received, y.remaining, y.status, y.source, y.direct_url
      from (
        select distinct on (x.k) x.*
        from (
          select coalesce(d.source_partner_id::text, '') || '|' || coalesce(d.unit_kind, '') || '|'
                 || coalesce(d.transaction_number, d.invoice_number, '') as k, 0 as pri,
                 null::text as invoice_id, null::text as unit_kind, null::text as transaction_number,
                 null::text as invoice_number, null::uuid as source_partner_id, null::uuid as partner_id,
                 null::date as created_on, null::numeric as amount, null::numeric as received,
                 null::numeric as remaining, null::text as status, null::text as source, null::text as direct_url
          from deduped d
          union all
          select coalesce(u.source_partner_id::text, '') || '|' || coalesce(u.unit_kind, '') || '|'
                 || coalesce(u.transaction_number, u.invoice_number, ''),
                 case when u.source = 'manual' then 1 else 2 end,
                 u.invoice_id, u.unit_kind, u.transaction_number, u.invoice_number, u.source_partner_id,
                 u.partner_id, u.created_on, u.amount, u.received, u.remaining, u.status, u.source, u.direct_url
          from (select * from pending_manual where p_partner is null or partner_id = p_partner
                union all
                select * from pending_import) u
        ) x
        order by x.k, x.pri, x.invoice_id
      ) y
      where y.pri > 0
    ),
    -- A4: the code's discount inside the view asked for — the same dates, organisation and client as the rows.
    code_discount as (
      select case when not code_view then null else
        coalesce((
          select pg_catalog.sum(u.discount_sar) from finance.code_use u
          join partner.identifier d on d.id = u.code_id and d.deleted_at is null
          where u.deleted_at is null and d.value_raw = p_code
            and exists (
              select 1 from pg_catalog.unnest(mrows) m
              join finance.invoice i on i.id = m.invoice_id
              left join manual_merge g on g.invoice_id = m.invoice_id
              where m.invoice_id = u.invoice_id and m.counted
                and m.created_on between p_from and p_to
                and (p_partner is null or coalesce(g.merged_partner_id, m.partner_id) = p_partner)
                and (client_key is null or i.client_id_key = client_key
                     or exists (select 1 from partner.identifier c where c.deleted_at is null
                                and c.kind = 'payments_client_id' and c.value_key = client_key
                                and c.partner_id = m.partner_id)))), 0)
        + coalesce((
          select pg_catalog.sum(x.discount_sar) from (
            select distinct on (r.partner_id, r.invoice_ref) r.invoice_ref, r.promo_discount_sar as discount_sar
            from finance.import_unit r
            where r.fully_paid and r.excluded_by is null and r.promo_discount_sar is not null
              and (r.source_promo = p_code or norm.code_key(r.source_promo) = wanted_code)
              and r.record_date between p_from and p_to
              and (p_partner is null or r.eff_partner_id = p_partner)
              and (client_key is null or exists (select 1 from partner.identifier d where d.deleted_at is null
                   and d.kind = 'payments_client_id' and d.value_key = client_key and d.partner_id = r.partner_id))
            order by r.partner_id, r.invoice_ref, r.record_date desc nulls last) x), 0)
      end as discount
    )
    select pg_catalog.jsonb_build_object(
      'from', p_from, 'to', p_to,
      'partner', p_partner, 'client_id', p_client_id, 'kind', p_kind, 'code', p_code,
      'project', (manual ->> 'project'),
      'can_toggle', authz.is_admin(),
      'totals', pg_catalog.jsonb_build_object(
        'units', (select pg_catalog.count(*) from counted_rows),
        'revenue', (select coalesce(pg_catalog.sum(revenue), 0) from counted_rows),
        'cost', (select pg_catalog.sum(cost) filter (where cost is not null) from counted_rows),
        'profit', (select pg_catalog.sum(profit) filter (where profit is not null) from counted_rows),
        'without_cost', (select pg_catalog.count(*) from counted_rows where cost is null),
        'received', (select coalesce(pg_catalog.sum(received_sar), 0) from invoices),
        'remaining', (select coalesce(pg_catalog.sum(remaining_sar), 0) from invoices),
        'manual_units', (select pg_catalog.count(*) from counted_rows where source = 'manual'),
        'import_units', (select pg_catalog.count(*) from counted_rows where source = 'import'),
        'promo_units', (select pg_catalog.count(*) from promo_rows),
        'unconfirmed_import_units', (select units from unconfirmed),
        'excluded_units', (select pg_catalog.count(*) from deduped where not counted),
        'excluded_revenue', (select coalesce(pg_catalog.sum(revenue), 0) from deduped where not counted),
        'not_yet_counted_units', (select pg_catalog.count(*) from pending),
        'not_yet_counted_amount', (select coalesce(pg_catalog.sum(amount), 0) from pending)),
      'companies', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c) order by c.trade_name_en nulls last)
                             from companies c), '[]'::jsonb),
      'by_company', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(b) order by b.partner_id nulls last)
                              from by_company b), '[]'::jsonb),
      'invoices', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v) order by v.invoice_number nulls last)
                            from invoices v), '[]'::jsonb),
      'rows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'invoice_id', r.invoice_id, 'unit_kind', r.unit_kind, 'transaction_number', r.transaction_number,
          'invoice_number', r.invoice_number, 'partner_id', r.partner_id,
          'source_partner_id', r.source_partner_id, 'merged_by', r.merged_by,
          'number', coalesce(r.transaction_number, r.invoice_number),
          'created_on', r.created_on,
          'revenue', r.revenue, 'cost', r.cost, 'profit', r.profit, 'dpin', r.dpin,
          'flags', coalesce(pg_catalog.to_jsonb(r.flags), '[]'::jsonb),
          'source', r.source, 'is_promo', r.is_promo, 'discount_sar', r.discount_sar,
          'counted', r.counted, 'excluded_by', r.excluded_by, 'not_counted_reason', r.not_counted_reason,
          'excluded_row_level', r.excluded_row_level, 'code_state', r.code_state)
          order by r.created_on desc nulls last, r.transaction_number nulls last)
                        from (select * from deduped order by created_on desc nulls last, transaction_number nulls last limit 1000) r), '[]'::jsonb),
      'truncated', (select m_truncated or (select pg_catalog.count(*) from deduped) > 1000),
      'promo_rows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(pr) order by pr.record_date desc nulls last)
                              from promo_rows pr), '[]'::jsonb),
      'code_discount', (select discount from code_discount),
      'not_yet_counted', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'invoice_id', n.invoice_id, 'unit_kind', n.unit_kind, 'transaction_number', n.transaction_number,
          'invoice_number', n.invoice_number, 'number', coalesce(n.transaction_number, n.invoice_number),
          'partner_id', n.partner_id, 'source_partner_id', n.source_partner_id,
          'partner_number', p.number, 'trade_name_en', p.trade_name_en, 'trade_name_ar', p.trade_name_ar,
          'created_on', n.created_on, 'amount', n.amount, 'received', n.received, 'remaining', n.remaining,
          'status', n.status, 'source', n.source, 'direct_url', n.direct_url)
          order by n.created_on desc nulls last, coalesce(n.transaction_number, n.invoice_number) nulls last)
        from (select * from pending order by created_on desc nulls last,
                     coalesce(transaction_number, invoice_number) nulls last limit 1000) n
        left join partner.partner p on p.id = n.partner_id), '[]'::jsonb)
    )
  );
end
$$;

create or replace function finance.ledger_calc(p_rows finance.money_row[], p_from date, p_to date, p_partner uuid, p_client_id text, p_kind text, p_code text, p_project text)
 returns jsonb
language plpgsql
 stable
 set search_path = ''
 set jit = off
as $$
declare
  client_key text := case when pg_catalog.btrim(coalesce(p_client_id, '')) = '' then null
                          else norm.digits_key(p_client_id, true) end;
  wanted_code text := case when pg_catalog.btrim(coalesce(p_code, '')) = '' then null
                         else norm.code_key(p_code) end;
  -- p_project is reserved (see the header): read so the argument is part of the call, matched by nothing yet.
  project_filter text := case when pg_catalog.btrim(coalesce(p_project, '')) = '' then null else p_project end;
begin
  return (
    with rec as (
      select invoice_id, coalesce(sum(amount_sar), 0) as received
      from finance.receipt where deleted_at is null group by invoice_id
    ),
    -- Every revenue unit in the period, before the company filter: the company dropdown lists these, so picking
    -- a company never empties its own list. Counted is the fully-paid gate now (part b); the duplicate gated
    -- test that used to live here is gone.
    base as (
      select r.invoice_id, r.unit_kind, r.ref, r.partner_id, r.created_on, r.month_on, r.revenue,
             i.kind as invoice_kind, i.total_sar, i.figure_state,
             norm.fold(i.status_raw) as status_word, sm.maps_to as status_maps_to,
             bl.billing_invoice_id, bi.ref as billing_ref, bi.total_sar as billing_total,
             norm.fold(bi.status_raw) as billing_word, bsm.maps_to as billing_maps_to,
             coalesce(ti.dpin, tbi.dpin) as dpin,
             coalesce(ur.received, 0) as unit_received, coalesce(br.received, 0) as bill_received,
             c.cost_sar, c.approved_count, c.cost_basis, c.cost_status,
             -- a closed month's cost is the one it was closed with (V540); an expense approved later is a late change
             mc.month is not null as closed, r.cost as closed_cost, r.provisional as closed_provisional
      from pg_catalog.unnest(p_rows) r
      join finance.invoice i on i.id = r.invoice_id
      left join finance.status_map sm on sm.id = i.status_id
      left join finance.billing_link bl on bl.transaction_invoice_id = r.invoice_id and bl.deleted_at is null
      left join finance.invoice bi on bi.id = bl.billing_invoice_id
      left join finance.status_map bsm on bsm.id = bi.status_id
      left join finance.tax_invoice ti on ti.parent_invoice_id = r.invoice_id and ti.deleted_at is null
      left join finance.tax_invoice tbi on tbi.parent_invoice_id = bl.billing_invoice_id and tbi.deleted_at is null
      left join rec ur on ur.invoice_id = r.invoice_id
      left join rec br on br.invoice_id = bl.billing_invoice_id
      left join finance.invoice_cost c on c.id = r.invoice_id
      left join finance.month_close mc on mc.month = r.month_on and mc.deleted_at is null
      where r.excluded_by is null
        and r.counted
        and r.created_on between p_from and p_to
        and (client_key is null or i.client_id_key = client_key
             or exists (select 1 from partner.identifier d where d.deleted_at is null
                        and d.kind = 'payments_client_id' and d.value_key = client_key
                        and d.partner_id = r.partner_id))
        and (wanted_code is null or i.code_key = wanted_code)
        and (p_kind is null
             or (p_kind = 'transaction' and r.unit_kind = 'transaction')
             or (p_kind = 'standalone' and r.unit_kind = 'standalone')
             or (p_kind = 'billing' and (bl.billing_invoice_id is not null or r.unit_kind = 'monthly_fee')))
        -- credit_note and wallet_topup are never revenue units, so they honestly answer no rows.
    ),
    -- The cost a row carries: a monthly fee and a no-supplier-cost unit carry 0; a provisional unit carries
    -- nothing (empty, never its approved-so-far cost — part c, rulebook §16); otherwise its approved cost.
    gated as (
      select b.*,
             case when b.closed then case when not b.closed_provisional then b.closed_cost end
                  when b.unit_kind = 'monthly_fee' then 0
                  when b.cost_basis = 'no_supplier_cost' then 0
                  when b.cost_status = 'provisional' then null
                  when coalesce(b.approved_count, 0) > 0 then b.cost_sar end as cost_out
      from base b
    ),
    -- The filtered view: the company filter applies here, after the dropdown's list was taken from `gated`.
    rows as (
      select g.*,
             case when g.unit_kind in ('transaction', 'standalone') then g.ref end as transaction_number,
             case when g.billing_invoice_id is not null then g.billing_ref
                  when g.unit_kind in ('standalone', 'monthly_fee') then g.ref end as invoice_number,
             -- A monthly fee's money_row id IS its monthly invoice, so it collects onto itself, not onto null.
             case when g.unit_kind = 'monthly_fee' then g.invoice_id
                  when g.billing_invoice_id is not null then g.billing_invoice_id
                  else g.invoice_id end as collectable_id,
             case when g.unit_kind = 'monthly_fee' then g.ref
                  when g.billing_invoice_id is not null then g.billing_ref
                  when g.unit_kind = 'standalone' then g.ref end as collectable_ref,
             case when g.unit_kind = 'monthly_fee' then 'billing'
                  when g.billing_invoice_id is not null then 'billing'
                  else g.unit_kind end as collectable_kind,
             case when g.unit_kind = 'monthly_fee' then g.total_sar
                  when g.billing_invoice_id is not null then g.billing_total else g.total_sar end as collectable_total,
             case when g.unit_kind = 'monthly_fee' then g.unit_received
                  when g.billing_invoice_id is not null then g.bill_received else g.unit_received end as collectable_received,
             (select array_agg(f) from unnest(array[
                case when g.billing_invoice_id is null and g.unit_kind = 'transaction'
                     then 'no_invoice_yet' end,
                case when g.unit_kind = 'monthly_fee' then 'monthly_fee' end,
                case when g.unit_kind <> 'monthly_fee' and g.cost_basis <> 'no_supplier_cost'
                          and case when g.closed then g.closed_provisional else coalesce(g.approved_count, 0) = 0 end
                     then 'cost_pending' end,
                case when g.dpin is null then 'waiting_for_issuing' end
              ]) f where f is not null) as flags
      from gated g
      where p_partner is null or g.partner_id = p_partner
    ),
    -- One row per invoice that owns a listed unit: its total, what arrived, what is left. Receipts sit on the
    -- monthly invoice, so a gathered transaction's received and remaining live here, not on its own row.
    invoices as (
      select collectable_id as invoice_id, collectable_ref as invoice_number, collectable_kind as kind,
             partner_id, min(collectable_total) as total_sar, min(collectable_received) as received_sar,
             min(collectable_total) - min(collectable_received) as remaining_sar,
             min(dpin) as dpin,
             coalesce(array_agg(transaction_number) filter (where transaction_number is not null), '{}') as transactions
      from rows
      where collectable_id is not null
      group by collectable_id, collectable_ref, collectable_kind, partner_id
    ),
    companies as (
      select partner_id, p.number as partner_number, p.trade_name_en, p.trade_name_ar,
             count(*)::int as units
      from gated g left join partner.partner p on p.id = g.partner_id
      group by partner_id, p.number, p.trade_name_en, p.trade_name_ar
    ),
    -- By company, kept as two plain aggregates joined together: received and remaining come from the invoices,
    -- revenue, cost and profit from the unit rows, so a gathered transaction's receipts are never counted twice.
    by_inv as (
      select partner_id, sum(received_sar) as received, sum(remaining_sar) as remaining
      from invoices group by partner_id
    ),
    by_row as (
      select partner_id, count(*)::int as units, coalesce(sum(revenue), 0) as revenue,
             coalesce(sum(cost_out) filter (where cost_out is not null), 0) as cost,
             coalesce(sum(revenue - cost_out) filter (where cost_out is not null), 0) as profit,
             count(*) filter (where cost_out is null)::int as without_cost
      from rows group by partner_id
    )
    select pg_catalog.jsonb_build_object(
      'from', p_from, 'to', p_to,
      'partner', p_partner, 'client_id', p_client_id, 'kind', p_kind, 'code', p_code,
      'project', project_filter,
      'totals', pg_catalog.jsonb_build_object(
        'units', (select pg_catalog.count(*) from rows),
        'revenue', (select coalesce(sum(revenue), 0) from rows),
        'cost', (select coalesce(sum(cost_out), 0) from rows where cost_out is not null),
        'profit', (select coalesce(sum(revenue - cost_out), 0) from rows where cost_out is not null),
        'without_cost', (select pg_catalog.count(*) from rows where cost_out is null),
        'received', (select coalesce(sum(received_sar), 0) from invoices),
        'remaining', (select coalesce(sum(remaining_sar), 0) from invoices)),
      'companies', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c) order by c.trade_name_en nulls last)
                             from companies c), '[]'::jsonb),
      'by_company', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'partner_id', coalesce(r.partner_id, v.partner_id), 'units', coalesce(r.units, 0),
          'revenue', coalesce(r.revenue, 0), 'cost', coalesce(r.cost, 0), 'profit', coalesce(r.profit, 0),
          'without_cost', coalesce(r.without_cost, 0),
          'received', coalesce(v.received, 0), 'remaining', coalesce(v.remaining, 0))
          order by coalesce(r.partner_id, v.partner_id) nulls last)
        from by_row r full join by_inv v on coalesce(v.partner_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r.partner_id, '00000000-0000-0000-0000-000000000000'::uuid)), '[]'::jsonb),
      'invoices', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v) order by v.invoice_number nulls last)
                            from invoices v), '[]'::jsonb),
      'rows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'invoice_id', invoice_id, 'unit_kind', unit_kind, 'transaction_number', transaction_number,
          'invoice_number', invoice_number, 'partner_id', partner_id, 'created_on', created_on,
          'revenue', revenue, 'cost', cost_out,
          'profit', case when cost_out is null then null else revenue - cost_out end,
          'dpin', dpin, 'flags', coalesce(pg_catalog.to_jsonb(flags), '[]'::jsonb))
          order by created_on desc, transaction_number nulls last)
        from (select * from rows order by created_on desc, transaction_number nulls last limit 1000) capped),
        '[]'::jsonb),
      'truncated', (select pg_catalog.count(*) > 1000 from rows)
    )
  );
end
$$;
