-- Landing 93, the recheck of a real month (V549). Checks said "To check" and "sales are not found" for equal fees that come
-- back every month, one sale could answer for two billing invoices, and an expense keyed to a billing invoice was in no
-- figure and in no list. No figure changes: views and functions only.

-- ================================================================ which sales a marked billing invoice bills
-- Each sale answers for one billing invoice only. The billing invoices take, oldest first and from the days each can bill:
-- a sale of its amount that it repeats line by line; else sales whose lines are its own, each line used once, that add up
-- to exactly its amount; else a sale of the same amount. The sale last made before it comes first, and one made after it
-- only when every billing invoice had its turn, so a missing sale is named by the billing invoice of its own month.
create function finance.billing_sales()
 returns table (bill uuid, sale uuid)
language plpgsql
 stable
 set search_path = ''
 set jit = off
as $$
declare
  c record;
  k int;
  p int;
  total numeric;
  used uuid[] := '{}';
  done uuid[] := '{}';
  took uuid[];
  l text;
  lines text[];
  trial text[];
  sales uuid[];
  parts numeric[];
  sale_lines text[];
begin
  for c in
    with b as materialized (
      select r.id, r.partner_id, r.invoice_ref as number, r.record_date as day, r.amount_sar as amount,
             (select pg_catalog.array_agg(coalesce(norm.fold(n.name), '') || '|' || n.amount_sar::text order by n.name, n.amount_sar)
              from work.import_line n where n.partner_id = r.partner_id and n.number = r.invoice_ref and n.kind = 'item' and n.deleted_at is null) as lines
      from work.import_record r
      where r.deleted_at is null and r.kind = 'invoice' and r.transaction_ref is null and r.billing and r.fully_paid
        and r.amount_sar > 0 and r.record_date is not null
        and not exists (select 1 from finance.import_exclusion e where e.record_id = r.id)
        and not exists (select 1 from work.import_record t where t.deleted_at is null and t.partner_id = r.partner_id
                        and t.transaction_ref is not null and t.invoice_ref = r.invoice_ref)
    ), s as materialized (
      select u.id, u.partner_id, u.number, u.record_date as day, u.amount_sar as amount,
             (select pg_catalog.array_agg(coalesce(norm.fold(n.name), '') || '|' || n.amount_sar::text order by n.name, n.amount_sar)
              from work.import_line n where n.partner_id = u.partner_id and n.number = u.number and n.kind = 'item' and n.deleted_at is null) as lines
      from finance.import_unit u
      where u.fully_paid and u.amount_sar > 0 and u.record_date is not null and nullif(pg_catalog.btrim(u.tax_no), '') is null
        -- one the list gives to another invoice is billed by that one
        and (u.transaction_ref is null or u.invoice_ref is null or u.invoice_ref = u.transaction_ref)
    ), near as (
      select b.id as bill, s.id, s.amount, s.lines, s.day > b.day as later,
             pg_catalog.row_number() over (partition by b.id order by s.day > b.day, pg_catalog.abs(s.day - b.day), s.number) as o
      from b join s on s.partner_id = b.partner_id and s.amount <= b.amount and s.day between b.day - 92 and b.day + 31
        and (s.amount = b.amount or s.lines <@ b.lines)
    ), pair as materialized (
      select s.bill as id, pg_catalog.array_agg(s.id order by s.o) as sales,
             pg_catalog.array_agg(s.amount order by s.o) as parts,
             pg_catalog.count(*) filter (where not s.later)::int as before,
             pg_catalog.array_agg(pg_catalog.array_to_string(s.lines, pg_catalog.chr(31)) order by s.o) as sale_lines
      from near s group by s.bill
    )
    select w.any_day, t.turn, b.id, b.amount, coalesce(b.lines, '{}') as lines, pair.sales, pair.parts, pair.before, pair.sale_lines
    from b join pair on pair.id = b.id
    cross join (values (1), (2), (3)) t(turn)
    cross join (values (false), (true)) w(any_day)
    order by w.any_day, t.turn, b.partner_id, b.day, b.number
  loop
    continue when c.id = any (done);
    sales := c.sales;
    parts := c.parts;
    sale_lines := c.sale_lines;
    lines := c.lines;
    took := '{}';
    total := 0;
    for k in 1 .. case when c.any_day then pg_catalog.cardinality(sales) else c.before end loop
      continue when sales[k] = any (used) or total + parts[k] > c.amount or (c.turn <> 2 and parts[k] <> c.amount);
      if c.turn < 3 then
        trial := lines;
        p := null;
        foreach l in array coalesce(pg_catalog.string_to_array(sale_lines[k], pg_catalog.chr(31)), '{}') loop
          p := pg_catalog.array_position(trial, l);
          exit when p is null;
          trial := trial[:p - 1] || trial[p + 1:];
        end loop;
        -- it has no lines, or one that is not left on the billing invoice
        continue when p is null;
        lines := trial;
      end if;
      took := took || sales[k];
      total := total + parts[k];
      exit when total = c.amount;
    end loop;
    if total = c.amount then
      used := used || took;
      done := done || c.id;
      return query select c.id, x from pg_catalog.unnest(took) x;
    end if;
  end loop;
end
$$;
comment on function finance.billing_sales() is 'V549: the sales each marked billing invoice bills, before the transaction list says it. A sale answers for one only.';
revoke all on function finance.billing_sales() from public;

create or replace view finance.import_billing with (security_invoker = true) as
with matched as materialized (
  select distinct m.bill from finance.billing_sales() m
)
select r.id, r.partner_id, r.invoice_ref as number, r.record_date as day, r.amount_sar as amount, r.revenue_sar as revenue,
       m.bill is not null as found
from work.import_record r
left join matched m on m.bill = r.id
  where r.deleted_at is null and r.kind = 'invoice' and r.transaction_ref is null and r.billing and r.fully_paid
    and r.amount_sar > 0 and r.record_date is not null
    and not exists (select 1 from finance.import_exclusion e where e.record_id = r.id)
    and not exists (select 1 from work.import_record t where t.deleted_at is null and t.partner_id = r.partner_id
                    and t.transaction_ref is not null and t.invoice_ref = r.invoice_ref);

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
    with billed as materialized (
      select m.sale from finance.billing_sales() m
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

-- ================================================================ what is left out, and why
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
