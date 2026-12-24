-- Landing 91 (V544 to V546): one document counts once whichever door it came through. The review of Landing 87 found three
-- doors left: a correction typed by hand after a month was closed, an exclusion taken back by Undo or in Settings, and an
-- invoice first seen as cancelled that an older file then said was paid. The self-check now says when any number counts
-- more than once. And Undo on a Finance entry follows the rule its edit follows: a person with Own on Finance undoes it
-- while the client is theirs. Forward only (V103); no row is rewritten.

-- ================================================================ what stands for a unit a closed month kept (V544)
-- The kept units of both kinds whose own row no longer counts are compared by kind and number, whatever the organisation:
-- that is how an invoice kept under the wrong one is put right, by a file or by hand.
create or replace view finance.import_again with (security_invoker = true) as
with recorded as materialized (
  -- the units recorded here that a closed month kept and another organisation's import carries now
  select c.month, (e ->> 'invoice_id')::uuid as id, (e ->> 'partner_id')::uuid as partner_id, e ->> 'unit_kind' as unit_kind,
         r.id as record_id
  from finance.month_close c
  cross join lateral pg_catalog.jsonb_array_elements(c.snapshot) e
  join work.import_record r on r.deleted_at is null and r.kind in ('transaction', 'invoice')
    and r.partner_id is distinct from (e ->> 'partner_id')::uuid
    and coalesce(r.transaction_ref, r.invoice_ref) = e ->> 'ref'
    and (r.transaction_ref is not null) = (e ->> 'unit_kind' = 'transaction')
  where c.deleted_at is null
),
kept as materialized (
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
select r.id, r.kept_id, r.month, r.same_partner from (
select distinct on (r.id) r.id, k.id as kept_id, k.month, k.partner_id = r.partner_id as same_partner
from same s
join rec r on r.id = s.id
join kept k on k.id = s.kept_id
where not exists (select 1 from kept o where o.id = r.id)
order by r.id, k.partner_id = r.partner_id desc, k.month, k.id) r
union all
select distinct on (d.record_id) d.record_id, d.id, d.month, false
from recorded d
where not exists (select 1 from finance.money_row_live o where o.counted and o.invoice_id = d.id and o.unit_kind = d.unit_kind)
  and not exists (select 1 from same s where s.id = d.record_id) and not exists (select 1 from kept k where k.id = d.record_id)
order by 1, 3, 2;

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
             JOIN finance.import_kept k ON k.mapped_kind = r.unit_kind AND k.number = r.ref
             LEFT JOIN finance.import_unit_live o ON o.id = k.id AND o.fully_paid AND o.excluded_by IS NULL AND NOT o.promo_pool
          WHERE k.partner_id = r.partner_id OR o.id IS NULL
        UNION
         SELECT r.invoice_id, r.unit_kind
           FROM live r
             JOIN snap k ON k.unit_kind = r.unit_kind AND k.ref = r.ref AND k.invoice_id <> r.invoice_id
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

create or replace view finance.late_change with (security_invoker = true) as
with snap as (
  select c.month, (e ->> 'invoice_id')::uuid as invoice_id, e ->> 'unit_kind' as unit_kind, e ->> 'ref' as ref,
         (e ->> 'partner_id')::uuid as partner_id,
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
  union all
  -- typed for another organisation in a month still open, in place of a unit a closed month kept: listed under that month
  select g.month, n.invoice_id, n.unit_kind, n.ref, 'late_paid', coalesce(n.revenue, 0), coalesce(n.cost, 0)
  from live n
  join (select x.unit_kind, x.ref, min(x.month) as month
        from (select k.mapped_kind as unit_kind, k.number as ref, k.month, k.partner_id from finance.import_kept k
              where not exists (select 1 from finance.import_unit_live o
                                where o.id = k.id and o.fully_paid and o.excluded_by is null and not o.promo_pool)
              union all
              select s.unit_kind, s.ref, s.month, s.partner_id from snap s
              where not exists (select 1 from live o where o.counted and o.invoice_id = s.invoice_id and o.unit_kind = s.unit_kind)) x
        group by x.unit_kind, x.ref) g on g.unit_kind = n.unit_kind and g.ref = n.ref
  where n.counted and n.month_on not in (select c.month from finance.month_close c where c.deleted_at is null)
    and not exists (select 1 from snap s where s.invoice_id = n.invoice_id and s.unit_kind = n.unit_kind)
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

-- ================================================================ a number that counts more than once (V544)
-- The counted units, both kinds, as the figures count them; two that are the same document are one sale counted twice:
-- the same transaction, or the same invoice unless both are transactions of one organisation (its parts).
create view finance.counts_twice with (security_invoker = true) as
with mr as materialized (select m.* from finance.money_row m),
unit as materialized (
  select 'recorded'::text as source, m.invoice_id as id, m.partner_id, m.created_on as day, m.revenue,
         case when m.unit_kind = 'transaction' then pg_catalog.upper(m.ref) end as txn,
         case when m.unit_kind <> 'transaction' then pg_catalog.upper(m.ref) end as inv
  from mr m where m.counted
  union all
  select 'import', i.id, i.eff_partner_id, i.record_date, i.revenue_sar, pg_catalog.upper(i.transaction_ref), pg_catalog.upper(i.invoice_ref)
  from finance.import_unit i
  where i.fully_paid and i.excluded_by is null and not i.promo_pool and i.record_date is not null
    and (i.frozen or not exists (select 1 from mr m where (m.counted or m.excluded_by is not null)
                    and m.partner_id = i.partner_id and m.unit_kind = i.mapped_kind and m.ref = i.number))
),
twice as (
  select a.txn as number, a.source, a.id, a.partner_id, a.day, a.revenue, b.source as other_source, b.id as other_id,
         b.partner_id as other_partner_id
  from unit a join unit b on b.txn = a.txn and (b.source, b.id) <> (a.source, a.id)
  union all
  select a.inv, a.source, a.id, a.partner_id, a.day, a.revenue, b.source, b.id, b.partner_id
  from unit a join unit b on b.inv = a.inv and (b.source, b.id) <> (a.source, a.id)
   and (a.txn is null or b.txn is null or (a.txn <> b.txn and a.partner_id is distinct from b.partner_id))
)
select t.number, t.source, t.id, t.partner_id, t.day, t.revenue, t.other_source, t.other_id, t.other_partner_id from twice t;
comment on view finance.counts_twice is
  'V544: the counted units whose document another counted unit is too, one row for each pair, each way.';

-- Before and after a step that can bring a document back (Undo, taking an exclusion away): a number that starts counting
-- beside an imported copy is refused, naming the number and the organisations. What already counted twice stops nobody.
create function finance.twice_now() returns text[]
language sql stable security definer set search_path = '' set jit = off
as $$
  select coalesce(pg_catalog.array_agg(distinct t.id::text || t.other_id::text), '{}')
  from finance.counts_twice t where 'import' in (t.source, t.other_source)
$$;
revoke all on function finance.twice_now() from public, anon, authenticated;

create function finance.refuse_twice(p_before text[]) returns void
language plpgsql stable security definer set search_path = '' set jit = off
as $$
declare
  t record;
begin
  select x.number, pg_catalog.string_agg(distinct coalesce(p.trade_name_en, p.trade_name_ar, p.number, '—'), ', ') as name into t
  from finance.counts_twice x left join partner.partner p on p.id = x.partner_id
  where 'import' in (x.source, x.other_source) and x.id::text || x.other_id::text <> all (p_before)
  group by x.number order by x.number limit 1;
  if t.number is not null then
    raise exception using errcode = 'P0001', message = 'finance.row_counts_elsewhere',
      detail = pg_catalog.format('%s (%s)', t.number, t.name);
  end if;
end
$$;
revoke all on function finance.refuse_twice(text[]) from public, anon, authenticated;

-- the three ways an exclusion is taken away by hand: the row, the list, and a change to a rule of the list
create or replace function finance.row_include(p_partner uuid, p_number text, p_reason text)
 returns jsonb
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  me uuid := authz.require_admin();
  why text := pg_catalog.btrim(coalesce(p_reason, ''));
  num text := pg_catalog.btrim(coalesce(p_number, ''));
  key text := norm.fold(pg_catalog.btrim(coalesce(p_number, '')));
  cur finance.exclusion_rule;
  req uuid;
  twice text[];
begin
  if why = '' then
    raise exception using errcode = 'P0001', message = 'common.reason_required';
  end if;
  if p_partner is null or num = '' then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'row';
  end if;
  select * into cur from finance.exclusion_rule x
  where x.deleted_at is null and x.kind = 'invoice' and x.partner_id = p_partner and x.value_key = key
  for update;
  if cur.id is null then
    -- not excluded by hand: either a list rule catches it (changed in Settings), or it is not excluded at all
    if exists (select 1 from finance.import_unit u where u.partner_id = p_partner and norm.fold(u.number) = key
               and u.excluded_by is not null)
       or exists (select 1 from finance.money_row_live m where m.partner_id = p_partner and norm.fold(m.ref) = key
                  and m.excluded_by is not null) then
      raise exception using errcode = 'P0001', message = 'finance.row_excluded_by_list', detail = num;
    end if;
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  twice := finance.twice_now();
  req := audit.begin('ui', 'finance.row_included', pg_catalog.jsonb_build_object('number', cur.value_raw), why);
  update finance.exclusion_rule x set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = why
  where x.id = cur.id;
  perform finance.refuse_twice(twice);
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', cur.id, 'number', cur.value_raw, 'request_id', req);
end
$$;

create or replace function finance.exclusion_rule_remove(p_id uuid, p_reason text)
 returns jsonb
language plpgsql
 security definer
 set search_path = ''
as $$
declare
  me uuid := authz.require_admin();
  cur finance.exclusion_rule;
  req uuid;
  twice text[];
begin
  if pg_catalog.btrim(coalesce(p_reason, '')) = '' then
    raise exception using errcode = 'P0001', message = 'common.reason_required';
  end if;
  select * into cur from finance.exclusion_rule x where x.id = p_id and x.deleted_at is null for update;
  if cur.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  twice := finance.twice_now();
  req := audit.begin('ui', 'finance.exclusion_rule_removed',
                     pg_catalog.jsonb_build_object('kind', cur.kind, 'value', cur.value_raw), p_reason);
  update finance.exclusion_rule x set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = p_reason
  where x.id = cur.id;
  perform finance.refuse_twice(twice);
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', cur.id, 'request_id', req);
end
$$;

create or replace function finance.exclusion_rule_save(p_id uuid, p_fields jsonb, p_version integer default null::integer, p_reason text default null::text)
 returns jsonb
language plpgsql
 security definer
 set search_path = ''
as $$
declare
  me uuid := authz.require_admin();
  cur finance.exclusion_rule;
  req uuid;
  rid uuid;
  allowed text[] := array['kind', 'value', 'mode', 'reason'];
  changes jsonb := '{}'::jsonb;
  twice text[];
begin
  if pg_catalog.jsonb_typeof(p_fields) is distinct from 'object'
     or exists (select 1 from pg_catalog.jsonb_object_keys(p_fields) k where k <> all (allowed)) then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'fields';
  end if;
  begin
    if p_id is null then
      req := audit.begin('ui', 'finance.exclusion_rule_added',
                         pg_catalog.jsonb_build_object('kind', p_fields ->> 'kind', 'value', p_fields ->> 'value'), p_reason);
      insert into finance.exclusion_rule (kind, value_raw, mode, reason, created_by)
      values (p_fields ->> 'kind', p_fields ->> 'value', coalesce(p_fields ->> 'mode', 'exclude'), p_fields ->> 'reason', me)
      returning id into rid;
      perform audit.end();
      return pg_catalog.jsonb_build_object('id', rid, 'version', 1, 'request_id', req);
    end if;
    select * into cur from finance.exclusion_rule x where x.id = p_id and x.deleted_at is null for update;
    if cur.id is null then
      raise exception using errcode = 'P0002', message = 'common.not_found';
    end if;
    if p_fields ? 'kind' and p_fields ->> 'kind' is distinct from cur.kind then
      changes := changes || pg_catalog.jsonb_build_object('kind', p_fields ->> 'kind');
    end if;
    if p_fields ? 'value' and p_fields ->> 'value' is distinct from cur.value_raw then
      changes := changes || pg_catalog.jsonb_build_object('value_raw', p_fields ->> 'value');
    end if;
    if p_fields ? 'mode' and p_fields ->> 'mode' is distinct from cur.mode then
      changes := changes || pg_catalog.jsonb_build_object('mode', p_fields ->> 'mode');
    end if;
    if p_fields ? 'reason' and p_fields ->> 'reason' is distinct from cur.reason then
      changes := changes || pg_catalog.jsonb_build_object('reason', p_fields ->> 'reason');
    end if;
    if changes = '{}'::jsonb then
      return pg_catalog.jsonb_build_object('id', cur.id, 'version', cur.version, 'request_id', null);
    end if;
    perform core.check_version('finance.exclusion_rule', cur.id, p_version,
                               array(select pg_catalog.jsonb_object_keys(changes)));
    twice := finance.twice_now();
    req := audit.begin('ui', 'finance.exclusion_rule_changed',
                       pg_catalog.jsonb_build_object('kind', cur.kind, 'value', cur.value_raw), p_reason);
    perform audit.write_fields('finance.exclusion_rule', cur.id, changes);
    perform finance.refuse_twice(twice);
    perform audit.end();
    return pg_catalog.jsonb_build_object('id', cur.id, 'version', cur.version + 1, 'request_id', req);
  exception when unique_violation then
    raise exception using errcode = '23505', message = 'finance.exclusion_rule_exists',
                          detail = coalesce(p_fields ->> 'value', cur.value_raw);
  end;
end
$$;

-- and Undo
create or replace function audit.undo_ticketed(p_request uuid, p_ticket uuid)
 returns jsonb
language plpgsql
 security definer
 set search_path = ''
as $$
declare
  me uuid := authz.me();
  q audit.request;
  c audit.change;
  req uuid;
  holder text;
  resync uuid[];
  money boolean;
  twice text[];
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  select * into q from audit.request where id = p_request for update;
  if q.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if q.kind in ('system', 'job') then
    raise exception using errcode = 'P0001', message = 'undo.not_undoable', detail = q.kind;
  end if;
  if q.undone_by is not null then
    raise exception using errcode = 'P0001', message = 'undo.already_undone';
  end if;
  if not exists (select 1 from audit.change x where x.request_id = q.id) then
    raise exception using errcode = 'P0001', message = 'undo.nothing_to_undo';
  end if;
  if not audit.undo_allowed(q, me) then
    raise exception using errcode = '42501', message = 'undo.not_allowed';
  end if;
  if audit.touches_sign_in(q.id) and not core.auth_ticket_take(p_ticket, 'undo', q.id::text) then
    raise exception using errcode = 'P0001', message = 'undo.via_admin_route', detail = '/auth/admin/undo';
  end if;
  -- a Finance entry brought back never counts beside another copy of the same document (V544)
  money := exists (select 1 from audit.change x where x.request_id = q.id
                   and x.table_name in ('finance.exclusion_rule', 'finance.invoice', 'work.import_record'));
  if money then
    twice := finance.twice_now();
  end if;
  req := audit.begin('undo', 'undo.done', pg_catalog.jsonb_build_object('request', q.id, 'label', q.label_key), null);
  begin
    for c in select * from audit.change x where x.request_id = q.id order by x.id desc loop
      perform audit.revert_change(c, q.id, req, me);
    end loop;
  exception when unique_violation then
    get stacked diagnostics holder = pg_exception_detail;
    raise exception using errcode = '23505', message = 'undo.blocked_by_duplicate', detail = holder;
  end;
  if money then
    perform finance.refuse_twice(twice);
  end if;
  perform audit.undo_mark(q, req);
  -- an update logs only the fields it changed, so the person comes from the row itself
  select pg_catalog.array_agg(distinct x.pid) into resync
  from (select coalesce((c2.after ->> 'person_id')::uuid, (c2.before ->> 'person_id')::uuid,
                        (select e.person_id from core.person_email e where e.id = c2.row_id),
                        (select a.person_id from core.person_auth a where a.id = c2.row_id)) as pid
        from audit.change c2 where c2.request_id = q.id and c2.table_name in ('core.person_email', 'core.person_auth')
        union
        select c2.row_id from audit.change c2
        where c2.request_id = q.id and c2.table_name = 'core.person' and c2.fields && array['active', 'can_sign_in', 'kind']) x
  where x.pid is not null;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req, 'undone', q.id,
                                       'auth_resync', coalesce(pg_catalog.to_jsonb(resync), '[]'::jsonb));
end
$$;

-- ================================================================ Undo follows the rule of the edit (V545)
create function finance.may_undo(p_request uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  return not exists (
    select 1 from audit.change c
    cross join lateral (select case when c.table_name = 'finance.invoice' then c.row_id
      when c.table_name = 'finance.invoice_line' then (select x.invoice_id from finance.invoice_line x where x.id = c.row_id)
      when c.table_name = 'finance.expense_line' then (select x.invoice_id from finance.expense_line x where x.id = c.row_id)
      when c.table_name = 'finance.receipt' then (select x.invoice_id from finance.receipt x where x.id = c.row_id) end as id) i
    where c.request_id = p_request
      and c.table_name in ('finance.invoice', 'finance.invoice_line', 'finance.expense_line', 'finance.receipt')
      and i.id is not null
      and not finance.may_write_partner((select m.partner_id from finance.partner_match(i.id) m limit 1)));
end
$$;
revoke all on function finance.may_undo(uuid) from public, anon, authenticated;

create or replace function audit.undo_allowed(q audit.request, me uuid)
 returns boolean
language plpgsql
 stable security definer
 set search_path = ''
as $$
declare
  window_h int := coalesce((core.setting_at('audit.undo_window_hours', null, core.riyadh_today()) #>> '{}')::int, 24);
begin
  -- A rule-only record (a private My day note, V454) is undone only by someone its own rule lets see every row the
  -- request touched — admins included, ahead of their shortcut (QA-211).
  if exists (select 1 from audit.change c
             join core.entity e on e.table_name = c.table_name and e.active and e.rule_only
             where c.request_id = q.id and not authz.can_see_as(me, c.table_name, c.row_id)) then
    return false;
  end if;
  if authz.is_admin() then
    return true;
  end if;
  if audit.touches_access(q.id) then
    return false;
  end if;
  -- My profile (V9, V97): a change you made to your own names or your own profile is yours to undo within the window,
  -- whatever your level on the people pages — exactly what api.profile_update let you change.
  if q.actor_id = me and q.at > core.clock() - pg_catalog.make_interval(hours => window_h)
     and not exists (
       select 1 from audit.change c
       where c.request_id = q.id
         and not ((c.table_name = 'core.person' and c.row_id = me
                   and c.fields <@ array['full_name_en', 'full_name_ar', 'nickname_en', 'nickname_ar'])
                  or (c.table_name = 'core.person_profile'
                      and exists (select 1 from core.person_profile pp where pp.id = c.row_id and pp.person_id = me)))) then
    return true;
  end if;
  if exists (select 1 from audit.change c where c.request_id = q.id and not authz.can_see_as(me, c.table_name, c.row_id)) then
    return false;
  end if;
  -- a Finance entry of an invoice: undone by whoever may change it now, so after the client moved to a colleague it is
  -- the colleague's to put right (V545, Landing 63)
  if not finance.may_undo(q.id) then
    return false;
  end if;
  -- a tender's client ID is named on Finance with Full on Finance (V614), so its undo is judged there too, not on the
  -- tender's Pipeline page (QA-539)
  if authz.level_of(me, 'finance') = 'full'
     and not exists (select 1 from audit.change c where c.request_id = q.id
                     and not (c.table_name = 'pipeline.tender' and c.fields <@ array['client_identifier_id'])) then
    return true;
  end if;
  if not exists (select 1 from audit.change c
                 left join core.entity e on e.table_name = c.table_name and e.active
                 where c.request_id = q.id
                   and (e.id is null or authz.record_level(me, c.table_name, c.row_id) < 'full')) then
    return true;
  end if;
  if q.at <= core.clock() - pg_catalog.make_interval(hours => window_h) then
    return false;
  end if;
  -- an owner of every record it changed, with at least Own on each one's page. For a comment the "record" is the
  -- record the comment sits on (its entity_table), and the comment's author counts as its owner.
  return not exists (
    select 1 from audit.change c
    left join core.entity e on e.table_name = c.table_name and e.active
    left join core.comment cc on c.table_name = 'core.comment' and cc.id = c.row_id
    left join core.entity er on cc.entity_table = er.table_name and er.active
    where c.request_id = q.id
      and ((c.table_name <> 'core.comment' and e.id is null)
           or (c.table_name = 'core.comment' and er.id is null)
           or not (((c.table_name = 'core.comment' and er.page_key is null and er.level is null)
                    or (c.table_name <> 'core.comment' and e.page_key is null and e.level is null))
                   or authz.record_level(me, c.table_name, c.row_id) >= 'own')
           or (q.actor_id is distinct from me and not (me = any (core.owners_of(c.table_name, c.row_id))
                                                        or (cc.id is not null and me = cc.created_by)))));
end
$$;

-- ================================================================ the self-check says a number that counts twice (V544)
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
  -- 5. a number that counts more than once, here or beside another day: every copy after the first is too much
  gaps := gaps || coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', 'counted_twice', 'number', d.number, 'source', d.source,
             'partner_id', d.partner_id, 'left', d.total, 'right', d.total - d.extra, 'difference', d.extra, 'failing', true)
           order by d.number)
    from (select u.number, min(u.source) as source, (pg_catalog.array_agg(u.partner_id order by u.day, u.id))[1] as partner_id,
                 sum(u.revenue) as total, sum(u.revenue) - (pg_catalog.array_agg(u.revenue order by u.day, u.id))[1] as extra
          from (select distinct t.number, t.source, t.id, t.partner_id, t.day, t.revenue from finance.counts_twice t) u
          group by u.number having bool_or(u.day between p_from and p_to)) d), '[]'::jsonb);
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

-- ================================================================ a status seen before its invoice (V546)
alter table work.import_batch add column refused jsonb;
comment on column work.import_batch.refused is
  'V546: the invoices of this file that do not count and were not stored: number, status and its time. An older file never brings one in as paid.';

create or replace function work.import_elsewhere(p_partner uuid, p_rows jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off
as $$
begin
  perform authz.require('finance', 'own');
  if p_partner is null or not exists (select 1 from partner.partner where id = p_partner and deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if p_rows is null or pg_catalog.jsonb_typeof(p_rows) <> 'array' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  return coalesce((
    with asked as materialized (
      select (x ->> 'row_no')::int as row_no, x ->> 'kind' as kind,
             nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(x ->> 'transaction_ref', ''))), '') as txn,
             nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(x ->> 'invoice_ref', ''))), '') as inv,
             nullif(x ->> 'status_at', '')::timestamptz as status_at
      from pg_catalog.jsonb_array_elements(p_rows) x
      where x ->> 'kind' in ('invoice', 'transaction', 'expense')
        and not coalesce((x ->> 'only_stored')::boolean, false)
    ),
    -- the numbers a row is known by: an expense only by its transaction, a listed transaction by both
    numbers as (
      select a.row_no, 'transaction' as of_kind, a.txn as number from asked a where a.kind <> 'invoice' and a.txn is not null
      union all
      select a.row_no, 'invoice', a.inv from asked a where a.kind <> 'expense' and a.inv is not null
    ),
    stored as materialized (
      select r.partner_id, r.kind, r.created_at, pg_catalog.upper(pg_catalog.btrim(r.transaction_ref)) as txn,
             pg_catalog.upper(pg_catalog.btrim(r.invoice_ref)) as inv,
             coalesce(norm.fold(r.status_text), '') in ('cancelled', 'canceled', 'void', 'voided') as cancelled,
             exists (select 1 from finance.exclusion_rule e
                     where e.deleted_at is null and e.kind = 'invoice' and e.partner_id = r.partner_id
                       and e.value_key = norm.fold(coalesce(r.transaction_ref, r.invoice_ref))) as put_out
      from work.import_record r where r.deleted_at is null and r.kind in ('transaction', 'invoice')
    ),
    held_by as (
      select s.partner_id, v.of_kind, v.number, s.created_at, false as recorded
      from stored s cross join lateral (values ('transaction', s.txn), ('invoice', s.inv)) v(of_kind, number)
      where v.number is not null and not s.cancelled and not s.put_out
    ),
    typed as (
      select m.partner_id, case when i.kind = 'transaction' then 'transaction' else 'invoice' end as of_kind, n.number,
             i.created_at, true as recorded
      from (select distinct number from numbers) n
      join finance.invoice i on pg_catalog.upper(pg_catalog.btrim(i.ref)) = n.number and i.deleted_at is null
        and i.kind in ('transaction', 'standalone', 'billing')
        and coalesce(norm.fold(i.status_raw), '') not in ('cancelled', 'canceled', 'void', 'voided')
      cross join lateral finance.partner_match(i.id) m
      where not exists (select 1 from finance.exclusion_rule e
                        where e.deleted_at is null and e.kind = 'invoice' and e.partner_id = m.partner_id
                          and e.value_key = norm.fold(i.ref))
    ),
    -- a row this organisation already has is an update of its own row, never held, unless it was cancelled here
    own as (
      select distinct a.row_no from asked a join stored s on s.partner_id = p_partner and not s.cancelled
        and ((a.kind = 'invoice' and s.inv = a.inv) or (a.kind <> 'invoice' and s.txn = a.txn))
    ),
    -- an invoice a newer file said does not count, seen before it was ever stored (V546)
    refused as (
      select distinct on (a.row_no) a.row_no, a.inv as number, w.status
      from asked a
      join (select f ->> 'number' as number, f ->> 'status' as status, (f ->> 'status_at')::timestamptz as status_at
            from work.import_batch b cross join lateral pg_catalog.jsonb_array_elements(b.refused) f
            where b.deleted_at is null and b.status = 'confirmed' and b.refused is not null) w on w.number = a.inv
      where a.kind = 'invoice' and work.status_older(a.status_at, w.status_at)
      order by a.row_no, w.status_at desc
    ),
    found as (
      select distinct on (n.row_no) n.row_no, n.number, h.partner_id, h.recorded
      from numbers n
      join (select * from held_by union all select * from typed) h on h.of_kind = n.of_kind and h.number = n.number
      where h.partner_id is distinct from p_partner and not exists (select 1 from own o where o.row_no = n.row_no)
      order by n.row_no, h.partner_id nulls last, h.created_at
    )
    select pg_catalog.jsonb_agg(x.row order by x.row_no) from (
    select f.row_no, pg_catalog.jsonb_build_object('row_no', f.row_no, 'number', f.number,
             'recorded', f.recorded, 'partner_id', f.partner_id,
             'name_en', coalesce(p.trade_name_en, p.trade_name_ar, p.number), 'name_ar', coalesce(p.trade_name_ar, p.trade_name_en, p.number)) as row
    from found f left join partner.partner p on p.id = f.partner_id
    where not exists (select 1 from refused w where w.row_no = f.row_no)
    union all
    select w.row_no, pg_catalog.jsonb_build_object('row_no', w.row_no, 'number', w.number, 'newer_status', w.status)
    from refused w) x), '[]'::jsonb);
end
$$;

create or replace function work.import_apply(p_batch uuid, p_rows jsonb, p_held jsonb default '[]'::jsonb, p_decisions jsonb default '{}'::jsonb)
 returns jsonb
language plpgsql
 security definer
 set search_path = ''
as $$
declare
  me uuid := authz.require('finance', 'own');
  batch work.import_batch;
  r jsonb;
  s jsonb;
  settled jsonb;
  out_rows jsonb := '[]'::jsonb;
  held jsonb := coalesce(p_held, '[]'::jsonb);
  answer jsonb;
  added int := 0;
  repeated int := 0;
  kept jsonb := '[]'::jsonb;
  elsewhere jsonb;
  taken jsonb;
begin
  if p_batch is not null and p_rows is not null and pg_catalog.jsonb_typeof(p_rows) = 'array' then
    select * into batch from work.import_batch where id = p_batch and deleted_at is null;
  end if;
  -- anything the old statement refuses, it refuses in its own words
  if batch.id is null or batch.status <> 'draft' then
    return work.import_apply_core(p_batch, p_rows, p_held, p_decisions);
  end if;
  -- one import is confirmed at a time, so two of them can never store one invoice under two organisations (V542)
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('work.import_apply', 0));
  -- the whole of one Confirm is one change, so its Undo takes all of it back
  perform audit.begin('ui', 'import.confirmed', pg_catalog.jsonb_build_object('batch', p_batch));
  elsewhere := work.import_elsewhere(batch.partner_id, p_rows);
  settled := work.expense_settle(batch.partner_id,
    coalesce((select pg_catalog.jsonb_agg(x) from pg_catalog.jsonb_array_elements(p_rows) x where x ->> 'kind' = 'expense'), '[]'::jsonb));
  for r in select value from pg_catalog.jsonb_array_elements(p_rows) loop
    select x into taken from pg_catalog.jsonb_array_elements(elsewhere) x where x -> 'row_no' = r -> 'row_no' limit 1;
    if taken is not null and r ->> 'kind' <> 'promo' and not coalesce((r ->> 'only_stored')::boolean, false) then
      held := held || pg_catalog.jsonb_build_object('row_no', (r ->> 'row_no')::int, 'reason',
        case when taken ->> 'newer_status' is not null
             then pg_catalog.format('A newer file already said %s: not counted', taken ->> 'newer_status')
             when taken ->> 'partner_id' is null
             then 'Already recorded with no organisation yet: held, so it is not counted twice'
             else pg_catalog.format('Already stored under %s: held, so it is not counted twice', taken ->> 'name_en') end);
      continue;
    end if;
    if r ->> 'kind' = 'expense' then
      select x into s from pg_catalog.jsonb_array_elements(settled) x
        where x -> 'row_no' = r -> 'row_no'
          and x ->> 'transaction_ref' = pg_catalog.btrim(coalesce(r ->> 'transaction_ref', ''))
        limit 1;
      if s is not null and (s ->> 'held')::boolean then
        held := held || pg_catalog.jsonb_build_object('row_no', (r ->> 'row_no')::int,
          'reason', 'An expense is keyed to a transaction number, never to a tax invoice number: held for a person');
        continue;
      end if;
      if s is not null and s ? 'keys' and (s ->> 'cost') is not null then
        r := pg_catalog.jsonb_set(r, '{cost}', s -> 'cost');
        kept := kept || s;
        added := added + (s ->> 'added')::int;
        repeated := repeated + (s ->> 'repeated')::int;
      end if;
    end if;
    out_rows := out_rows || r;
  end loop;
  -- an invoice that does not count and was never stored leaves its number, status and time behind, so an older file read
  -- later does not bring it in as paid (V546)
  update work.import_batch b set refused = w.refused
  from (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('number', pg_catalog.upper(pg_catalog.btrim(x ->> 'invoice_ref')),
                 'status', x ->> 'status_text', 'status_at', x ->> 'status_at')) as refused
        from pg_catalog.jsonb_array_elements(out_rows) x
        where x ->> 'kind' = 'invoice' and coalesce((x ->> 'only_stored')::boolean, false)
          and nullif(x ->> 'status_at', '') is not null and nullif(pg_catalog.btrim(x ->> 'invoice_ref'), '') is not null
          and not exists (select 1 from work.import_record r where r.partner_id = batch.partner_id and r.deleted_at is null
                          and r.kind <> 'promo' and r.invoice_ref = pg_catalog.btrim(x ->> 'invoice_ref'))) w
  where b.id = p_batch and w.refused is not null;
  answer := work.import_apply_core(p_batch, out_rows, held, p_decisions);
  if pg_catalog.jsonb_array_length(kept) > 0 then
    perform audit.begin('ui', 'import.expense_keys', pg_catalog.jsonb_build_object('count', added));
    update work.import_record x
      set expense_keys = array(select pg_catalog.jsonb_array_elements_text(k.s -> 'keys')),
          updated_at = now(), updated_by = me, version = x.version + 1
      from (select value as s from pg_catalog.jsonb_array_elements(kept)) k
      where x.partner_id = batch.partner_id and x.deleted_at is null and x.transaction_ref = k.s ->> 'transaction_ref'
        and x.expense_keys is distinct from array(select pg_catalog.jsonb_array_elements_text(k.s -> 'keys'));
    perform audit.end();
  end if;
  perform audit.end();
  return answer || pg_catalog.jsonb_build_object('expense_lines',
    pg_catalog.jsonb_build_object('added', added, 'repeated', repeated));
end
$$;
