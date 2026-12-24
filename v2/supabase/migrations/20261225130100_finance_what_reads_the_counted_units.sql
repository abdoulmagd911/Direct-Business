-- Landing 93 (V549, V597, V598): what reads the units after 20261225130000. Views and functions only.

-- ================================================================ which sales count, in one place
-- Every unit the figures count, one row each: paid, not excluded, recorded here before imported, a closed month as it was
-- closed. A reader that needs "which sales count" reads this and copies nothing.
create view finance.counted_unit with (security_invoker = true) as
with mr as materialized (select m.* from finance.money_row m)
select 'recorded'::text as source, m.invoice_id as id, m.partner_id, m.partner_id as eff_partner_id, m.unit_kind, m.ref as number,
       case when m.unit_kind = 'transaction' then m.ref end as transaction_ref,
       case when m.unit_kind <> 'transaction' then m.ref end as invoice_ref,
       m.created_on as day, m.month_on, m.revenue, m.cost, m.provisional, false as frozen
from mr m where m.counted
union all
select 'import', i.id, i.partner_id, i.eff_partner_id, i.mapped_kind, i.number, i.transaction_ref, i.invoice_ref,
       i.record_date, pg_catalog.date_trunc('month', i.record_date::timestamp)::date, i.revenue_sar, i.cost_sar,
       i.cost_sar is null, i.frozen
from finance.import_unit i
where i.fully_paid and i.excluded_by is null and not i.promo_pool and i.record_date is not null
  and (i.frozen or not exists (select 1 from mr m where (m.counted or m.excluded_by is not null)
                               and m.partner_id = i.partner_id and m.unit_kind = i.mapped_kind and m.ref = i.number));
comment on view finance.counted_unit is
  'V549: every sale the figures count, once each. The one place that says which sales count: read it, never copy it.';
revoke all on finance.counted_unit from public;

create or replace view finance.counts_twice with (security_invoker = true) as
 with unit as materialized (
  select u.source, u.id, u.eff_partner_id as partner_id, u.day, u.revenue,
         pg_catalog.upper(u.transaction_ref) as txn, pg_catalog.upper(u.invoice_ref) as inv
  from finance.counted_unit u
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
         SELECT COALESCE(a.txn, a.inv) AS "coalesce",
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

create or replace view finance.money_service_row with (security_invoker = true) as
 with u as (
  select c.id as invoice_id, c.unit_kind, c.number as ref, c.month_on, c.revenue, c.cost, c.provisional from finance.counted_unit c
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
           FROM (u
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
           FROM (u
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
           FROM (u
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
             JOIN u ON (((u.invoice_id = p.invoice_id) AND (u.unit_kind = p.unit_kind))))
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
   FROM shared s;

-- ================================================================ income by service
-- A transaction's lines are those of its own row in the invoice export; the billing invoice's only where it has none.
-- A product the file writes in the singular and the list in the plural (or the other way round) is the same product. A
-- line, or a listed product, that no service is set for says No service; Not split is left for what has no product at all.
create or replace view finance.import_line_service with (security_invoker = true) as
with word as materialized (
  select p.id, p.service_id, norm.fold(coalesce(p.word, p.name_en)) as key,
         pg_catalog.regexp_replace(norm.fold(coalesce(p.word, p.name_en)), 's$', '') as stem
  from finance.product p where p.deleted_at is null and p.active
),
-- each product as the files write it, and the one of the list it is: the very word first
said as materialized (
  select distinct on (f.key) f.key, w.id, w.service_id
  from (select norm.fold(l.product) as key from work.import_line l where l.deleted_at is null and l.kind = 'item'
        union select norm.fold(r.product) from work.import_record r where r.deleted_at is null) f
  join word w on w.stem = pg_catalog.regexp_replace(f.key, 's$', '')
  order by f.key, w.key is distinct from f.key, w.id
),
item as materialized (
  select l.partner_id, l.number, l.amount_sar, coalesce(its.id, ps.id) as service_id
  from work.import_line l
  left join said w on w.key = norm.fold(l.product)
  left join finance.item_service it on it.item_key = finance.item_head(l.name) and it.active and it.deleted_at is null
  left join finance.service its on its.id = it.service_id and its.deleted_at is null
  left join finance.service ps on ps.id = w.service_id and ps.deleted_at is null
  where l.kind = 'item' and l.deleted_at is null
    and not coalesce(w.id = any ((select finance.wallet_product_ids())::uuid[]), false)
    and not exists (select 1 from pg_catalog.unnest((select finance.wallet_words())) k(k)
                    where pg_catalog.strpos(norm.fold(l.name), k.k) > 0)
),
-- an invoice whose every line is one service, or whose lines have none
one as (
  select i.partner_id, i.number, pg_catalog.min(i.service_id::text)::uuid as service_id
  from item i group by i.partner_id, i.number
  having pg_catalog.count(i.service_id) = 0
      or (pg_catalog.count(distinct i.service_id) = 1 and pg_catalog.count(i.service_id) = pg_catalog.count(*))
),
many as (
  select r.partner_id, r.invoice_ref from work.import_record r
  where r.transaction_ref is not null and r.invoice_ref is not null and r.deleted_at is null
  group by r.partner_id, r.invoice_ref having pg_catalog.count(*) > 1
),
unit as (
  select r.id, r.partner_id, r.invoice_ref, r.product, x.own, not x.own and m.invoice_ref is not null as shared,
         case when x.own then r.transaction_ref else r.invoice_ref end as number
  from work.import_record r
  cross join lateral (select r.transaction_ref is not null
                             and exists (select 1 from item i where i.partner_id = r.partner_id and i.number = r.transaction_ref) as own) x
  left join many m on m.partner_id = r.partner_id and m.invoice_ref = r.invoice_ref
  where r.kind in ('invoice', 'transaction')
),
part as (
  select u.id as record_id, i.amount_sar, i.service_id
  from unit u join item i on i.partner_id = u.partner_id and i.number = u.number
  where not u.shared
  union all
  select u.id, null::numeric, coalesce(w.service_id, o.service_id)
  from unit u
  left join said w on w.key = norm.fold(u.product)
  left join one o on u.shared and o.partner_id = u.partner_id and o.number = u.invoice_ref
  where (u.shared or not exists (select 1 from item i where i.partner_id = u.partner_id and i.number = u.number))
    and (norm.fold(u.product) is not null or o.number is not null)
)
select p.record_id, p.amount_sar, s.id as service_id, coalesce(s.counts_as_income, true) as counts_as_income
from part p left join finance.service s on s.id = p.service_id and s.deleted_at is null;

-- ================================================================ the self-check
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
    -- the lines sit on the row itself, or on the expenses of a sale the transaction list has not brought yet
    join work.import_record c on c.id = u.id or (u.transaction_ref is null and c.kind = 'expense' and c.deleted_at is null
                                                 and c.partner_id = u.partner_id and c.transaction_ref = u.invoice_ref)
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
  -- 6. before the transaction list says which is which: an invoice that repeats, line by line, others of the organisation
  -- that add up to exactly its amount (or one of the same amount with no lines, when only one has its tax number) may be
  -- their billing invoice. It is said, for a person to look at, and nothing stops counting by it.
  gaps := gaps || coalesce((
    with u as materialized (
      select i.id, i.partner_id, i.invoice_ref as number, i.record_date as day, i.amount_sar as amount, i.revenue_sar as revenue,
             nullif(pg_catalog.btrim(i.tax_no), '') is not null as taxed
      from finance.import_unit i
      where i.fully_paid and i.excluded_by is null and not i.promo_pool and i.transaction_ref is null and i.amount_sar > 0
        and i.record_date between p_from - 92 and p_to + 92
    ), said as materialized (
      select u.id, pg_catalog.array_agg(distinct coalesce(norm.fold(l.name), '') || '|' || l.amount_sar::text) as lines
      from u join work.import_line l on l.partner_id = u.partner_id and l.number = u.number and l.kind = 'item' and l.deleted_at is null
      group by u.id
    ), pair as (
      select b.id, b.number, b.partner_id, b.amount, b.revenue, s.amount as part, s.revenue as part_revenue,
             b.day between p_from and p_to or s.day between p_from and p_to as here
      from u b
      join u s on s.partner_id is not distinct from b.partner_id and s.id <> b.id and s.amount <= b.amount
        and s.day between b.day - 92 and b.day + 31
      left join said bl on bl.id = b.id
      left join said sl on sl.id = s.id
      where case when bl.id is not null and sl.id is not null
                 then sl.lines <@ bl.lines
                      and (s.amount < b.amount or (not b.taxed, s.day, s.number) < (not s.taxed, b.day, b.number))
                 else s.amount = b.amount and b.taxed and not s.taxed end
    ), found as (
      select p.number, p.partner_id, min(p.revenue) as revenue, pg_catalog.bool_or(p.here) as here,
             case when pg_catalog.sum(p.part) = min(p.amount) then pg_catalog.sum(p.part_revenue)
                  else pg_catalog.max(p.part_revenue) filter (where p.part = p.amount) end as extra
      from pair p group by p.id, p.number, p.partner_id
    )
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', 'maybe_twice', 'number', f.number, 'source', 'import',
             'partner_id', f.partner_id, 'left', f.revenue + f.extra, 'right', f.revenue, 'difference', f.extra, 'failing', false)
           order by f.number)
    from found f where f.here and f.extra is not null), '[]'::jsonb);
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

-- ================================================================ what is held, and every expense left out with why
-- ================================================================ billing invoices whose sales are not here
-- A paid billing invoice the file marks, that no listed transaction names, and whether its sales are found: sales of the
-- organisation it repeats line by line and that add up to exactly its amount, or one of the same amount. Two billing
-- invoices are never both answered by one sale. It counts nothing either way; one with no sales found is listed in Checks.
create view finance.import_billing with (security_invoker = true) as
with bill as materialized (
  select r.id, r.partner_id, r.invoice_ref as number, r.record_date as day, r.amount_sar as amount, r.revenue_sar as revenue,
         pg_catalog.row_number() over (partition by r.partner_id, r.amount_sar order by r.record_date, r.invoice_ref) as nth
  from work.import_record r
  where r.deleted_at is null and r.kind = 'invoice' and r.transaction_ref is null and r.billing and r.fully_paid
    and r.amount_sar > 0 and r.record_date is not null
    and not exists (select 1 from finance.import_exclusion e where e.record_id = r.id)
    and not exists (select 1 from work.import_record t where t.deleted_at is null and t.partner_id = r.partner_id
                    and t.transaction_ref is not null and t.invoice_ref = r.invoice_ref)
), sale as materialized (
  select u.id, u.partner_id, u.number, u.record_date as day, u.amount_sar as amount
  from finance.import_unit u
  where u.fully_paid and u.amount_sar > 0 and u.record_date is not null and nullif(pg_catalog.btrim(u.tax_no), '') is null
    -- one the list gives to another invoice is billed by that one
    and (u.transaction_ref is null or u.invoice_ref is null or u.invoice_ref = u.transaction_ref)
), said as materialized (
  select x.id, pg_catalog.array_agg(distinct coalesce(norm.fold(l.name), '') || '|' || l.amount_sar::text) as lines
  from (select id, partner_id, number from bill union all select id, partner_id, number from sale) x
  join work.import_line l on l.partner_id = x.partner_id and l.number = x.number and l.kind = 'item' and l.deleted_at is null
  group by x.id
), pair as (
  select b.id, b.amount, s.amount as part, coalesce(sl.lines <@ bl.lines, false) as repeats
  from bill b
  join sale s on s.partner_id = b.partner_id and s.amount <= b.amount and s.day between b.day - 92 and b.day + 31
  left join said bl on bl.id = b.id left join said sl on sl.id = s.id
)
select b.id, b.partner_id, b.number, b.day, b.amount, b.revenue,
       coalesce(p.same >= b.nth or (p.repeated = b.amount and b.nth = 1), false) as found
from bill b
left join (select id, pg_catalog.count(*) filter (where part = amount) as same,
                  pg_catalog.sum(part) filter (where repeats) as repeated from pair group by id) p on p.id = b.id;
comment on view finance.import_billing is 'V549: paid billing invoices the file marks and no listed transaction names, and whether their sales are found.';
revoke all on finance.import_billing from public;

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
      -- an approved expense that is in no figure, and why: its sale is in no file yet, or is not paid
      union all
      select 'cost_no_sale', 'import', x.transaction_ref, 'expense', x.partner_id, x.on_day, x.cost_sar, false
      from (select r.*, coalesce(r.record_date, (r.created_at at time zone 'Asia/Riyadh')::date) as on_day
            from work.import_record r where r.deleted_at is null and r.kind = 'expense') x
      where x.on_day between p_from and p_to and coalesce(x.cost_sar, 0) <> 0
        and not exists (select 1 from work.import_record s
                        where s.deleted_at is null and s.partner_id = x.partner_id and s.kind = 'invoice'
                          and s.transaction_ref is null and s.invoice_ref = x.transaction_ref)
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

-- ================================================================ what is owed (V597)
-- What the imported rows still owe, each amount once. A billing invoice that is stored speaks for the transactions it
-- carries: they are never owed beside it, and once it is paid nothing is. Without it, the status it gave its transactions
-- does; and a transaction nobody has billed yet owes what its own row says.
create view finance.import_owed with (security_invoker = true) as
with rec as materialized (
  select r.*, coalesce(norm.fold(r.status_text), '') in ('cancelled', 'canceled', 'void', 'voided', 'draft') as dead
  from work.import_record r where r.deleted_at is null and r.kind in ('transaction', 'invoice')
),
unit as materialized (
  select u.id, u.partner_id, u.invoice_ref, u.transaction_ref, u.eff_partner_id, u.excluded_by from finance.import_unit_live u
),
open as (
  select r.id from rec r
  where r.transaction_ref is null and not r.fully_paid and not r.dead
    and not exists (select 1 from rec t
                    where t.partner_id = r.partner_id and t.transaction_ref = r.invoice_ref and t.invoice_ref <> r.invoice_ref
                      and (t.status_text is not null
                           or exists (select 1 from rec b where b.partner_id = t.partner_id and b.transaction_ref is null
                                      and b.invoice_ref = t.invoice_ref)))
  union all
  select r.id from rec r
  where r.transaction_ref is not null and not r.fully_paid and not r.dead
    and not exists (select 1 from rec b where b.partner_id = r.partner_id and b.transaction_ref is null and b.invoice_ref = r.invoice_ref)
    and (r.status_text is not null
         or not exists (select 1 from rec s where s.partner_id = r.partner_id and s.transaction_ref is null
                        and s.invoice_ref = r.transaction_ref))
)
select r.id, coalesce(u.eff_partner_id, c.eff_partner_id, r.partner_id) as partner_id,
       case when r.transaction_ref is not null then 'transaction' else 'standalone' end as mapped_kind,
       coalesce(r.transaction_ref, r.invoice_ref) as number, r.record_date, r.amount_sar, r.status_text
from open x
join rec r on r.id = x.id
left join unit u on u.id = r.id
left join lateral (select pg_catalog.min(t.eff_partner_id::text)::uuid as eff_partner_id, pg_catalog.bool_and(t.excluded_by is not null) as out
                   from unit t where t.partner_id = r.partner_id and t.transaction_ref is not null and t.invoice_ref = r.invoice_ref) c
  on r.transaction_ref is null
where coalesce(r.amount_sar, 0) > 0 and u.excluded_by is null and c.out is distinct from true
  and not exists (select 1 from finance.import_exclusion e where e.record_id = r.id);
comment on view finance.import_owed is 'V597: what the imported rows still owe, each amount once.';
revoke all on finance.import_owed from public;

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
      select 'import', u.number, u.mapped_kind, u.partner_id, u.record_date, null::date,
             u.amount_sar, (select d.deal_type from finance.import_deal(u.id) d)
      from finance.import_owed u
      where (p_partner is null or u.partner_id = p_partner)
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

-- the units that wait, not the rows: a sale stored as two rows waits once, and one that counts does not wait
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

create or replace function finance.ledger_marks(p_answer jsonb)
 returns jsonb
language sql
 stable security definer
 set search_path = ''
as $$
  with listed as (
    select 'rows'::text as part, t.r, t.o from pg_catalog.jsonb_array_elements(coalesce(p_answer -> 'rows', '[]'::jsonb)) with ordinality t(r, o)
    union all
    select 'not_yet_counted', t.r, t.o from pg_catalog.jsonb_array_elements(coalesce(p_answer -> 'not_yet_counted', '[]'::jsonb)) with ordinality t(r, o)
  ),
  keyed as materialized (
    select l.part, l.r, l.o, l.r ->> 'source' as source,
           case when l.r ->> 'source' = 'manual' and (l.r ->> 'invoice_id') ~ '^[0-9a-f-]{36}$' then (l.r ->> 'invoice_id')::uuid end as invoice_id,
           nullif(l.r ->> 'source_partner_id', '')::uuid as source_partner_id,
           coalesce(l.r ->> 'number', l.r ->> 'transaction_number', l.r ->> 'invoice_number') as number,
           l.r ->> 'dpin' as dpin
    from listed l
  ),
  kinds as materialized (
    select s.partner_id, finance.partner_deal_type(s.partner_id) as kind
    from (select distinct source_partner_id as partner_id from keyed where source_partner_id is not null) s
  ),
  -- the imported rows of the organisations on the list, one per organisation and number, so each listed row meets its own
  -- in one hashed join; what either row of one sale says holds, the transaction's first (V549)
  imported as materialized (
    select x.partner_id, coalesce(x.transaction_ref, x.invoice_ref) as number,
           (pg_catalog.array_agg(x.deal_type order by x.transaction_ref nulls last) filter (where x.deal_type is not null))[1] as deal_type,
           pg_catalog.bool_or(x.attribution_promo or x.source_promo is not null) as has_code,
           (pg_catalog.array_agg(x.tax_no order by x.transaction_ref nulls last) filter (where x.tax_no is not null))[1] as tax_no
    from work.import_record x
    where x.deleted_at is null and x.kind in ('transaction', 'invoice')
      and x.partner_id in (select k.partner_id from kinds k)
    group by x.partner_id, coalesce(x.transaction_ref, x.invoice_ref)
  ),
  typed as (
    select k.part, k.o, k.r, i.commission_type, d.deal_type, d.deal_type_by,
           coalesce(case when k.source = 'manual' then i.id is not null and k.dpin is not null
                         else k.dpin ~* '^\s*DPIN' or c.tax_no ~* '^\s*DPIN' end, false) as issued
    from keyed k
    left join finance.invoice i on i.id = k.invoice_id
    left join lateral (select x.subkind from partner.identifier x
                       where i.id is not null and x.deleted_at is null and x.kind = 'payments_client_id'
                         and x.value_key = i.client_id_key
                       limit 1) cid on true
    left join imported c on k.source = 'import' and c.partner_id = k.source_partner_id and c.number = k.number
    left join kinds kd on kd.partner_id = k.source_partner_id
    cross join lateral finance.deal_rule(
      case when k.source = 'manual' then i.deal_type else c.deal_type end,
      case when k.source = 'manual' then cid.subkind end,
      case when k.source = 'manual' then i.code_key is not null else coalesce(c.has_code, false) end,
      kd.kind) d
  ),
  done as (
    select t.part, t.o, t.deal_type,
           t.r || pg_catalog.jsonb_build_object(
             'deal_type', t.deal_type, 'deal_type_by', t.deal_type_by,
             'receivable', t.part = 'rows' and coalesce((t.r ->> 'counted')::boolean, true) and t.deal_type = 'postpaid',
             'tax_invoice_issued', t.issued, 'commission_type', t.commission_type,
             'commission_name_en', ck.name_en, 'commission_name_ar', ck.name_ar) as r
    from typed t
    left join finance.commission_kind ck on ck.key = t.commission_type
  )
  select pg_catalog.jsonb_build_object(
    'rows', coalesce((select pg_catalog.jsonb_agg(d.r order by d.o) from done d where d.part = 'rows'), '[]'::jsonb),
    'not_yet_counted', coalesce((select pg_catalog.jsonb_agg(d.r order by d.o) from done d where d.part = 'not_yet_counted'), '[]'::jsonb),
    'by_deal_type', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'deal_type', g.deal_type, 'units', g.units, 'revenue', g.revenue, 'cost', g.cost, 'profit', g.profit,
               'without_cost', g.without_cost)
             order by case g.deal_type when 'prepaid' then 1 when 'postpaid' then 2 when 'tender' then 3 when 'promo' then 4 else 5 end)
      from (select d.deal_type, pg_catalog.count(*)::int as units,
                   coalesce(pg_catalog.sum((d.r ->> 'revenue')::numeric), 0) as revenue,
                   pg_catalog.sum((d.r ->> 'cost')::numeric) as cost,
                   pg_catalog.sum((d.r ->> 'profit')::numeric) as profit,
                   pg_catalog.count(*) filter (where (d.r ->> 'cost') is null)::int as without_cost
            from done d
            where d.part = 'rows' and coalesce((d.r ->> 'counted')::boolean, true)
            group by d.deal_type) g), '[]'::jsonb),
    'can_set_deal_type', authz.level_of(authz.me(), 'finance') >= 'full')
$$;

-- ================================================================ the import
create or replace function work.import_elsewhere(p_partner uuid, p_rows jsonb)
 returns jsonb
language plpgsql
 stable security definer
 set search_path = ''
 set jit = off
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
      from stored s
      -- a transaction and its own row of the invoice export are one document under one number (V549)
      cross join lateral (values ('transaction', s.txn), ('invoice', s.inv), ('invoice', s.txn),
                                 ('transaction', case when s.txn is null then s.inv end)) v(of_kind, number)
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
        and ((a.kind = 'invoice' and a.inv in (s.inv, s.txn))
          or (a.kind <> 'invoice' and a.txn in (s.txn, case when s.txn is null then s.inv end)))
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

create or replace function work.import_route(p_rows jsonb)
 returns jsonb
language plpgsql
 stable security definer
 set search_path = ''
as $$
declare
  me uuid := authz.require('finance', 'own');
begin
  if p_rows is null or pg_catalog.jsonb_typeof(p_rows) <> 'array' then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'rows';
  end if;
  return (
    with f as materialized (
      select (e ->> 'row_no')::int as row_no,
             case when pg_catalog.jsonb_typeof(e -> 'client_ids') = 'array' then e -> 'client_ids'
                  else pg_catalog.jsonb_build_array(e -> 'client_id') end as clients,
             nullif(pg_catalog.btrim(e ->> 'transaction_ref'), '') as txn, nullif(pg_catalog.btrim(e ->> 'invoice_ref'), '') as inv,
             coalesce((e ->> 'only_stored')::boolean, false) as only_stored,
             norm.key('email', nullif(pg_catalog.btrim(e ->> 'email'), '')) as email,
             norm.name_key(nullif(pg_catalog.btrim(e ->> 'customer'), ''), partner.stop_words()) as customer
      from pg_catalog.jsonb_array_elements(p_rows) e
    ), given as materialized (
      select f.row_no, c.raw, case when w.said ~ '^[0-9٠-٩۰-۹]+([.]0*)?$'
                                   then norm.key('payments_client_id', pg_catalog.regexp_replace(w.said, '[.]0*$', '')) end as client
      from f cross join lateral pg_catalog.jsonb_array_elements_text(f.clients) c(raw)
      cross join lateral (select pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.normalize(c.raw, 'NFKC'),
                            '[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]', '', 'g')) as said) w
      where w.said <> ''
    ), named as materialized (
      select g.row_no, pg_catalog.count(distinct coalesce(g.client, g.raw)) as given,
             case when pg_catalog.count(distinct d.partner_id) = 1 and pg_catalog.bool_and(d.partner_id is not null)
                  then pg_catalog.min(d.partner_id::text)::uuid end as partner_id
      from given g
      left join partner.identifier d on d.kind = 'payments_client_id' and d.value_key = g.client and d.deleted_at is null
      group by g.row_no
    ), held_by as materialized (
      select f.row_no, r.id, r.partner_id from f
      join work.import_record r on r.transaction_ref = f.txn
      where r.deleted_at is null and r.kind <> 'promo'
      union
      select f.row_no, r.id, r.partner_id from f
      join work.import_record r on r.invoice_ref = f.inv
      where r.deleted_at is null and r.kind <> 'promo'
      union
      -- a transaction and its own row of the invoice export share the number (V549)
      select f.row_no, r.id, r.partner_id from f
      join work.import_record r on r.invoice_ref = f.txn and r.transaction_ref is null
      where r.deleted_at is null and r.kind <> 'promo'
      union
      select f.row_no, r.id, r.partner_id from f
      join work.import_record r on r.transaction_ref = f.inv
      where r.deleted_at is null and r.kind <> 'promo'
    ), known as materialized (
      -- V598: what else a file says of the customer. An alias a person recorded names the organisation, and so does its
      -- name together with an e-mail recorded for it. A name alone, or an e-mail alone, only suggests it (V421): one e-mail
      -- can serve several customers, so a person says yes before it is imported.
      select d.kind || ':' || d.value_key as key, d.partner_id, d.kind = 'name' and d.subkind = 'alias' as sure, d.kind = 'email' as mail
      from partner.identifier d
      where d.deleted_at is null and d.kind in ('email', 'name')
      union
      select 'name:' || n.key, p.id, false, false from partner.partner p
      cross join lateral (select norm.name_key(x, partner.stop_words()) as key
                          from (values (p.trade_name_en), (p.trade_name_ar), (p.official_name_en), (p.official_name_ar)) v(x)) n
      where p.deleted_at is null and p.archived_at is null and n.key is not null
      union
      select 'email:' || norm.key('email', c.email), c.partner_id, false, false from partner.contact c
      where c.deleted_at is null and nullif(pg_catalog.btrim(c.email), '') is not null
        -- an address of our own people names nobody (V32)
        and not exists (select 1 from partner.identifier_block b
                        where b.deleted_at is null and b.kind = 'email'
                          and case when b.match = 'exact' then norm.key('email', c.email) = b.value_key
                                   else pg_catalog.strpos(norm.key('email', c.email), b.value_key) > 0 end)
    ), hinted as materialized (
      select f.row_no, k.partner_id,
             pg_catalog.bool_or(k.sure) or (pg_catalog.bool_or(k.mail) and pg_catalog.bool_or(k.key like 'name:%')) as sure
      from f join known k on k.key in ('email:' || f.email, 'name:' || f.customer)
      where not f.only_stored
        and not exists (select 1 from partner.individual_name n where n.deleted_at is null and n.name_key = f.customer)
      group by f.row_no, k.partner_id
    ), hint as materialized (
      select h.row_no, pg_catalog.count(*) as n, pg_catalog.count(*) filter (where h.sure) = 1 as sure,
             (pg_catalog.min(h.partner_id::text) filter (where h.sure))::uuid as partner_id,
             pg_catalog.array_agg(h.partner_id order by h.partner_id) as options
      from hinted h group by h.row_no
    ), stored as materialized (
      select h.row_no, pg_catalog.count(distinct h.partner_id) as n, pg_catalog.min(h.partner_id::text)::uuid as partner_id
      from held_by h
      where not exists (select 1 from finance.import_unit_live u where u.id = h.id and u.excluded_by is not null)
      group by h.row_no
    ), who as (
      select f.row_no, n.row_no is not null as client, n.given > 1 and n.partner_id is null as clients,
             case when n.given > 1 and n.partner_id is null then null
                  when f.only_stored and s.n = 1 then s.partner_id
                  when n.partner_id is not null then n.partner_id
                  when n.row_no is null and s.n = 1 then s.partner_id
                  when n.row_no is null and s.n is null and h.sure then h.partner_id end as partner_id,
             case when n.row_no is null and s.n is null and not h.sure and h.n <= 5 then h.options else '{}' end as options,
             n.row_no is null and s.n is null and not h.sure and h.n > 1 as names,
             coalesce(s.n, 0) as n
      from f left join named n on n.row_no = f.row_no left join stored s on s.row_no = f.row_no
      left join hint h on h.row_no = f.row_no
    )
    select pg_catalog.jsonb_build_object(
      'rows', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('row_no', w.row_no, 'partner_id', p.id, 'options', pg_catalog.to_jsonb(y.ids),
                'why', case when p.id is not null then null when w.partner_id is not null then 'archived'
                            when w.clients then 'clients' when w.client then 'client_unknown'
                            when w.n > 1 then 'several'
                            when pg_catalog.cardinality(y.ids) = 1 then 'maybe' when w.names then 'names' else 'nobody' end)
              order by w.row_no), '[]'::jsonb),
      'organisations', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', o.id,
                'name_en', coalesce(o.trade_name_en, o.trade_name_ar, o.number), 'name_ar', coalesce(o.trade_name_ar, o.trade_name_en, o.number))
              order by coalesce(o.trade_name_en, o.trade_name_ar, o.number), o.id)
              from partner.partner o where o.id in (select x.partner_id from who x union select pg_catalog.unnest(x.options) from who x) and o.deleted_at is null and o.archived_at is null), '[]'::jsonb))
    from who w left join partner.partner p on p.id = w.partner_id and p.deleted_at is null and p.archived_at is null
    cross join lateral (select coalesce(pg_catalog.array_agg(o.id order by o.id), '{}') as ids from partner.partner o
                        where o.id = any (w.options) and o.deleted_at is null and o.archived_at is null) y);
end $$;

-- a transaction that names a billing invoice already stored is the usual case, not a problem to hold (V549)
create or replace function work.import_apply_core(p_batch uuid, p_rows jsonb, p_held jsonb default '[]'::jsonb, p_decisions jsonb default '{}'::jsonb)
 returns jsonb
language plpgsql
 security definer
 set search_path = ''
as $$
declare
  me uuid := authz.require('finance', 'own');
  batch work.import_batch;
  r jsonb;
  held_row jsonb;
  row_no int;
  row_kind text;
  txn text;
  inv text;
  old work.import_record;
  group_row work.import_record;
  group_count int;
  changed boolean;
  outcome text;
  counts_new int := 0;
  counts_updated int := 0;
  counts_unchanged int := 0;
  counts_excluded int := 0;
  counts_needs int := 0;
  apply_problems jsonb := '[]'::jsonb;
  merged_amount numeric(19, 2);
  merged_wallet numeric(19, 2);
  merged_cost numeric(19, 2);
  merged_tax text;
  merged_date date;
  merged_status text;
  merged_fully boolean;
  merged_at timestamptz;
  stamp timestamptz;
  older boolean;
  sibling work.import_record;
  merged_prov boolean;
  merged_txn text;
  merged_inv text;
  merged_promo text;
  merged_product text;
  merged_gate text;
  merged_url text;
  merged_ref text;
  merged_kind text;
  merged_revenue numeric(19, 2);
  merged_profit numeric(19, 2);
  any_changed boolean;
  req uuid;
begin
  if p_batch is null or p_rows is null or pg_catalog.jsonb_typeof(p_rows) <> 'array' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  select * into batch from work.import_batch where id = p_batch and deleted_at is null;
  if batch.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if batch.status <> 'draft' then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'batch_confirmed';
  end if;
  if batch.signature = 'promo_code_invoice_export' and batch.source_promo is null then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'source_promo_required';
  end if;

  req := audit.begin('ui', 'import.confirmed', pg_catalog.jsonb_build_object('batch', p_batch));
  for r in select value from pg_catalog.jsonb_array_elements(p_rows) loop
    row_no := nullif((r ->> 'row_no'), '')::int;
    row_kind := r ->> 'kind';
    txn := nullif(pg_catalog.btrim(coalesce(r ->> 'transaction_ref', '')), '');
    inv := nullif(pg_catalog.btrim(coalesce(r ->> 'invoice_ref', '')), '');
    stamp := nullif(r ->> 'status_at', '')::timestamptz;

    -- The normaliser holds key-less rows; one arriving here is a caller bug, not a row.
    if ((row_kind = 'invoice' or row_kind = 'promo') and inv is null)
      or ((row_kind = 'transaction' or row_kind = 'expense') and txn is null) then
      raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'missing_key';
    end if;

    -- A duplicate inside the file is skipped unless the person chose to keep it.
    if coalesce((r ->> 'duplicate')::boolean, false)
      and coalesce(p_decisions ->> coalesce(row_no::text, ''), 'skip') <> 'keep' then
      counts_unchanged := counts_unchanged + 1;
      continue;
    end if;

    if row_kind = 'invoice' then
      -- Its own invoice-only row first.
      select * into old from work.import_record
        where partner_id = batch.partner_id and deleted_at is null and work.import_record.kind <> 'promo'
          and transaction_ref is null and invoice_ref = inv;
      if old.id is not null then
        older := work.status_older(stamp, old.status_at);
        if older then
          -- an older file fills what is empty and overwrites nothing (D21, V541)
          merged_amount := coalesce(old.amount_sar, (r ->> 'amount')::numeric);
          merged_wallet := old.wallet_topup_sar;
          merged_tax := coalesce(old.tax_no, nullif(r ->> 'tax_no', ''));
          merged_date := coalesce(old.record_date, (r ->> 'record_date')::date);
          merged_status := old.status_text;
          merged_fully := old.fully_paid;
          merged_prov := old.provisional;
          merged_at := old.status_at;
        else
          merged_amount := coalesce((r ->> 'amount')::numeric, old.amount_sar);
          merged_wallet := coalesce((r ->> 'wallet_topup')::numeric, old.wallet_topup_sar);
          merged_tax := coalesce(nullif(r ->> 'tax_no', ''), old.tax_no);
          merged_date := coalesce((r ->> 'record_date')::date, old.record_date);
          merged_status := coalesce(nullif(r ->> 'status_text', ''), old.status_text);
          merged_fully := coalesce((r ->> 'fully_paid')::boolean, old.fully_paid);
          merged_prov := coalesce((r ->> 'provisional')::boolean, old.provisional);
          merged_at := coalesce(stamp, old.status_at);
        end if;
        merged_revenue := case when merged_amount is null then null else merged_amount - merged_wallet end;
        merged_profit := case when merged_revenue is null or old.cost_sar is null then null
          else merged_revenue - old.cost_sar end;
        changed := old.amount_sar is distinct from merged_amount or old.wallet_topup_sar is distinct from merged_wallet
          or old.tax_no is distinct from merged_tax or old.record_date is distinct from merged_date
          or old.status_text is distinct from merged_status or old.fully_paid is distinct from merged_fully
          or old.provisional is distinct from merged_prov;
        update work.import_record set amount_sar = merged_amount, wallet_topup_sar = merged_wallet,
          tax_no = merged_tax, record_date = merged_date, status_text = merged_status, fully_paid = merged_fully,
          status_at = merged_at, provisional = merged_prov, revenue_sar = merged_revenue, profit_sar = merged_profit,
          missing_transaction = true, missing_invoice = false, cost_pending = old.cost_sar is null,
          needs_linking = true, updated_at = now(), updated_by = me, version = version + 1 where id = old.id;
        -- a transaction given this number later carries it too: the status goes on to it below, for that row counts
        if not exists (select 1 from work.import_record where partner_id = batch.partner_id and deleted_at is null
                       and transaction_ref is not null and invoice_ref = inv) then
          if not changed then counts_unchanged := counts_unchanged + 1;
          else counts_needs := counts_needs + 1; end if;
          continue;
        end if;
      end if;
      -- Then the transaction rows already carrying this invoice number (the group case):
      -- fill tax number and status, never overwrite their amounts.
      select pg_catalog.count(*) into group_count from work.import_record
        where partner_id = batch.partner_id and deleted_at is null and transaction_ref is not null and invoice_ref = inv;
      if group_count > 0 then
        any_changed := false;
        for group_row in select * from work.import_record
          where partner_id = batch.partner_id and deleted_at is null and transaction_ref is not null and invoice_ref = inv loop
          merged_tax := coalesce(nullif(r ->> 'tax_no', ''), group_row.tax_no);
          merged_date := coalesce(group_row.record_date, (r ->> 'record_date')::date);
          older := work.status_older(stamp, group_row.status_at);
          if older then
            merged_tax := coalesce(group_row.tax_no, merged_tax);
            merged_status := group_row.status_text;
            merged_fully := group_row.fully_paid;
            merged_prov := group_row.provisional;
            merged_at := group_row.status_at;
          else
            merged_status := coalesce(nullif(r ->> 'status_text', ''), group_row.status_text);
            merged_fully := coalesce((r ->> 'fully_paid')::boolean, group_row.fully_paid);
            merged_prov := coalesce((r ->> 'provisional')::boolean, group_row.provisional);
            merged_at := coalesce(stamp, group_row.status_at);
          end if;
          merged_amount := coalesce(group_row.amount_sar, (r ->> 'amount')::numeric);
          merged_wallet := case when group_count = 1 and group_row.wallet_topup_sar = 0
            then coalesce((r ->> 'wallet_topup')::numeric, 0) else group_row.wallet_topup_sar end;
          if group_row.amount_sar is not null and (r ->> 'amount')::numeric is not null
            and group_row.amount_sar <> (r ->> 'amount')::numeric then
            apply_problems := apply_problems || pg_catalog.jsonb_build_object('row_no', row_no,
              'reason', 'Invoice total differs from the stored transaction amount: transaction amount kept, held for a person');
          end if;
          changed := group_row.tax_no is distinct from merged_tax or group_row.record_date is distinct from merged_date
            or group_row.status_text is distinct from merged_status or group_row.fully_paid is distinct from merged_fully
            or group_row.provisional is distinct from merged_prov or group_row.amount_sar is distinct from merged_amount
            or group_row.wallet_topup_sar is distinct from merged_wallet;
          if changed then any_changed := true; end if;
          merged_revenue := case when merged_amount is null then null else merged_amount - merged_wallet end;
          merged_profit := case when merged_revenue is null or group_row.cost_sar is null then null
            else merged_revenue - group_row.cost_sar end;
          update work.import_record set tax_no = merged_tax, record_date = merged_date, status_text = merged_status,
            fully_paid = merged_fully, status_at = merged_at, provisional = merged_prov, amount_sar = merged_amount,
            wallet_topup_sar = merged_wallet, revenue_sar = merged_revenue, profit_sar = merged_profit,
            missing_transaction = false, missing_invoice = false, cost_pending = group_row.cost_sar is null,
            needs_linking = false, updated_at = now(), updated_by = me, version = version + 1 where id = group_row.id;
        end loop;
        if any_changed then counts_updated := counts_updated + 1; else counts_unchanged := counts_unchanged + 1; end if;
        continue;
      end if;
      -- An invoice that does not count is written only over one already stored (V541); alone it stays held.
      if coalesce((r ->> 'only_stored')::boolean, false) then
        counts_excluded := counts_excluded + 1;
        apply_problems := apply_problems || pg_catalog.jsonb_build_object('row_no', row_no, 'reason', r ->> 'reason');
        continue;
      end if;
      -- Else a brand-new invoice-only row, flagged until its transaction arrives.
      merged_amount := (r ->> 'amount')::numeric;
      merged_wallet := coalesce((r ->> 'wallet_topup')::numeric, 0);
      merged_revenue := case when merged_amount is null then null else merged_amount - merged_wallet end;
      insert into work.import_record (partner_id, batch_id, kind, invoice_ref, tax_no, record_date, amount_sar,
        wallet_topup_sar, status_text, fully_paid, status_at, audit_required, provisional, direct_url, direct_ref,
        revenue_sar, profit_sar, missing_transaction, missing_invoice, cost_pending, needs_linking, created_by)
        values (batch.partner_id, batch.id, 'invoice', inv, nullif(r ->> 'tax_no', ''),
          (r ->> 'record_date')::date, merged_amount, merged_wallet, nullif(r ->> 'status_text', ''),
          coalesce((r ->> 'fully_paid')::boolean, false), stamp, coalesce((r ->> 'audit_required')::boolean, false),
          coalesce((r ->> 'provisional')::boolean, false), nullif(r ->> 'direct_url', ''),
          nullif(r ->> 'direct_ref', ''), merged_revenue, null, true, false, true, true, me);
      counts_needs := counts_needs + 1;
      continue;
    end if;

    if row_kind = 'transaction' then
      select * into old from work.import_record
        where partner_id = batch.partner_id and deleted_at is null and transaction_ref = txn;
      if old.id is null and inv is not null then
        -- Progressive fill: an invoice-only row waiting for this transaction.
        select * into old from work.import_record
          where partner_id = batch.partner_id and deleted_at is null and work.import_record.kind <> 'promo'
            and transaction_ref is null and invoice_ref = inv;
        if old.id is not null then
          merged_amount := coalesce((r ->> 'amount')::numeric, old.amount_sar);
          merged_wallet := old.wallet_topup_sar;
          merged_date := coalesce((r ->> 'record_date')::date, old.record_date);
          merged_product := coalesce(nullif(r ->> 'product', ''), old.product);
          merged_gate := coalesce(nullif(r ->> 'expense_gate', ''), old.expense_gate);
          merged_revenue := case when merged_amount is null then null else merged_amount - merged_wallet end;
          merged_profit := case when merged_revenue is null or old.cost_sar is null then null
            else merged_revenue - old.cost_sar end;
          update work.import_record set kind = 'transaction', transaction_ref = txn, amount_sar = merged_amount,
            record_date = merged_date, product = merged_product, expense_gate = merged_gate,
            direct_url = coalesce(nullif(r ->> 'direct_url', ''), old.direct_url),
            direct_ref = coalesce(nullif(r ->> 'direct_ref', ''), old.direct_ref),
            revenue_sar = merged_revenue, profit_sar = merged_profit, missing_transaction = false,
            missing_invoice = false, cost_pending = old.cost_sar is null, needs_linking = false,
            updated_at = now(), updated_by = me, version = version + 1 where id = old.id;
          counts_updated := counts_updated + 1;
          continue;
        end if;
      end if;
      if old.id is not null then
        merged_amount := coalesce((r ->> 'amount')::numeric, old.amount_sar);
        merged_inv := coalesce(inv, old.invoice_ref);
        merged_date := coalesce((r ->> 'record_date')::date, old.record_date);
        merged_product := coalesce(nullif(r ->> 'product', ''), old.product);
        merged_gate := coalesce(nullif(r ->> 'expense_gate', ''), old.expense_gate);
        merged_revenue := case when merged_amount is null then null else merged_amount - old.wallet_topup_sar end;
        merged_profit := case when merged_revenue is null or old.cost_sar is null then null
          else merged_revenue - old.cost_sar end;
        changed := old.amount_sar is distinct from merged_amount or old.invoice_ref is distinct from merged_inv
          or old.record_date is distinct from merged_date or old.product is distinct from merged_product
          or old.expense_gate is distinct from merged_gate;
        -- Given another invoice number, a transaction takes that invoice's status, from the invoice's own row or from the
        -- transactions that carry it, and never keeps the old invoice's: a cancelled invoice and the one that replaces it
        -- end the same in any order of the files. When the new invoice is not stored yet, a paid transaction stays paid
        -- until a file says otherwise, whatever its time, and a status that does not count is dropped.
        sibling := null;
        if merged_inv is distinct from old.invoice_ref then
          select * into sibling from work.import_record
            where partner_id = batch.partner_id and deleted_at is null and work.import_record.kind <> 'promo'
              and invoice_ref = merged_inv and id <> old.id and status_text is not null
            order by status_at desc nulls last, created_at, id limit 1;
          if sibling.id is not null then
            old.status_text := sibling.status_text;
            old.fully_paid := sibling.fully_paid;
            old.audit_required := sibling.audit_required;
            old.provisional := sibling.provisional;
            old.status_at := sibling.status_at;
            old.tax_no := coalesce(sibling.tax_no, old.tax_no);
          else
            old.status_text := case when old.fully_paid then old.status_text end;
            old.status_at := null;
          end if;
        end if;
        update work.import_record set kind = 'transaction', amount_sar = merged_amount, invoice_ref = merged_inv,
          tax_no = old.tax_no, status_text = old.status_text, fully_paid = old.fully_paid, status_at = old.status_at,
          audit_required = old.audit_required, provisional = old.provisional,
          record_date = merged_date, product = merged_product, expense_gate = merged_gate,
          revenue_sar = merged_revenue, profit_sar = merged_profit, missing_transaction = false,
          missing_invoice = merged_inv is null, cost_pending = old.cost_sar is null,
          needs_linking = merged_inv is null, updated_at = now(), updated_by = me, version = version + 1 where id = old.id;
        if not changed then counts_unchanged := counts_unchanged + 1;
        elsif merged_inv is null then counts_needs := counts_needs + 1;
        else counts_updated := counts_updated + 1; end if;
        continue;
      end if;
      merged_amount := (r ->> 'amount')::numeric;
      merged_revenue := merged_amount; -- wallet part is 0 on a list row
      -- One invoice over several transactions: a transaction that arrives after it takes the status the invoice gave
      -- the others, so the order of the two files does not matter (D21, V541).
      sibling := null;
      if inv is not null then
        select * into sibling from work.import_record
          where partner_id = batch.partner_id and deleted_at is null and transaction_ref is not null and invoice_ref = inv
            and status_text is not null
          order by status_at desc nulls last, created_at, id limit 1;
      end if;
      insert into work.import_record (partner_id, batch_id, kind, transaction_ref, invoice_ref, record_date,
        tax_no, status_text, fully_paid, status_at, audit_required, provisional,
        amount_sar, wallet_topup_sar, product, expense_gate, direct_url, direct_ref, revenue_sar, profit_sar,
        missing_transaction, missing_invoice, cost_pending, needs_linking, created_by)
        values (batch.partner_id, batch.id, 'transaction', txn, inv, (r ->> 'record_date')::date,
          sibling.tax_no, sibling.status_text, coalesce(sibling.fully_paid, false), sibling.status_at,
          coalesce(sibling.audit_required, false), coalesce(sibling.provisional, false),
          merged_amount, 0, nullif(r ->> 'product', ''), nullif(r ->> 'expense_gate', ''),
          nullif(r ->> 'direct_url', ''), nullif(r ->> 'direct_ref', ''), merged_revenue, null,
          false, inv is null, true, inv is null, me);
      if inv is null then counts_needs := counts_needs + 1; else counts_new := counts_new + 1; end if;
      continue;
    end if;

    if row_kind = 'expense' then
      select * into old from work.import_record
        where partner_id = batch.partner_id and deleted_at is null and transaction_ref = txn;
      if old.id is not null then
        merged_cost := (r ->> 'cost')::numeric;
        changed := old.cost_sar is distinct from merged_cost;
        merged_revenue := old.revenue_sar;
        merged_profit := case when merged_revenue is null or merged_cost is null then null
          else merged_revenue - merged_cost end;
        update work.import_record set cost_sar = merged_cost, profit_sar = merged_profit,
          cost_pending = merged_cost is null, updated_at = now(), updated_by = me, version = version + 1 where id = old.id;
        if not changed then counts_unchanged := counts_unchanged + 1;
        elsif old.invoice_ref is null then counts_needs := counts_needs + 1;
        else counts_updated := counts_updated + 1; end if;
        continue;
      end if;
      insert into work.import_record (partner_id, batch_id, kind, transaction_ref, record_date, cost_sar,
        direct_ref, missing_transaction, missing_invoice, cost_pending, needs_linking, created_by)
        values (batch.partner_id, batch.id, 'expense', txn, (r ->> 'record_date')::date, (r ->> 'cost')::numeric,
          txn, false, true, false, true, me);
      counts_needs := counts_needs + 1;
      continue;
    end if;

    if row_kind = 'promo' then
      -- Invoice-only row first, else one single transaction row. Several transaction
      -- rows sharing the invoice number own no single code link: a holding, plus a clash.
      select * into old from work.import_record
        where partner_id = batch.partner_id and deleted_at is null and work.import_record.kind <> 'promo'
          and transaction_ref is null and invoice_ref = inv;
      if old.id is null then
        select pg_catalog.count(*) into group_count from work.import_record
          where partner_id = batch.partner_id and deleted_at is null and transaction_ref is not null and invoice_ref = inv;
        if group_count = 1 then
          select * into old from work.import_record
            where partner_id = batch.partner_id and deleted_at is null and transaction_ref is not null and invoice_ref = inv;
        elsif group_count > 1 then
          apply_problems := apply_problems || pg_catalog.jsonb_build_object('row_no', row_no,
            'reason', 'Invoice number covers several transactions, so no single row owns this code link: held for a person');
        end if;
      end if;
      if old.id is not null then
        if old.source_promo is not null and old.source_promo <> batch.source_promo then
          apply_problems := apply_problems || pg_catalog.jsonb_build_object('row_no', row_no,
            'reason', 'Already linked to another discount code, kept as it was');
          counts_unchanged := counts_unchanged + 1;
          continue;
        end if;
        changed := old.source_promo is distinct from batch.source_promo
          or old.attribution_promo is distinct from true;
        update work.import_record set source_promo = batch.source_promo, attribution_promo = true,
          promo_before_sar = coalesce(old.promo_before_sar, (r ->> 'promo_before')::numeric),
          promo_discount_sar = coalesce(old.promo_discount_sar, (r ->> 'promo_discount')::numeric),
          promo_after_sar = coalesce(old.promo_after_sar, (r ->> 'promo_after')::numeric),
          updated_at = now(), updated_by = me, version = version + 1 where id = old.id;
        if changed then counts_updated := counts_updated + 1; else counts_unchanged := counts_unchanged + 1; end if;
        continue;
      end if;
      insert into work.import_record (partner_id, batch_id, kind, invoice_ref, source_promo, attribution_promo,
        promo_before_sar, promo_discount_sar, promo_after_sar, product, status_text, fully_paid, audit_required,
        direct_url, direct_ref, missing_transaction, missing_invoice, cost_pending, needs_linking, created_by)
        values (batch.partner_id, batch.id, 'promo', inv, batch.source_promo, true,
          (r ->> 'promo_before')::numeric, (r ->> 'promo_discount')::numeric, (r ->> 'promo_after')::numeric,
          nullif(r ->> 'product', ''), nullif(r ->> 'status_text', ''),
          coalesce((r ->> 'fully_paid')::boolean, false), coalesce((r ->> 'audit_required')::boolean, false),
          nullif(r ->> 'direct_url', ''), nullif(r ->> 'direct_ref', ''), true, false, true, true, me);
      counts_needs := counts_needs + 1;
      continue;
    end if;

    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'kind';
  end loop;

  for held_row in select value from pg_catalog.jsonb_array_elements(coalesce(p_held, '[]'::jsonb)) loop
    counts_excluded := counts_excluded + 1;
    apply_problems := apply_problems || pg_catalog.jsonb_build_object('row_no', (held_row ->> 'row_no')::int,
      'reason', held_row ->> 'reason');
  end loop;

  update work.import_batch set status = 'confirmed',
    counts = pg_catalog.jsonb_build_object('new', counts_new, 'updated', counts_updated,
      'unchanged', counts_unchanged, 'excluded', counts_excluded, 'needs_linking', counts_needs),
    problems = apply_problems, updated_at = now(), updated_by = me, version = version + 1 where id = batch.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('batch_id', batch.id,
    'counts', pg_catalog.jsonb_build_object('new', counts_new, 'updated', counts_updated,
      'unchanged', counts_unchanged, 'excluded', counts_excluded, 'needs_linking', counts_needs),
    'problems', apply_problems);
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
  out_rows jsonb;
  passed jsonb[] := '{}';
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
    passed := pg_catalog.array_append(passed, r);
  end loop;
  out_rows := pg_catalog.to_jsonb(passed);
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
  -- a transaction whose own row says cancelled counts nothing even when that row was never stored: it is stored now, with
  -- its status and no amount, whichever of the two files came first (V543, V549)
  insert into work.import_record (partner_id, batch_id, kind, invoice_ref, status_text, status_at, direct_ref,
    missing_transaction, cost_pending, needs_linking, created_by)
  select distinct on (t.transaction_ref) batch.partner_id, batch.id, 'invoice', t.transaction_ref, f ->> 'status',
         (f ->> 'status_at')::timestamptz, t.transaction_ref, false, true, false, me
  from work.import_batch b
  cross join lateral pg_catalog.jsonb_array_elements(b.refused) f
  join work.import_record t on t.partner_id = batch.partner_id and t.deleted_at is null and t.kind = 'transaction'
    and pg_catalog.upper(t.transaction_ref) = f ->> 'number'
  where b.partner_id = batch.partner_id and b.deleted_at is null and b.status = 'confirmed' and b.refused is not null
    and coalesce(norm.fold(f ->> 'status'), '') in ('cancelled', 'canceled', 'void', 'voided')
    and not exists (select 1 from work.import_record r where r.partner_id = batch.partner_id and r.deleted_at is null
                    and r.kind <> 'promo' and r.transaction_ref is null and r.invoice_ref = t.transaction_ref)
  order by t.transaction_ref, (f ->> 'status_at')::timestamptz desc;
  -- the file's own mark of a billing invoice goes with the row; an older file does not change it (D21)
  update work.import_record x set billing = f.billing, updated_at = now(), updated_by = me, version = x.version + 1
  from (select distinct on (e ->> 'invoice_ref') pg_catalog.btrim(e ->> 'invoice_ref') as inv, (e ->> 'billing')::boolean as billing,
               nullif(e ->> 'status_at', '')::timestamptz as stamp
        from pg_catalog.jsonb_array_elements(out_rows) e
        where e ->> 'kind' = 'invoice' and e ->> 'billing' is not null
        order by e ->> 'invoice_ref', nullif(e ->> 'status_at', '')::timestamptz desc nulls last) f
  where x.partner_id = batch.partner_id and x.deleted_at is null and x.kind = 'invoice' and x.transaction_ref is null
    and x.invoice_ref = f.inv and x.billing is distinct from f.billing and not work.status_older(f.stamp, x.status_at);
  perform work.import_details(p_batch, batch.partner_id, out_rows, kept);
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
