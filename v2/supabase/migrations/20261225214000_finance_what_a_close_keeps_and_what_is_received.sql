-- The faults of the Finance walk of 31 Dec (V854 to V856). No revenue, cost or profit of any month moves by this file.
-- (1) Received holds every paid sale, also one that waits for its invoice. (2) Closing a month keeps the services of what it
-- counted, and adds no warning of its own. (3) A move to another organisation after the close is a late change. (4) The
-- Overview's checks count a number that counts more than once. (5) A sale paid after its month was closed says so.

alter table finance.month_close add column service_snapshot jsonb;
comment on column finance.month_close.service_snapshot is
  'V855: the services of the units the month counted, as at the close; it never changes. Empty (null) for a month closed before.';

create or replace function finance.month_close_fixed() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if TG_OP = 'DELETE' or new.deleted_at is distinct from old.deleted_at then
    raise exception using errcode = 'P0001', message = 'finance.month_never_reopens', detail = old.month::text;
  end if;
  if new.snapshot is distinct from old.snapshot or new.import_snapshot is distinct from old.import_snapshot
     or new.service_snapshot is distinct from old.service_snapshot
     or new.month is distinct from old.month then
    raise exception using errcode = 'P0001', message = 'finance.snapshot_never_changes';
  end if;
  return new;
end
$$;

-- each kept unit as it stands today: its own row, or the ones that have come in its place since (V540). No close, no work.
-- A function, not a part of the view: every Finance read plans the view several times over, and this would double it.
create or replace function finance.kept_today()
returns table (id uuid, missing_transaction boolean, missing_invoice boolean, provisional boolean)
language plpgsql stable set search_path = '' set jit = 'off'
as $$
begin
  if not exists (select 1 from finance.month_close c where c.deleted_at is null and c.import_snapshot is not null) then
    return;
  end if;
  return query
  select x.id, pg_catalog.bool_or(x.missing_transaction), pg_catalog.bool_or(x.missing_invoice), pg_catalog.bool_or(x.provisional)
  from (select coalesce(g.kept_id, l.id) as id, l.missing_transaction, l.missing_invoice, l.provisional
        from finance.import_unit_live l
        left join finance.import_again g on g.id = l.id and g.same_partner) x
  group by x.id;
end
$$;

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
       -- what is still missing beside the unit is read as it stands today: closing a month adds no warning (V855)
       coalesce(t.missing_transaction, false), coalesce(t.missing_invoice, false), k.cost_sar is null, coalesce(t.provisional, false),
       true,
       r.status_text, r.direct_url, k.mapped_kind, k.number, null::uuid, null::text, null::text, null::text,
       false, k.eff_partner_id, k.merged_by, false,
       true, false
from kept k
join work.import_record r on r.id = k.id
left join finance.kept_today() t on t.id = k.id;


create or replace view finance.money_service_row with (security_invoker = true) as
 with u as materialized (
  select c.id as invoice_id, c.unit_kind, c.number as ref, c.month_on, c.revenue, c.cost, c.provisional from finance.counted_unit c
), kept as materialized (
  -- the services a closed month's units were closed with (V855); a month closed before that goes on being read as it is
  select c.month, (e ->> 'id')::uuid as invoice_id, e ->> 'unit_kind' as unit_kind, e ->> 'part' as part,
         (e ->> 'service_id')::uuid as service_id, (e ->> 'revenue')::numeric as revenue, (e ->> 'cost')::numeric as cost
  from finance.month_close c cross join lateral pg_catalog.jsonb_array_elements(c.service_snapshot) e
  where c.deleted_at is null and c.service_snapshot is not null
), fresh as materialized (
  select u.* from u
  where not exists (select 1 from kept k where k.month = u.month_on and k.invoice_id = u.invoice_id and k.unit_kind = u.unit_kind)
), lines AS (
         SELECT u.invoice_id,
            u.unit_kind,
                CASE
                    WHEN (x.service_id IS NULL) THEN 'no_service'::text
                    WHEN x.counts_as_income THEN 'service'::text
                    ELSE 'not_income'::text
                END AS part,
            x.service_id,
            x.total_sar
           FROM (fresh u
             JOIN finance.line_service x ON (((x.invoice_id = u.invoice_id) AND (NOT x.wallet))))
          WHERE (u.unit_kind <> 'monthly_fee'::text)
        UNION ALL
         SELECT u.invoice_id,
            u.unit_kind,
                CASE
                    WHEN (x.service_id IS NULL) THEN 'no_service'::text
                    WHEN x.counts_as_income THEN 'service'::text
                    ELSE 'not_income'::text
                END AS "case",
            x.service_id,
            COALESCE(x.amount_sar, u.revenue) AS "coalesce"
           FROM (fresh u
             JOIN finance.import_line_service x ON ((x.record_id = u.invoice_id)))
        ), covered AS (
         SELECT l.invoice_id,
            l.unit_kind,
            sum(l.total_sar) AS total
           FROM lines l
          GROUP BY l.invoice_id, l.unit_kind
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
            (u.revenue - COALESCE(c.total, (0)::numeric))
           FROM (fresh u
             LEFT JOIN covered c ON (((c.invoice_id = u.invoice_id) AND (c.unit_kind = u.unit_kind))))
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
            round((u.cost *
                CASE
                    WHEN (u.revenue = (0)::numeric) THEN (0)::numeric
                    ELSE (p.revenue / u.revenue)
                END), 2) AS cost_part,
            row_number() OVER (PARTITION BY p.invoice_id, p.unit_kind ORDER BY (abs(p.revenue)) DESC, p.part, p.service_id) AS k
           FROM ((parts p
             JOIN fresh u ON (((u.invoice_id = p.invoice_id) AND (u.unit_kind = p.unit_kind))))
             LEFT JOIN covered c ON (((c.invoice_id = p.invoice_id) AND (c.unit_kind = p.unit_kind))))
          WHERE ((p.part <> 'not_split'::text) OR (p.revenue <> (0)::numeric) OR (c.invoice_id IS NULL))
        )
 SELECT invoice_id,
    unit_kind,
    ref,
    month_on,
    provisional,
    part,
    service_id,
    revenue,
    (cost_part +
        CASE
            WHEN (k = 1) THEN (unit_cost - sum(cost_part) OVER (PARTITION BY invoice_id, unit_kind))
            ELSE (0)::numeric
        END) AS cost
   FROM shared s
 union all
 select u.invoice_id, u.unit_kind, u.ref, u.month_on, u.provisional, k.part, k.service_id, k.revenue, k.cost
 from kept k join u on u.month_on = k.month and u.invoice_id = k.invoice_id and u.unit_kind = k.unit_kind;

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
  services jsonb;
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
  -- the services of every unit the month counts, as the figures split them now (V855)
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.invoice_id, 'unit_kind', s.unit_kind,
           'part', s.part, 'service_id', s.service_id, 'revenue', s.revenue, 'cost', s.cost)
         order by s.ref, s.invoice_id, s.part, s.service_id), '[]'::jsonb)
  into services from finance.money_service_row s where s.month_on = m;
  insert into finance.month_close (month, closed_by, snapshot, import_snapshot, service_snapshot, note, created_by)
  values (m, me, snap, imported, services, p_note, me) returning id into rid;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', rid, 'month', m, 
    'units', pg_catalog.jsonb_array_length(snap) + pg_catalog.jsonb_array_length(imported));
end
$$;

create or replace view finance.late_change with (security_invoker = true) as
with recursive snap as (
  select c.month, (e ->> 'invoice_id')::uuid as invoice_id, e ->> 'unit_kind' as unit_kind, e ->> 'ref' as ref,
         (e ->> 'partner_id')::uuid as partner_id, e ? 'partner_id' as kept_who,
         (e ->> 'revenue')::numeric as revenue, (e ->> 'cost')::numeric as cost
  from finance.month_close c cross join lateral pg_catalog.jsonb_array_elements(c.snapshot) e
  where c.deleted_at is null
),
live as materialized (
  select r.month_on, r.invoice_id, r.unit_kind, r.ref, r.partner_id, r.revenue, r.cost, r.counted, r.excluded_by
  from finance.money_row_live r where r.counted or r.excluded_by is not null
),
-- an organisation merged into another is the other one: a merge moves nothing out of the month
now_is as (
  select p.id, p.merged_into_id as partner_id from partner.partner p where p.merged_into_id is not null
  union
  select w.id, p.merged_into_id from now_is w join partner.partner p on p.id = w.partner_id where p.merged_into_id is not null
),
stands as (
  select w.id, w.partner_id from now_is w
  where not exists (select 1 from partner.partner p where p.id = w.partner_id and p.merged_into_id is not null)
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
  -- the month keeps it under the organisation it was closed with; where it stands now is said apart, whatever else changed
  select s.month, s.invoice_id, s.unit_kind, s.ref, 'partner_changed', 0, 0
  from snap s
  join live n on n.invoice_id = s.invoice_id and n.unit_kind = s.unit_kind and n.counted
  left join stands w on w.id = s.partner_id
  where s.kept_who and n.partner_id is distinct from coalesce(w.partner_id, s.partner_id)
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
         when 'partner_changed' then (coalesce(i.updated_at, i.created_at) at time zone 'Asia/Riyadh')::date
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


create or replace function finance.health(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  d0 date := coalesce(p_from, '2000-01-01');
  d1 date := coalesce(p_to, '2100-12-31');
begin
  perform authz.require('finance', 'view');
  if d1 < d0 then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'period';
  end if;
  return (
    with latest as (
      select distinct on (b.file) b.id, b.file from finance.import_batch b order by b.file, b.export_time desc, b.created_at desc
    ),
    held as (
      select h.reason_key, l.file, h.ref, finance.raw_amount(h.raw) as amount
      from finance.import_held h join latest l on l.id = h.batch_id
      where not h.written
    ),
    u as (select * from finance.money_row r where r.created_on between d0 and d1),
    items as (
      select 'held_' || h.file || '_' || h.reason_key as key, pg_catalog.count(*)::int as n, sum(h.amount) as amount
      from held h where not (h.file = 'expenses' and h.reason_key = 'no_invoice')
      group by h.file, h.reason_key
      union all
      select 'drop_cost_export_again', pg_catalog.count(distinct h.ref)::int, sum(h.amount)
      from held h
      where h.file = 'expenses' and h.reason_key = 'no_invoice'
        and exists (select 1 from finance.invoice i where i.ref = h.ref and i.deleted_at is null)
      union all
      select 'excluded', pg_catalog.count(*)::int, sum(u.revenue) from u where u.excluded_by is not null and u.paid
      union all
      select 'hidden', pg_catalog.count(*)::int, sum(i.total_sar)
      from finance.invoice i cross join lateral finance.exclusion_of(i.id) x
      where i.deleted_at is null and x.mode = 'hide' and i.created_on between d0 and d1
      union all
      select 'no_organisation', pg_catalog.count(*)::int, sum(u.revenue) from u where u.counted and u.match_state = 'none'
      union all
      select 'unknown_client_id', pg_catalog.count(*)::int, sum(u.revenue)
      from u where u.counted and u.match_state = 'unknown_client_id'
      union all
      select 'match_conflict', pg_catalog.count(*)::int, sum(u.revenue) from u where u.counted and u.match_state = 'conflict'
      union all
      select 'provisional', pg_catalog.count(*)::int, sum(u.revenue) from u where u.counted and u.provisional
      union all
      select 'losses', pg_catalog.count(*)::int, sum(u.profit) from u where u.counted and u.loss
      union all
      select 'checks_failed', pg_catalog.count(*)::int, sum(pg_catalog.abs(c.amount_sar))
      from finance.check c join finance.invoice i on i.id = c.invoice_id
      where not c.ok and i.created_on between d0 and d1
      union all
      -- a number that counts more than once: the list Checks shows, one line a number (V856)
      select 'counted_twice', pg_catalog.count(*)::int, sum(d.extra)
      from (select sum(w.revenue) - (pg_catalog.array_agg(w.revenue order by w.day, w.copy))[1] as extra
            from (select t.number, t.copy, min(t.day) as day, sum(t.revenue) as revenue, pg_catalog.bool_or(t.day between d0 and d1) as here
                  -- the sales one invoice bills are one copy of its number, as in Checks
                  from (select distinct on (x.number, x.source, x.id) x.number, x.day, x.revenue, coalesce(x.copy, 'none') as copy
                        from finance.counts_twice x
                        order by x.number, x.source, x.id, x.other_source desc, x.other_id) t
                  group by t.number, t.copy) w
            group by w.number having pg_catalog.bool_or(w.here)) d
      union all
      select 'differences_open', pg_catalog.count(*)::int, null::numeric
      from finance.import_difference d where d.state = 'open' and d.deleted_at is null
      union all
      select 'proposals_open', pg_catalog.count(*)::int, null::numeric
      from finance.billing_proposal p where p.state = 'open' and p.deleted_at is null
      union all
      select 'estimates_in_use', pg_catalog.count(*)::int, sum(u.estimate) from u where u.counted and u.estimate is not null
      union all
      select 'pins_stale', pg_catalog.count(*)::int, sum(i.total_sar)
      from partner.match_pin p
      join finance.invoice i on i.id = p.source_id and i.deleted_at is null
      cross join lateral finance.partner_match_unpinned(i.id) x
      where p.deleted_at is null and x.state = 'matched' and x.partner_id <> p.partner_id and i.created_on between d0 and d1
    )
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', i.key, 'count', i.n, 'amount_sar', i.amount)
                                         order by i.key) filter (where i.n > 0), '[]'::jsonb)
    from items i
  );
end
$function$;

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
        and (wanted_code is null or i.code_key = wanted_code
             -- or a use of the code was recorded on it by hand (V820, V857)
             or exists (select 1 from finance.code_use x join partner.identifier d on d.id = x.code_id and d.deleted_at is null
                        where x.invoice_id = i.id and x.deleted_at is null and d.kind = 'discount_code' and d.value_key = wanted_code))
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
      where code_view and (source_promo = p_code or norm.code_key(source_promo) = wanted_code
                           -- the imported copy of an invoice typed here takes its code and its uses (V820)
                           or id in (select x.id from finance.code_sale x where x.source = 'import' and x.code_key = wanted_code))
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
      union all
      -- a paid sale with no invoice of its own yet: paid all the same, so all of it is received (V854). It has no invoice
      -- number to show, and it never joins an invoice that happens to carry the same number.
      select 'import:sale:' || coalesce(transaction_number, invoice_id), null, unit_kind, partner_id, amount_sar, amount_sar,
             0::numeric, dpin, case when transaction_number is null then '{}' else array[transaction_number] end
      from counted_rows
      where source = 'import' and invoice_number is null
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
      from finance.import_unit_live r
      where not r.fully_paid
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
             i.status_raw as status, 'manual'::text as source, null::text as direct_url, r.paid as late_paid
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
        and (wanted_code is null or i.code_key = wanted_code
             -- or a use of the code was recorded on it by hand (V820, V857)
             or exists (select 1 from finance.code_use x join partner.identifier d on d.id = x.code_id and d.deleted_at is null
                        where x.invoice_id = i.id and x.deleted_at is null and d.kind = 'discount_code' and d.value_key = wanted_code))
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
             r.status_text as status, 'import'::text as source, r.direct_url, r.late_paid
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
             y.created_on, y.amount, y.received, y.remaining, y.status, y.source, y.direct_url, y.late_paid
      from (
        select distinct on (x.k) x.*
        from (
          select coalesce(d.source_partner_id::text, '') || '|' || coalesce(d.unit_kind, '') || '|'
                 || coalesce(d.transaction_number, d.invoice_number, '') as k, 0 as pri,
                 null::text as invoice_id, null::text as unit_kind, null::text as transaction_number,
                 null::text as invoice_number, null::uuid as source_partner_id, null::uuid as partner_id,
                 null::date as created_on, null::numeric as amount, null::numeric as received,
                 null::numeric as remaining, null::text as status, null::text as source, null::text as direct_url,
                 null::boolean as late_paid
          from deduped d
          union all
          select coalesce(u.source_partner_id::text, '') || '|' || coalesce(u.unit_kind, '') || '|'
                 || coalesce(u.transaction_number, u.invoice_number, ''),
                 case when u.source = 'manual' then 1 else 2 end,
                 u.invoice_id, u.unit_kind, u.transaction_number, u.invoice_number, u.source_partner_id,
                 u.partner_id, u.created_on, u.amount, u.received, u.remaining, u.status, u.source, u.direct_url, u.late_paid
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
        -- a use recorded on an invoice typed here whose imported copy counts: what it gives beyond the copy's own discount
        + coalesce((
          select pg_catalog.sum(x.discount_sar - case when r.source_promo = p_code or norm.code_key(r.source_promo) = wanted_code
                                                      then coalesce(r.promo_discount_sar, 0) else 0 end)
          from finance.code_sale x join finance.import_unit r on r.id = x.id
          where x.source = 'import' and x.use_id is not null and x.discount_sar is not null and x.code_key = wanted_code
            and r.fully_paid and r.excluded_by is null
            and r.record_date between p_from and p_to
            and (p_partner is null or r.eff_partner_id = p_partner)
            and (client_key is null or exists (select 1 from partner.identifier d where d.deleted_at is null
                 and d.kind = 'payments_client_id' and d.value_key = client_key and d.partner_id = r.partner_id))), 0)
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
          'status', n.status, 'source', n.source, 'direct_url', n.direct_url,
          'late_paid', coalesce(n.late_paid, false))
          order by n.created_on desc nulls last, coalesce(n.transaction_number, n.invoice_number) nulls last)
        from (select * from pending order by created_on desc nulls last,
                     coalesce(transaction_number, invoice_number) nulls last limit 1000) n
        left join partner.partner p on p.id = n.partner_id), '[]'::jsonb)
    )
  );
end
$$;
