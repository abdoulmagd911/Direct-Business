-- V810: a sale typed here under the number of a billing invoice counts beside the imported sales that invoice bills, and
-- Checks said "Agrees". It is named now: for certain when the transaction list links them, as one to look at when only the
-- file's own mark says so. The riyals too much take the sales of one invoice as one copy. No figure changes.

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
        UNION ALL
        -- a sale recorded here as a transaction under the number of the invoice that bills imported ones
         SELECT r.txn,
            x.source,
            x.id,
            x.partner_id,
            x.day,
            x.revenue,
            o.source,
            o.id,
            o.partner_id
           FROM unit r
             JOIN unit i ON r.source = 'recorded' AND i.source = 'import' AND i.inv = r.txn AND i.txn <> r.txn
             CROSS JOIN LATERAL ( VALUES (r.source, r.id, r.partner_id, r.day, r.revenue),
                                         (i.source, i.id, i.partner_id, i.day, i.revenue)) x(source, id, partner_id, day, revenue)
             JOIN LATERAL ( VALUES (r.source, r.id, r.partner_id), (i.source, i.id, i.partner_id)) o(source, id, partner_id) ON o.source <> x.source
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
    from (select w.number, (pg_catalog.array_agg(w.source order by w.source))[1] as source,
                 (pg_catalog.array_agg(w.partner_id order by w.day, w.copy))[1] as partner_id,
                 pg_catalog.sum(w.revenue) as total,
                 pg_catalog.sum(w.revenue) - (pg_catalog.array_agg(w.revenue order by w.day, w.copy))[1] as extra
          from (select u.number, u.copy, min(u.source) as source, (pg_catalog.array_agg(u.partner_id order by u.day, u.id))[1] as partner_id,
                       min(u.day) as day, pg_catalog.sum(u.revenue) as revenue, pg_catalog.bool_or(u.day between p_from and p_to) as here
                -- the sales one invoice bills are one copy of its number
                from (select distinct t.number, t.source, t.id, t.partner_id, t.day, t.revenue,
                             case when c.transaction_ref is not null and pg_catalog.upper(c.transaction_ref) <> t.number
                                  then coalesce(t.partner_id::text, '') else t.id::text end as copy
                      from finance.counts_twice t join finance.counted_unit c on c.source = t.source and c.id = t.id) u
                group by u.number, u.copy) w
          group by w.number having pg_catalog.bool_or(w.here)) d), '[]'::jsonb);
  -- 6. before the transaction list says which is which: an invoice that repeats, line by line, others of the organisation
  -- that add up to exactly its amount (or one of the same amount with no lines, when only one has its tax number) may be
  -- their billing invoice. It is said, for a person to look at, and nothing stops counting by it.
  gaps := gaps || coalesce((
    with billed as materialized (
      select m.bill, m.sale from finance.billing_sales() m
    ), u as materialized (
      select i.id, i.partner_id, i.invoice_ref as number, i.record_date as day, i.amount_sar as amount, i.revenue_sar as revenue,
             nullif(pg_catalog.btrim(i.tax_no), '') is not null as taxed,
             nullif(pg_catalog.btrim(r.branch), '') is not null as branched,
             (select pg_catalog.array_agg(distinct coalesce(norm.fold(n.name), '') || '|' || n.amount_sar::text)
              from work.import_line n where n.partner_id = i.partner_id and n.number = i.invoice_ref and n.kind = 'item' and n.deleted_at is null) as lines
      from finance.import_unit i
      join work.import_record r on r.id = i.id
      where i.fully_paid and i.excluded_by is null and not i.promo_pool and i.transaction_ref is null and i.amount_sar > 0
        and i.record_date between p_from - 92 and p_to + 92
    ), pair as (
      select b.id, b.number, b.partner_id, b.amount, b.revenue, s.amount as part, s.revenue as part_revenue,
             b.day between p_from and p_to or s.day between p_from and p_to as here
      from u b
      join u s on s.partner_id is not distinct from b.partner_id and s.id <> b.id and s.amount <= b.amount
        and s.day between b.day - 92 and b.day + 31
        -- a row with a sale branch is a sale, and a sale a marked billing invoice bills is billed already
        and not b.branched and not exists (select 1 from billed where billed.sale = s.id)
      where case when b.lines is not null and s.lines is not null
                 then s.lines <@ b.lines
                      and (s.amount < b.amount or (not b.taxed, s.day, s.number) < (not s.taxed, b.day, b.number))
                 else s.amount = b.amount and b.taxed and not s.taxed end
    ), found as (
      select p.number, p.partner_id, min(p.revenue) as revenue, pg_catalog.bool_or(p.here) as here,
             case when pg_catalog.sum(p.part) = min(p.amount) then pg_catalog.sum(p.part_revenue)
                  else pg_catalog.max(p.part_revenue) filter (where p.part = p.amount) end as extra
      from pair p group by p.id, p.number, p.partner_id
      union all
      -- a sale recorded here under the number of a billing invoice the file marks, whose sales are found and count
      select c.number, c.partner_id, pg_catalog.sum(i.revenue_sar), pg_catalog.bool_or(i.record_date between p_from and p_to) or c.day between p_from and p_to, c.revenue
      from finance.counted_unit c
      join work.import_record r on r.deleted_at is null and r.billing and r.transaction_ref is null
        and pg_catalog.upper(r.invoice_ref) = pg_catalog.upper(c.number)
      join billed on billed.bill = r.id
      join finance.import_unit i on i.id = billed.sale and i.excluded_by is null and not i.promo_pool
      where c.source = 'recorded'
      group by c.id, c.number, c.partner_id, c.day, c.revenue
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
